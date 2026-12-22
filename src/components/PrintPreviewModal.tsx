import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Grid,
  Info,
  Printer,
  RotateCw,
  ScrollText,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ReportDocument } from '../types/document';
import { getPageDimensionsMm, type PaginatedPage } from '../utils/paginationEngine';
import { parsePageRange, runPreFlightChecks, sanitizeElementForOutput } from '../utils/printHelpers';

export interface PrintExecutionOptions {
  includedPages: Set<number> | null;
  hideWatermark: boolean;
  hideHeaderFooter: boolean;
  hidePageNumbers: boolean;
  grayscale: boolean;
}

interface PrintPreviewModalProps {
  doc: ReportDocument;
  pages: PaginatedPage[];
  pagesContainerRef: React.RefObject<HTMLElement | null>;
  freeMoveWarnings: string[];
  initialPage?: number;
  onFlipPageOrientation: (physicalPage: number) => void;
  onExecutePrint: (opts: PrintExecutionOptions, directPdf?: boolean) => void;
  onExportWord: () => void;
  onExportExcel: () => void;
  onClose: () => void;
}

type PreviewMode = 'single' | 'spread' | 'scroll' | 'grid';
type RangeMode = 'all' | 'current' | 'custom';

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  doc,
  pages,
  pagesContainerRef,
  freeMoveWarnings,
  initialPage = 1,
  onFlipPageOrientation,
  onExecutePrint,
  onExportWord,
  onExportExcel,
  onClose,
}) => {
  const totalPages = Math.max(1, pages.length);
  const [viewMode, setViewMode] = useState<PreviewMode>('single');
  const [currentPage, setCurrentPage] = useState<number>(Math.max(1, Math.min(totalPages, initialPage)));
  const [zoom, setZoom] = useState<number>(0.75);
  const [rangeMode, setRangeMode] = useState<RangeMode>('all');
  const [customRange, setCustomRange] = useState<string>(`1-${totalPages}`);
  const [hideWatermark, setHideWatermark] = useState<boolean>(false);
  const [hideHeaderFooter, setHideHeaderFooter] = useState<boolean>(false);
  const [hidePageNumbers, setHidePageNumbers] = useState<boolean>(false);
  const [grayscale, setGrayscale] = useState<boolean>(false);
  const [showMarginGuides, setShowMarginGuides] = useState<boolean>(false);
  const [showPreFlight, setShowPreFlight] = useState<boolean>(true);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (viewMode === 'single' && e.key === 'ArrowRight') {
        setCurrentPage((p) => Math.min(totalPages, p + 1));
      } else if (viewMode === 'single' && e.key === 'ArrowLeft') {
        setCurrentPage((p) => Math.max(1, p - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, totalPages, viewMode]);

  const issues = useMemo(
    () => runPreFlightChecks(doc, pages, freeMoveWarnings),
    [doc, pages, freeMoveWarnings]
  );

  // Build sanitized HTML snapshots of each live .report-page AFTER layout commits (handles live Flip Orientation cleanly!)
  const [sanitizedPages, setSanitizedPages] = useState<
    Array<{
      physicalPage: number;
      orientation: 'portrait' | 'landscape';
      widthMm: number;
      heightMm: number;
      html: string;
    }>
  >([]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const containerEl = pagesContainerRef.current;
      if (!containerEl) {
        setSanitizedPages([]);
        return;
      }
      const cleanRoot = sanitizeElementForOutput(containerEl, {
        hideWatermark,
        hideHeaderFooter,
        hidePageNumbers,
        grayscale: false, // applied via preview frame class so toggling is instantaneous
      });
      const next = Array.from(cleanRoot.querySelectorAll<HTMLElement>('.report-page')).map((pg, idx) => {
        const physicalPage = Number(pg.getAttribute('data-physical-page') || idx + 1);
        const orientAttr = pg.getAttribute('data-page-orientation');
        const orientation: 'portrait' | 'landscape' =
          orientAttr === 'landscape'
            ? 'landscape'
            : orientAttr === 'portrait'
            ? 'portrait'
            : doc.pageSetup.pageOrientationOverrides?.[physicalPage] ?? doc.pageSetup.orientation;
        const dims = getPageDimensionsMm(doc.pageSetup.size, orientation, doc.pageSetup.customSizeMm);
        pg.style.margin = '0';
        pg.style.boxShadow = 'none';
        pg.style.background = '#ffffff';
        return {
          physicalPage,
          orientation,
          widthMm: dims.widthMm,
          heightMm: dims.heightMm,
          html: pg.outerHTML,
        };
      });
      setSanitizedPages(next);
    });
    return () => cancelAnimationFrame(raf);
  }, [
    doc.pageSetup.customSizeMm,
    doc.pageSetup.orientation,
    doc.pageSetup.pageOrientationOverrides,
    doc.pageSetup.size,
    hideHeaderFooter,
    hidePageNumbers,
    hideWatermark,
    pages.length,
    pagesContainerRef,
  ]);

  const includedPagesSet = useMemo<Set<number> | null>(() => {
    if (rangeMode === 'all') return null;
    if (rangeMode === 'current') return new Set([currentPage]);
    return parsePageRange(customRange, totalPages);
  }, [currentPage, customRange, rangeMode, totalPages]);

  const pagesToShow = useMemo(() => {
    const filtered = includedPagesSet
      ? sanitizedPages.filter((p) => includedPagesSet.has(p.physicalPage))
      : sanitizedPages;
    if (viewMode === 'single') {
      const match = sanitizedPages.find((p) => p.physicalPage === currentPage);
      return match ? [match] : sanitizedPages.slice(0, 1);
    }
    if (viewMode === 'spread') {
      const startIdx = Math.max(0, currentPage - 1);
      return sanitizedPages.slice(startIdx, startIdx + 2);
    }
    return filtered;
  }, [currentPage, includedPagesSet, sanitizedPages, viewMode]);

  const effectiveZoom = viewMode === 'grid' ? 0.3 : zoom;
  const pxPerMm = 96 / 25.4;

  const fitPage = (mode: 'width' | 'page') => {
    const stage = stageRef.current;
    const active = pagesToShow[0] ?? sanitizedPages[0];
    if (!stage || !active) return;
    const availW = Math.max(200, stage.clientWidth - 72);
    const availH = Math.max(200, stage.clientHeight - 88);
    const pgW = active.widthMm * pxPerMm;
    const pgH = active.heightMm * pxPerMm;
    const zW = availW / pgW;
    const zH = availH / pgH;
    const next = mode === 'width' ? zW : Math.min(zW, zH);
    setZoom(Number(Math.max(0.25, Math.min(1.6, next)).toFixed(2)));
  };

  const printOpts: PrintExecutionOptions = {
    includedPages: includedPagesSet,
    hideWatermark,
    hideHeaderFooter,
    hidePageNumbers,
    grayscale,
  };

  const errCount = issues.filter((i) => i.severity === 'error').length;
  const warnCount = issues.filter((i) => i.severity === 'warning').length;
  const printCount = includedPagesSet ? includedPagesSet.size : sanitizedPages.length;

  return (
    <div className="print-preview-overlay no-print" role="dialog" aria-modal="true" aria-label="Print Preview">
      {/* Top Action Bar */}
      <div className="pp-topbar">
        <div className="pp-group">
          <Printer size={16} />
          <strong style={{ fontSize: 14 }}>Print Preview</strong>
          <span style={{ fontSize: 12, color: '#94a3b8' }}>
            {doc.title} · {printCount} / {sanitizedPages.length} page(s) · {doc.pageSetup.size}
          </span>
        </div>

        <div className="pp-group">
          <button
            type="button"
            className={`pp-btn ${showPreFlight ? 'active' : ''}`}
            onClick={() => setShowPreFlight((v) => !v)}
            title="Toggle Pre-Flight Quality Checks"
          >
            {errCount > 0 || warnCount > 0 ? (
              <AlertTriangle size={13} />
            ) : (
              <CheckCircle2 size={13} />
            )}
            Checks ({issues.length})
          </button>
          <button type="button" className="pp-btn" onClick={onExportWord} title="Export Clean Word (.doc)">
            <FileText size={13} /> Word (.doc)
          </button>
          <button type="button" className="pp-btn" onClick={onExportExcel} title="Export Tables to Excel (.xls)">
            <FileSpreadsheet size={13} /> Excel (.xls)
          </button>
          {window.rfgDesktop?.savePdfDirect ? (
            <button
              type="button"
              className="pp-btn primary"
              onClick={() => onExecutePrint(printOpts, true)}
              title="Direct high-fidelity PDF export honoring mixed Portrait & Landscape pages"
            >
              <Download size={13} /> Save PDF Direct
            </button>
          ) : null}
          <button
            type="button"
            className="pp-btn primary"
            onClick={() => onExecutePrint(printOpts, false)}
            title="Open System Print Dialog / Save as PDF"
          >
            <Printer size={13} /> Print / Save PDF
          </button>
          <button type="button" className="pp-btn" onClick={onClose} title="Close Preview (Esc)">
            <X size={14} /> Close
          </button>
        </div>
      </div>

      {/* Controls Subbar */}
      <div className="pp-subbar">
        <div className="pp-group">
          <button
            type="button"
            className={`pp-btn ${viewMode === 'single' ? 'active' : ''}`}
            onClick={() => setViewMode('single')}
          >
            Single
          </button>
          <button
            type="button"
            className={`pp-btn ${viewMode === 'spread' ? 'active' : ''}`}
            onClick={() => setViewMode('spread')}
          >
            <BookOpen size={13} /> 2-Page
          </button>
          <button
            type="button"
            className={`pp-btn ${viewMode === 'scroll' ? 'active' : ''}`}
            onClick={() => setViewMode('scroll')}
          >
            <ScrollText size={13} /> Scroll
          </button>
          <button
            type="button"
            className={`pp-btn ${viewMode === 'grid' ? 'active' : ''}`}
            onClick={() => setViewMode('grid')}
          >
            <Grid size={13} /> Grid
          </button>
        </div>

        {(viewMode === 'single' || viewMode === 'spread') && (
          <div className="pp-group">
            <button
              type="button"
              className="pp-btn"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - (viewMode === 'spread' ? 2 : 1)))}
            >
              <ChevronLeft size={13} />
            </button>
            <span>
              Page{' '}
              <input
                type="number"
                min={1}
                max={totalPages}
                value={currentPage}
                onChange={(e) =>
                  setCurrentPage(Math.max(1, Math.min(totalPages, Number(e.target.value) || 1)))
                }
                style={{
                  width: 44,
                  background: '#0f172a',
                  color: '#fff',
                  border: '1px solid #475569',
                  borderRadius: 4,
                  padding: '2px 4px',
                  textAlign: 'center',
                }}
              />{' '}
              of {totalPages}
            </span>
            <button
              type="button"
              className="pp-btn"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + (viewMode === 'spread' ? 2 : 1)))}
            >
              <ChevronRight size={13} />
            </button>
          </div>
        )}

        {viewMode !== 'grid' && (
          <div className="pp-group">
            <button type="button" className="pp-btn" onClick={() => setZoom((z) => Math.max(0.3, Number((z - 0.1).toFixed(2))))}>
              <ZoomOut size={13} />
            </button>
            <span style={{ minWidth: 42, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
            <button type="button" className="pp-btn" onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}>
              <ZoomIn size={13} />
            </button>
            <button type="button" className="pp-btn" onClick={() => fitPage('width')}>
              Fit Width
            </button>
            <button type="button" className="pp-btn" onClick={() => fitPage('page')}>
              Fit Page
            </button>
          </div>
        )}

        <div className="pp-group">
          <span>Range:</span>
          <select
            value={rangeMode}
            onChange={(e) => setRangeMode(e.target.value as RangeMode)}
            style={{
              background: '#0f172a',
              color: '#fff',
              border: '1px solid #475569',
              borderRadius: 4,
              padding: '3px 6px',
            }}
          >
            <option value="all">All Pages</option>
            <option value="current">Current (P{currentPage})</option>
            <option value="custom">Custom Range</option>
          </select>
          {rangeMode === 'custom' && (
            <input
              type="text"
              value={customRange}
              onChange={(e) => setCustomRange(e.target.value)}
              placeholder="e.g. 1-2, 4"
              style={{
                width: 90,
                background: '#0f172a',
                color: '#fff',
                border: '1px solid #475569',
                borderRadius: 4,
                padding: '3px 6px',
              }}
            />
          )}
        </div>

        <div className="pp-group" style={{ marginLeft: 'auto', gap: 10 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <input type="checkbox" checked={!hideWatermark} onChange={(e) => setHideWatermark(!e.target.checked)} />
            Watermark
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <input type="checkbox" checked={!hideHeaderFooter} onChange={(e) => setHideHeaderFooter(!e.target.checked)} />
            Headers/Footers
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <input type="checkbox" checked={!hidePageNumbers} onChange={(e) => setHidePageNumbers(!e.target.checked)} />
            Page #
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <input type="checkbox" checked={grayscale} onChange={(e) => setGrayscale(e.target.checked)} />
            Grayscale
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
            <input type="checkbox" checked={showMarginGuides} onChange={(e) => setShowMarginGuides(e.target.checked)} />
            Guides
          </label>
        </div>
      </div>

      {/* Main Preview Body */}
      <div className="pp-body">
        {showPreFlight && (
          <aside className="pp-sidebar">
            <div style={{ fontWeight: 700, fontSize: 13 }}>Pre-Flight Print Audit</div>
            <div style={{ fontSize: 11.5, color: '#475569' }}>
              Always prints on crisp white paper (even in Dark Mode) with all editor placeholders removed.
            </div>
            {issues.length === 0 ? (
              <div className="pp-issue" style={{ borderColor: '#86efac', background: '#f0fdf4', color: '#166534' }}>
                <CheckCircle2 size={14} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Ready to print! No blank pages, formula errors, or overlap warnings detected.
              </div>
            ) : (
              issues.map((issue) => (
                <div key={issue.id} className={`pp-issue ${issue.severity}`}>
                  <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5, marginBottom: 2 }}>
                    {issue.severity === 'error' || issue.severity === 'warning' ? (
                      <AlertTriangle size={13} />
                    ) : (
                      <Info size={13} />
                    )}
                    {issue.title}
                  </div>
                  <div>{issue.detail}</div>
                  {issue.physicalPage && (
                    <button
                      type="button"
                      className="tool-btn"
                      style={{ marginTop: 4, fontSize: 11, height: 22 }}
                      onClick={() => {
                        setCurrentPage(issue.physicalPage!);
                        setViewMode('single');
                      }}
                    >
                      Inspect P{issue.physicalPage}
                    </button>
                  )}
                </div>
              ))
            )}
            <hr style={{ border: 'none', borderTop: '1px solid #cbd5e1', width: '100%', margin: '4px 0' }} />
            <div style={{ fontWeight: 700, fontSize: 12 }}>Pages Summary</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {sanitizedPages.map((sp) => (
                <div
                  key={sp.physicalPage}
                  onClick={() => {
                    setCurrentPage(sp.physicalPage);
                    if (viewMode === 'grid') setViewMode('single');
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '4px 8px',
                    borderRadius: 5,
                    cursor: 'pointer',
                    fontSize: 11.5,
                    background: sp.physicalPage === currentPage ? '#dbeafe' : '#ffffff',
                    border: `1px solid ${sp.physicalPage === currentPage ? '#60a5fa' : '#e2e8f0'}`,
                  }}
                >
                  <span>
                    <strong>P{sp.physicalPage}</strong> · {sp.orientation === 'landscape' ? 'Landscape' : 'Portrait'} ({sp.widthMm}×{sp.heightMm}mm)
                  </span>
                  <button
                    type="button"
                    className="tool-btn"
                    title={`Flip Page ${sp.physicalPage} orientation`}
                    style={{ height: 20, padding: '0 4px' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onFlipPageOrientation(sp.physicalPage);
                    }}
                  >
                    <RotateCw size={11} />
                  </button>
                </div>
              ))}
            </div>
          </aside>
        )}

        <div ref={stageRef} className={`pp-stage mode-${viewMode}`}>
          {pagesToShow.map((sp) => {
            const natW = sp.widthMm * pxPerMm;
            const natH = sp.heightMm * pxPerMm;
            const scaledW = Math.round(natW * effectiveZoom);
            const scaledH = Math.round(natH * effectiveZoom);
            return (
              <div key={sp.physicalPage} className="pp-sheet-card">
                <div className="pp-sheet-label">
                  <span>
                    Physical Page {sp.physicalPage} of {totalPages} · {sp.orientation.toUpperCase()} ({sp.widthMm}×{sp.heightMm} mm)
                  </span>
                  <button
                    type="button"
                    className="pp-btn"
                    style={{ padding: '2px 6px', fontSize: 10.5 }}
                    onClick={() => onFlipPageOrientation(sp.physicalPage)}
                    title="Flip only this page between Portrait & Landscape"
                  >
                    <RotateCw size={11} /> Flip
                  </button>
                </div>
                <div
                  className={`pp-sheet-frame ${showMarginGuides ? 'show-guides' : ''} ${grayscale ? 'is-grayscale' : ''}`}
                  style={{ width: scaledW, height: scaledH }}
                  onClick={() => {
                    if (viewMode === 'grid') {
                      setCurrentPage(sp.physicalPage);
                      setViewMode('single');
                    }
                  }}
                >
                  <div
                    style={{
                      width: natW,
                      height: natH,
                      transform: `scale(${effectiveZoom})`,
                      transformOrigin: 'top left',
                      pointerEvents: 'none',
                    }}
                    dangerouslySetInnerHTML={{ __html: sp.html }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
