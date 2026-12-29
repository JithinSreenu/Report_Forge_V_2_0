import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Crop, FileUp, ScanText, ShieldCheck, Sparkles, Table as TableIcon, X } from 'lucide-react';
import type { DocBlock, TableBlock } from '../types/document';
import {
  convertRawTextToBlocks,
  importAnyDocument,
  importImageWithOcr,
  renderPdfToPreviewPages,
  type ImportOptions,
} from '../utils/documentImporter';
import { loadHtmlImage, runOfflineOcrDetailed } from '../utils/offlineOcr';

interface DocumentImportModalProps {
  hasActiveTable?: boolean;
  initialExternalFile?: File | null;
  onInsertBlocks: (blocks: DocBlock[], mode: 'insert' | 'replace') => void;
  onInsertIntoActiveTable?: (table: TableBlock) => void;
  onClose: () => void;
}

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const DocumentImportModal: React.FC<DocumentImportModalProps> = ({
  hasActiveTable = false,
  initialExternalFile = null,
  onInsertBlocks,
  onInsertIntoActiveTable,
  onClose,
}) => {
  const [options, setOptions] = useState<ImportOptions>({
    mode: 'auto',
    keepOriginalImage: false,
    enhanceContrast: true,
    ocrLanguage: 'eng',
    ocrProfile: 'auto',
  });
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [extractedBlocks, setExtractedBlocks] = useState<DocBlock[]>([]);
  const [summaryMsg, setSummaryMsg] = useState('');

  // Live OCR Snipping Canvas State
  const [previewCanvasSource, setPreviewCanvasSource] = useState<HTMLCanvasElement | null>(null);
  const [pdfController, setPdfController] = useState<{
    numPages: number;
    getPageCanvas: (pageNum: number) => Promise<HTMLCanvasElement>;
  } | null>(null);
  const [pdfPageNum, setPdfPageNum] = useState(1);
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const autoLoadedFileRef = useRef<File | null>(null);

  // Redraw interactive crop canvas whenever source or cropRect changes
  useEffect(() => {
    const view = previewCanvasRef.current;
    const src = previewCanvasSource;
    if (!view || !src) return;
    const maxDisplayW = 630;
    const scale = Math.min(1, maxDisplayW / Math.max(1, src.width));
    view.width = Math.max(1, Math.round(src.width * scale));
    view.height = Math.max(1, Math.round(src.height * scale));
    const ctx = view.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, view.width, view.height);
    ctx.drawImage(src, 0, 0, view.width, view.height);

    if (cropRect && cropRect.w > 4 && cropRect.h > 4) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
      ctx.fillRect(0, 0, view.width, view.height);
      ctx.save();
      ctx.beginPath();
      ctx.rect(cropRect.x, cropRect.y, cropRect.w, cropRect.h);
      ctx.clip();
      ctx.drawImage(src, 0, 0, view.width, view.height);
      ctx.restore();

      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(cropRect.x, cropRect.y, cropRect.w, cropRect.h);
      ctx.setLineDash([]);
    }
  }, [cropRect, previewCanvasSource]);

  const loadBlobIntoPreviewCanvas = async (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    try {
      const img = await loadHtmlImage(url);
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || img.width;
      c.height = img.naturalHeight || img.height;
      const ctx = c.getContext('2d');
      ctx?.drawImage(img, 0, 0);
      setPreviewCanvasSource(c);
      setPdfController(null);
      setCropRect(null);
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const handleFile = async (file: File) => {
    setIsProcessing(true);
    setErrorMsg('');
    setProgressPct(5);
    setStatusText(`Loading ${file.name}...`);
    try {
      const lower = file.name.toLowerCase();
      if (/\.(png|jpe?g|webp|bmp|gif|tiff?)$/i.test(lower)) {
        await loadBlobIntoPreviewCanvas(file);
      } else if (lower.endsWith('.pdf')) {
        const ctrl = await renderPdfToPreviewPages(file);
        setPdfController(ctrl);
        setPdfPageNum(1);
        const firstCanvas = await ctrl.getPageCanvas(1);
        setPreviewCanvasSource(firstCanvas);
        setCropRect(null);
      } else {
        setPreviewCanvasSource(null);
        setPdfController(null);
      }

      const res = await importAnyDocument(file, options, (msg, pct) => {
        setStatusText(msg);
        setProgressPct(pct);
      });
      setExtractedBlocks(res.blocks);
      setSummaryMsg(res.summary);
      if (res.rawText) setPasteText(res.rawText);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `Import failed: ${err.message}`
          : 'Could not convert this file. Try cropping the region on the preview or pasting text directly.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  useEffect(() => {
    if (initialExternalFile && autoLoadedFileRef.current !== initialExternalFile) {
      autoLoadedFileRef.current = initialExternalFile;
      void handleFile(initialExternalFile);
    }
  });

  const handlePasteEvent = async (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const blob = item.getAsFile();
        if (!blob) return;
        setIsProcessing(true);
        setErrorMsg('');
        setStatusText('Loading pasted image for offline OCR...');
        try {
          await loadBlobIntoPreviewCanvas(blob);
          const res = await importImageWithOcr(blob, options, (msg, pct) => {
            setStatusText(msg);
            setProgressPct(pct);
          });
          setExtractedBlocks(res.blocks);
          setPasteText(res.rawText);
          setSummaryMsg(
            `Offline OCR extracted ${res.blocks.length} editable block(s)${
              res.confidence ? ` (${Math.round(res.confidence)}% conf.)` : ''
            }.`
          );
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Offline OCR failed on pasted image.');
        } finally {
          setIsProcessing(false);
        }
        return;
      }
    }
  };

  const handleScanCropRegion = async (wholePage = false) => {
    const view = previewCanvasRef.current;
    const src = previewCanvasSource;
    if (!view || !src) return;

    setIsProcessing(true);
    setErrorMsg('');
    setProgressPct(5);
    setStatusText(wholePage ? 'Scanning full page with Offline OCR...' : 'Scanning selected crop region...');
    try {
      let targetCanvas = src;
      if (!wholePage && cropRect && cropRect.w > 8 && cropRect.h > 8) {
        const scaleX = src.width / Math.max(1, view.width);
        const scaleY = src.height / Math.max(1, view.height);
        const sx = Math.max(0, Math.round(cropRect.x * scaleX));
        const sy = Math.max(0, Math.round(cropRect.y * scaleY));
        const sw = Math.min(src.width - sx, Math.round(cropRect.w * scaleX));
        const sh = Math.min(src.height - sy, Math.round(cropRect.h * scaleY));

        const cropped = document.createElement('canvas');
        cropped.width = Math.max(1, sw);
        cropped.height = Math.max(1, sh);
        const cctx = cropped.getContext('2d');
        cctx?.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
        targetCanvas = cropped;
      }

      const ocrRes = await runOfflineOcrDetailed(targetCanvas, {
        enhanceContrast: options.enhanceContrast ?? true,
        forceTable: options.mode === 'table-preferred',
        profile: options.ocrProfile ?? 'auto',
        onProgress: (msg, pct) => {
          setStatusText(msg);
          setProgressPct(pct);
        },
      });

      setPasteText(ocrRes.text);
      const nextBlocks =
        ocrRes.blocks.length > 0 && options.mode !== 'paragraphs-only'
          ? ocrRes.blocks
          : convertRawTextToBlocks(ocrRes.text, options);
      setExtractedBlocks(nextBlocks);
      setSummaryMsg(
        `Live Offline OCR extracted ${nextBlocks.length} editable block(s) (${Math.round(
          ocrRes.confidence
        )}% confidence).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Live OCR region scan failed.');
    } finally {
      setIsProcessing(false);
      setProgressPct(100);
    }
  };

  const handleParseText = (txt: string) => {
    setPasteText(txt);
    if (!txt.trim()) {
      setExtractedBlocks([]);
      setSummaryMsg('');
      return;
    }
    const blocks = convertRawTextToBlocks(txt, options);
    setExtractedBlocks(blocks);
    setSummaryMsg(`Parsed ${blocks.length} editable block(s) from text.`);
  };

  const firstExtractedTable = extractedBlocks.find((b): b is TableBlock => b.type === 'table') ?? null;

  const counts = extractedBlocks.reduce(
    (acc, b) => {
      if (b.type === 'heading') acc.headings++;
      else if (b.type === 'table') acc.tables++;
      else if (b.type === 'checklist') acc.checklists++;
      else acc.others++;
      return acc;
    },
    { headings: 0, tables: 0, checklists: 0, others: 0 }
  );

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div
        className="modal-card"
        style={{ width: 720, maxHeight: '92vh' }}
        onClick={(e) => e.stopPropagation()}
        onPaste={handlePasteEvent}
      >
        <div className="modal-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <ScanText size={17} /> Offline Intelligent OCR &amp; Document Importer
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: 10.5,
                fontWeight: 700,
                background: '#dcfce7',
                color: '#15803d',
                padding: '2px 7px',
                borderRadius: 999,
              }}
            >
              <ShieldCheck size={12} /> Vision Offline OCR Ready
            </span>
          </span>
          <button type="button" className="tool-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {/* Dropzone */}
          <label
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) void handleFile(f);
            }}
            style={{
              border: '2px dashed #93c5fd',
              borderRadius: 8,
              padding: '14px 16px',
              textAlign: 'center',
              cursor: 'pointer',
              background: 'rgba(59, 130, 246, 0.06)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <FileUp size={22} color="#2563eb" />
            <div style={{ fontWeight: 700, fontSize: 13 }}>
              Drop file, click to browse, or press Ctrl+V to paste a screenshot / table snip
            </div>
            <div style={{ fontSize: 11.5, color: '#64748b' }}>
              Supports: <strong>PDF</strong> (multi-table + deskew OCR) · <strong>Images</strong> (.png, .jpg, .webp, .tiff OCR) ·{' '}
              <strong>Word</strong> (.docx, .doc, .rtf) · <strong>Excel</strong> (.xlsx, .xls, .csv, .tsv — preserves merges &amp; widths) ·{' '}
              <strong>JSON / XML / HTML / MD / TXT</strong>
            </div>
            <input
              type="file"
              accept=".pdf,.docx,.doc,.rtf,.xlsx,.xls,.csv,.tsv,.txt,.log,.md,.markdown,.html,.htm,.json,.xml,.png,.jpg,.jpeg,.webp,.bmp,.gif,.tiff,.tif"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
                e.target.value = '';
              }}
            />
          </label>

          {/* Conversion Options */}
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>Mode:</span>
              <select
                className="tool-select"
                value={options.mode}
                onChange={(e) => {
                  const nextOpts = { ...options, mode: e.target.value as ImportOptions['mode'] };
                  setOptions(nextOpts);
                  if (pasteText.trim()) {
                    setExtractedBlocks(convertRawTextToBlocks(pasteText, nextOpts));
                  }
                }}
              >
                <option value="auto">Auto-Detect Tables, Headings &amp; Lists</option>
                <option value="table-preferred">Exact Table Grid Reconstruction</option>
                <option value="paragraphs-only">Plain Paragraphs Only</option>
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>OCR Engine:</span>
              <select
                className="tool-select"
                value={options.ocrProfile ?? 'auto'}
                onChange={(e) => setOptions({ ...options, ocrProfile: e.target.value as ImportOptions['ocrProfile'] })}
              >
                <option value="auto">Auto / Mixed Printed</option>
                <option value="table">Precision Table Grid</option>
                <option value="symbols">Symbols &amp; Math (Ω π µ ° ± ≤ ≥)</option>
                <option value="handwriting">Handwriting / Faint Ink (Multi-Pass)</option>
              </select>
            </div>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={options.enhanceContrast ?? true}
                onChange={(e) => setOptions({ ...options, enhanceContrast: e.target.checked })}
              />
              Enhance Scan Contrast &amp; Upscale
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(options.keepOriginalImage)}
                onChange={(e) => setOptions({ ...options, keepOriginalImage: e.target.checked })}
              />
              Keep Source Image
            </label>
          </div>

          {/* Interactive Live OCR Crop Preview */}
          {previewCanvasSource && (
            <div
              style={{
                border: '1px solid #cbd5e1',
                borderRadius: 8,
                padding: 10,
                background: '#f8fafc',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#1e3a8a', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Crop size={14} /> Live OCR Region Snipper — Drag box over any table/data to extract it cleanly
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {pdfController && pdfController.numPages > 1 && (
                    <>
                      <button
                        type="button"
                        className="tool-btn"
                        disabled={pdfPageNum <= 1}
                        onClick={async () => {
                          const nextP = Math.max(1, pdfPageNum - 1);
                          setPdfPageNum(nextP);
                          const c = await pdfController.getPageCanvas(nextP);
                          setPreviewCanvasSource(c);
                          setCropRect(null);
                        }}
                      >
                        <ChevronLeft size={13} />
                      </button>
                      <span style={{ fontSize: 11.5, fontWeight: 600 }}>
                        Pg {pdfPageNum}/{pdfController.numPages}
                      </span>
                      <button
                        type="button"
                        className="tool-btn"
                        disabled={pdfPageNum >= pdfController.numPages}
                        onClick={async () => {
                          const nextP = Math.min(pdfController.numPages, pdfPageNum + 1);
                          setPdfPageNum(nextP);
                          const c = await pdfController.getPageCanvas(nextP);
                          setPreviewCanvasSource(c);
                          setCropRect(null);
                        }}
                      >
                        <ChevronRight size={13} />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="tool-btn active"
                    disabled={isProcessing || !cropRect || cropRect.w < 10}
                    onClick={() => void handleScanCropRegion(false)}
                  >
                    <ScanText size={13} /> Scan Selected Box
                  </button>
                  <button
                    type="button"
                    className="tool-btn"
                    disabled={isProcessing}
                    onClick={() => void handleScanCropRegion(true)}
                  >
                    Scan Full View
                  </button>
                </div>
              </div>

              <div style={{ overflow: 'auto', maxHeight: 260, textAlign: 'center', background: '#e2e8f0', borderRadius: 6, padding: 6 }}>
                <canvas
                  ref={previewCanvasRef}
                  style={{ cursor: 'crosshair', maxWidth: '100%', display: 'inline-block', background: '#ffffff' }}
                  onMouseDown={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = ((e.clientX - rect.left) / rect.width) * e.currentTarget.width;
                    const y = ((e.clientY - rect.top) / rect.height) * e.currentTarget.height;
                    setDragStart({ x, y });
                    setCropRect({ x, y, w: 0, h: 0 });
                  }}
                  onMouseMove={(e) => {
                    if (!dragStart) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const currX = Math.max(0, Math.min(e.currentTarget.width, ((e.clientX - rect.left) / rect.width) * e.currentTarget.width));
                    const currY = Math.max(0, Math.min(e.currentTarget.height, ((e.clientY - rect.top) / rect.height) * e.currentTarget.height));
                    setCropRect({
                      x: Math.min(dragStart.x, currX),
                      y: Math.min(dragStart.y, currY),
                      w: Math.abs(currX - dragStart.x),
                      h: Math.abs(currY - dragStart.y),
                    });
                  }}
                  onMouseUp={() => setDragStart(null)}
                />
              </div>
            </div>
          )}

          {/* Progress */}
          {isProcessing && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#2563eb' }}>{statusText}</div>
              <div style={{ width: '100%', height: 6, background: '#e2e8f0', borderRadius: 999, overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${progressPct}%`,
                    height: '100%',
                    background: '#2563eb',
                    transition: 'width 0.2s',
                  }}
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div style={{ fontSize: 12, color: '#dc2626', background: '#fef2f2', border: '1px solid #fecaca', padding: 8, borderRadius: 6 }}>
              {errorMsg}
            </div>
          )}

          {/* Raw Text / OCR Preview & Paste Area */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <label style={{ fontSize: 12, fontWeight: 600 }}>
                Extracted / Pasted Content (edit before converting):
              </label>
              <button
                type="button"
                className="tool-btn"
                style={{ fontSize: 11, height: 22 }}
                onClick={() => handleParseText(pasteText)}
              >
                <Sparkles size={12} /> Re-Parse Text
              </button>
            </div>
            <textarea
              rows={4}
              className="tool-input"
              style={{ width: '100%', height: 'auto', padding: 8, fontFamily: 'Consolas, monospace', fontSize: 12 }}
              value={pasteText}
              onChange={(e) => handleParseText(e.target.value)}
              placeholder="Paste text, tab-separated Excel rows, markdown tables, or upload an image/PDF/Word/Excel file above..."
            />
          </div>

          {/* Extracted Blocks Summary */}
          {extractedBlocks.length > 0 && (
            <div
              style={{
                fontSize: 12,
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                color: '#166534',
                padding: '8px 10px',
                borderRadius: 6,
              }}
            >
              <strong>{summaryMsg || `Ready: ${extractedBlocks.length} editable blocks`}</strong>
              {' — '}
              {counts.headings} Heading(s), {counts.tables} Table(s), {counts.checklists} Checklist(s), {counts.others} Paragraph/Image block(s).
            </div>
          )}
        </div>

        <div className="modal-footer" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="tool-btn" onClick={onClose}>
            Cancel
          </button>
          {firstExtractedTable && (
            <button
              type="button"
              className="tool-btn"
              style={{ border: '1px solid #cbd5e1' }}
              disabled={isProcessing}
              title="Copy extracted table as tab-separated cells for Ctrl+V paste into any table"
              onClick={() => {
                const tsv = firstExtractedTable.rows
                  .map((r) => r.map((c) => (c.kind === 'checkbox' ? (c.checkState === 'checked' ? '✓' : c.checkState === 'crossed' ? '✗' : '') : c.raw)).join('\t'))
                  .join('\n');
                navigator.clipboard?.writeText(tsv).catch(() => {});
                setSummaryMsg('Copied extracted table to clipboard! Press Ctrl+V inside any table cell to paste aligned.');
              }}
            >
              <TableIcon size={13} /> Copy Table (for Ctrl+V)
            </button>
          )}
          {hasActiveTable && firstExtractedTable && onInsertIntoActiveTable && (
            <button
              type="button"
              className="tool-btn active"
              disabled={isProcessing}
              onClick={() => {
                onInsertIntoActiveTable(firstExtractedTable);
                onClose();
              }}
            >
              <TableIcon size={13} /> Paste into Active Table
            </button>
          )}
          <button
            type="button"
            className="tool-btn"
            disabled={extractedBlocks.length === 0 || isProcessing}
            onClick={() => {
              onInsertBlocks(extractedBlocks, 'replace');
              onClose();
            }}
            style={{ border: '1px solid #cbd5e1' }}
          >
            Replace Report Content
          </button>
          <button
            type="button"
            className="top-btn primary"
            disabled={extractedBlocks.length === 0 || isProcessing}
            onClick={() => {
              onInsertBlocks(extractedBlocks, 'insert');
              onClose();
            }}
          >
            Insert into Report ({extractedBlocks.length})
          </button>
        </div>
      </div>
    </div>
  );
};
