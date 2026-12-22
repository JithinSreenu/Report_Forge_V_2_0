import React from 'react';
import { Lock, Plus, RefreshCw, Trash2, Unlock, Upload } from 'lucide-react';
import type {
  ChecklistBlock,
  CoverBlock,
  DocBlock,
  ParagraphBlock,
  ReportDefaults,
  SignatureBlock,
  TocEntry,
} from '../types/document';
import { nextId } from '../utils/tableOps';
import { ImageBlockView } from './ImageBlockView';
import { RevisionBlockView } from './RevisionBlockView';
import { RichEditable } from './RichEditable';
import { SignatureBlockView } from './SignatureBlockView';
import { StampBlockView } from './StampBlockView';
import { TableBlockView, type ActiveCellSelection, type CellRangeSelection } from './TableBlockView';
import { TextBoxBlockView } from './TextBoxBlockView';
import { TriCheckbox } from './TriCheckbox';

interface BlockRendererProps {
  block: DocBlock;
  defaults: ReportDefaults;
  headingNumber?: string;
  paragraphNumber?: number;
  tocEntries?: TocEntry[];
  activeBlockId?: string | null;
  activeCell: ActiveCellSelection | null;
  selectedRange?: CellRangeSelection | null;
  onSelectCell: (sel: ActiveCellSelection) => void;
  onSelectRange?: (range: CellRangeSelection | null) => void;
  onFocusBlock: (blockId: string) => void;
  onUpdateBlock: (next: DocBlock) => void;
  onJumpToBlock?: (blockId: string) => void;
  onAddParagraphAfter?: (blockId: string, initialHtml?: string) => void;
  onSplitParagraph?: (blockId: string, beforeHtml: string, afterHtml: string) => void;
  onBackspaceEmptyBlock?: (blockId: string) => void;
  tableSlice?: {
    rowStart?: number;
    rowEnd?: number;
    repeatHeader?: boolean;
  };
  tocSlice?: {
    entryStart?: number;
    entryEnd?: number;
    showTitle?: boolean;
  };
  isMeasurement?: boolean;
  isFormulaBarSelecting?: boolean;
  activeFormulaPreview?: string;
  onInsertFormulaRef?: (refStr: string) => boolean;
  swapPendingCell?: ActiveCellSelection | null;
  onSetSwapPendingCell?: (sel: ActiveCellSelection | null) => void;
  onSaveTableTemplate?: (table: import('../types/document').TableBlock) => void;
  allTables?: import('../types/document').TableBlock[];
  highlightFixedVar?: boolean;
  onScanImageTableWithOcr?: (imgSrc: string, blockId: string) => Promise<void> | void;
  onUndo?: () => void;
  onRedo?: () => void;
  onTransferToPageAtPoint?: (blockId: string, clientX: number, clientY: number) => boolean;
  onSplitTableIntoTwoParts?: (tableId: string, splitAtRowIndex: number) => void;
}

export const BlockRenderer: React.FC<BlockRendererProps> = ({
  block,
  defaults,
  headingNumber,
  paragraphNumber,
  tocEntries = [],
  activeBlockId = null,
  activeCell,
  selectedRange = null,
  onSelectCell,
  onSelectRange,
  onFocusBlock,
  onUpdateBlock,
  onJumpToBlock,
  onAddParagraphAfter,
  onSplitParagraph,
  onBackspaceEmptyBlock,
  tableSlice,
  tocSlice,
  isMeasurement = false,
  isFormulaBarSelecting = false,
  activeFormulaPreview = '',
  onInsertFormulaRef,
  swapPendingCell = null,
  onSetSwapPendingCell,
  onSaveTableTemplate,
  allTables = [],
  highlightFixedVar = false,
  onScanImageTableWithOcr,
  onUndo,
  onRedo,
  onTransferToPageAtPoint,
  onSplitTableIntoTwoParts,
}) => {
  const startTextResize = (
    e: React.MouseEvent,
    blk: { widthPx?: number | null; fontSize?: number; scaleFontOnResize?: boolean },
    defaultFontPt: number,
    applyResize: (nextW: number, nextFontPt?: number) => void
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const frameEl = (e.currentTarget as HTMLElement).closest('.text-resizable-frame') as HTMLElement | null;
    const rect = frameEl?.getBoundingClientRect();
    const pageContent = frameEl?.closest('.report-page-content') as HTMLElement | null;
    const maxW = pageContent?.getBoundingClientRect().width || 680;
    const baseW = blk.widthPx || rect?.width || maxW;
    const baseFont = blk.fontSize ?? defaultFontPt;

    const onMove = (ev: MouseEvent) => {
      const nextW = Math.max(140, Math.min(maxW, Math.round(baseW + (ev.clientX - startX))));
      const nextFont =
        blk.scaleFontOnResize && baseW > 0
          ? Math.max(7, Math.min(48, Number((baseFont * (nextW / baseW)).toFixed(1))))
          : blk.fontSize;
      applyResize(nextW, nextFont);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  switch (block.type) {
    case 'cover': {
      const cb = block as CoverBlock;
      const accent = cb.accentColor || defaults.accentColor;
      const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            onUpdateBlock({ ...cb, logoUrl: reader.result });
          }
        };
        reader.readAsDataURL(file);
      };

      return (
        <div
          className="cover-block"
          style={{ fontFamily: defaults.fontFamily }}
          onClick={() => onFocusBlock(cb.id)}
        >
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="cover-accent-bar" style={{ backgroundColor: accent }} />
                {isMeasurement ? (
                  <div style={{ fontSize: '9.5pt', fontWeight: 700, letterSpacing: '0.1em', color: accent }}>
                    {cb.badge}
                  </div>
                ) : (
                  <input
                    className="cover-editable-input"
                    value={cb.badge}
                    onChange={(e) => onUpdateBlock({ ...cb, badge: e.target.value })}
                    style={{ fontSize: '9.5pt', fontWeight: 700, letterSpacing: '0.1em', color: accent }}
                  />
                )}
              </div>

              {cb.logoUrl ? (
                <div style={{ position: 'relative' }}>
                  <img
                    src={cb.logoUrl}
                    alt="Report Logo"
                    style={{ maxHeight: 56, maxWidth: 160, objectFit: 'contain' }}
                  />
                  {!isMeasurement && (
                    <button
                      type="button"
                      className="no-print"
                      title="Remove logo"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateBlock({ ...cb, logoUrl: undefined });
                      }}
                      style={{
                        position: 'absolute',
                        top: -6,
                        right: -6,
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        cursor: 'pointer',
                        fontSize: 10,
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              ) : !isMeasurement ? (
                <label
                  className="tool-btn no-print"
                  style={{ border: '1px dashed #cbd5e1', fontSize: 11, cursor: 'pointer' }}
                >
                  <Upload size={12} /> Add Logo
                  <input type="file" accept="image/*" hidden onChange={handleLogoUpload} />
                </label>
              ) : null}
            </div>

            <div style={{ marginTop: 28 }}>
              {isMeasurement ? (
                <div style={{ fontSize: '26pt', fontWeight: 800, color: defaults.headingColor, lineHeight: 1.2 }}>
                  {cb.title}
                </div>
              ) : (
                <textarea
                  className="cover-editable-input"
                  rows={2}
                  value={cb.title}
                  onChange={(e) => onUpdateBlock({ ...cb, title: e.target.value })}
                  style={{
                    fontSize: '25pt',
                    fontWeight: 800,
                    color: defaults.headingColor,
                    lineHeight: 1.2,
                    resize: 'none',
                  }}
                />
              )}

              {isMeasurement ? (
                <div style={{ fontSize: '13pt', color: '#475569', marginTop: 12, lineHeight: 1.4 }}>
                  {cb.subtitle}
                </div>
              ) : (
                <textarea
                  className="cover-editable-input"
                  rows={2}
                  value={cb.subtitle}
                  onChange={(e) => onUpdateBlock({ ...cb, subtitle: e.target.value })}
                  style={{
                    fontSize: '12.5pt',
                    color: '#475569',
                    marginTop: 10,
                    lineHeight: 1.4,
                    resize: 'none',
                  }}
                />
              )}
            </div>
          </div>

          <div
            style={{
              borderTop: '1px solid #e2e8f0',
              paddingTop: 18,
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 10,
              fontSize: '10pt',
              color: '#334155',
            }}
          >
            <div>
              <div style={{ fontSize: '8.5pt', color: '#64748b', textTransform: 'uppercase' }}>Organization</div>
              {isMeasurement ? (
                <div>{cb.organization}</div>
              ) : (
                <input
                  className="cover-editable-input"
                  value={cb.organization}
                  onChange={(e) => onUpdateBlock({ ...cb, organization: e.target.value })}
                  style={{ fontWeight: 600 }}
                />
              )}
            </div>
            <div>
              <div style={{ fontSize: '8.5pt', color: '#64748b', textTransform: 'uppercase' }}>Author / Team</div>
              {isMeasurement ? (
                <div>{cb.author}</div>
              ) : (
                <input
                  className="cover-editable-input"
                  value={cb.author}
                  onChange={(e) => onUpdateBlock({ ...cb, author: e.target.value })}
                  style={{ fontWeight: 600 }}
                />
              )}
            </div>
            <div>
              <div style={{ fontSize: '8.5pt', color: '#64748b', textTransform: 'uppercase' }}>Date</div>
              {isMeasurement ? (
                <div>{cb.date}</div>
              ) : (
                <input
                  className="cover-editable-input"
                  value={cb.date}
                  onChange={(e) => onUpdateBlock({ ...cb, date: e.target.value })}
                />
              )}
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '8.5pt', color: '#64748b', textTransform: 'uppercase' }}>Document ID</div>
                {isMeasurement ? (
                  <div>{cb.docId}</div>
                ) : (
                  <input
                    className="cover-editable-input"
                    value={cb.docId}
                    onChange={(e) => onUpdateBlock({ ...cb, docId: e.target.value })}
                  />
                )}
              </div>
              <div style={{ width: 80 }}>
                <div style={{ fontSize: '8.5pt', color: '#64748b', textTransform: 'uppercase' }}>Version</div>
                {isMeasurement ? (
                  <div>{cb.version}</div>
                ) : (
                  <input
                    className="cover-editable-input"
                    value={cb.version}
                    onChange={(e) => onUpdateBlock({ ...cb, version: e.target.value })}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    case 'toc': {
      const resolvedEntries =
        block.locked && block.frozenEntries
          ? block.frozenEntries
          : block.autoUpdate === false
          ? tocEntries
          : tocEntries.filter((e) => e.level <= block.maxLevel);
      const startIdx = tocSlice?.entryStart ?? 0;
      const endIdx = tocSlice?.entryEnd ?? resolvedEntries.length;
      const slicedEntries = resolvedEntries.slice(startIdx, endIdx);
      const showTitle = tocSlice?.showTitle !== false;
      const isAuto = block.autoUpdate !== false;
      const isLocked = Boolean(block.locked);

      return (
        <div
          className="toc-block"
          data-toc-block-id={block.id}
          style={{
            fontFamily: defaults.fontFamily,
            borderColor: isLocked ? '#f59e0b' : undefined,
          }}
          onClick={() => onFocusBlock(block.id)}
        >
          {showTitle && (
            <div className="toc-title" data-toc-title style={{ borderBottomColor: defaults.accentColor, flexWrap: 'wrap', gap: 6 }}>
              {isMeasurement || isLocked ? (
                <span style={{ fontWeight: 700, fontSize: '13pt', color: defaults.headingColor }}>
                  {block.title}
                </span>
              ) : (
                <input
                  className="cover-editable-input"
                  value={block.title}
                  onChange={(e) => onUpdateBlock({ ...block, title: e.target.value })}
                  style={{ fontWeight: 700, fontSize: '13pt', color: defaults.headingColor, flex: 1, minWidth: 160 }}
                />
              )}
              {!isMeasurement && (
                <div className="no-print" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`tool-btn ${isLocked ? 'active' : ''}`}
                    style={{ height: 22, fontSize: 10.5, padding: '0 7px' }}
                    title={isLocked ? 'Unlock Index to allow edits/updates' : 'Lock Index page (freeze current entries)'}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!isLocked) {
                        onUpdateBlock({ ...block, locked: true, frozenEntries: resolvedEntries });
                      } else {
                        onUpdateBlock({ ...block, locked: false, frozenEntries: undefined });
                      }
                    }}
                  >
                    {isLocked ? <Lock size={11} /> : <Unlock size={11} />}
                    {isLocked ? 'Locked' : 'Lock Index'}
                  </button>
                  <button
                    type="button"
                    className={`tool-btn ${!isAuto ? 'active' : ''}`}
                    style={{ height: 22, fontSize: 10.5, padding: '0 7px' }}
                    disabled={isLocked}
                    title={
                      isAuto
                        ? 'Auto-Update ON (tracks all headings). Click to switch to Manual mode to pick headings via right-click.'
                        : 'Manual Index Mode (use right-click on any heading to Add/Remove). Click to restore Auto-Update.'
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isAuto) {
                        onUpdateBlock({
                          ...block,
                          autoUpdate: false,
                          manualBlockIds:
                            block.manualBlockIds && block.manualBlockIds.length > 0
                              ? block.manualBlockIds
                              : resolvedEntries.map((ent) => ent.blockId),
                        });
                      } else {
                        onUpdateBlock({ ...block, autoUpdate: true });
                      }
                    }}
                  >
                    <RefreshCw size={11} />
                    {isAuto ? `Auto (${resolvedEntries.length})` : `Manual (${resolvedEntries.length})`}
                  </button>
                </div>
              )}
            </div>
          )}

          {slicedEntries.length === 0 ? (
            <div style={{ fontSize: '10pt', color: '#64748b', fontStyle: 'italic' }}>
              {isAuto
                ? 'Add Heading 1 / Heading 2 / Heading 3 blocks to populate the automatic index.'
                : 'Manual Index Mode: Right-click any Heading / Subheading in your report and choose "Add to Index (TOC)".'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {slicedEntries.map((entry, idx) => (
                <div
                  key={`${entry.blockId}_${startIdx + idx}`}
                  data-toc-entry-index={startIdx + idx}
                  className="toc-row"
                  onClick={(e) => {
                    e.stopPropagation();
                    onJumpToBlock?.(entry.blockId);
                  }}
                  style={{
                    paddingLeft: `${(entry.level - 1) * 18}px`,
                    fontSize: entry.level === 1 ? '10.5pt' : entry.level === 2 ? '10pt' : '9.5pt',
                    fontWeight: entry.level === 1 ? 600 : 400,
                    color: defaults.textColor,
                  }}
                >
                  <span>
                    {entry.numberLabel ? `${entry.numberLabel} ` : ''}
                    {entry.text}
                  </span>
                  {block.dotLeader && <span className="toc-dots" />}
                  {block.showPageNumbers && (
                    <span style={{ fontWeight: 600, color: defaults.accentColor, minWidth: 20, textAlign: 'right' }}>
                      {entry.displayPage}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    case 'heading': {
      const sizePt =
        block.fontSize ??
        (block.level === 1 ? defaults.h1FontSize : block.level === 2 ? defaults.h2FontSize : defaults.h3FontSize);
      const tag = block.level === 1 ? 'h1' : block.level === 2 ? 'h2' : 'h3';
      const isSel = !isMeasurement && activeBlockId === block.id;

      return (
        <div
          className={`text-resizable-frame ${isSel ? 'selected-frame' : ''}`}
          style={{
            position: 'relative',
            width: block.widthPx ? `${block.widthPx}px` : '100%',
            maxWidth: '100%',
            display: 'flex',
            alignItems: 'baseline',
            gap: 8,
            justifyContent:
              block.align === 'center' ? 'center' : block.align === 'right' ? 'flex-end' : 'flex-start',
            borderBottom: block.level === 1 ? `1.5px solid ${defaults.accentColor}33` : undefined,
            paddingBottom: block.level === 1 ? 4 : 0,
            marginTop: block.level === 1 ? 8 : 4,
          }}
        >
          {isSel && (
            <div className="text-resize-mini-bar no-print" onClick={(e) => e.stopPropagation()}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, cursor: 'pointer' }} title="Toggle numbering prefix (1., 1.1) for this heading">
                <input
                  type="checkbox"
                  checked={Boolean(block.numberless)}
                  onChange={(e) => onUpdateBlock({ ...block, numberless: e.target.checked })}
                />
                No-#
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, cursor: 'pointer' }} title="Include this heading in Automatic Index (TOC)">
                <input
                  type="checkbox"
                  checked={block.includeInIndex !== false}
                  onChange={(e) => onUpdateBlock({ ...block, includeInIndex: e.target.checked })}
                />
                In Index
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(block.scaleFontOnResize)}
                  onChange={(e) => onUpdateBlock({ ...block, scaleFontOnResize: e.target.checked })}
                />
                Auto-Text
              </label>
              {block.widthPx ? (
                <button
                  type="button"
                  onClick={() => onUpdateBlock({ ...block, widthPx: null })}
                  style={{ border: 'none', background: 'transparent', color: '#2563eb', cursor: 'pointer', fontSize: 10, padding: 0 }}
                >
                  Reset W
                </button>
              ) : null}
            </div>
          )}
          {headingNumber && (
            <span
              style={{
                fontFamily: block.fontFamily || defaults.fontFamily,
                fontSize: `${sizePt}pt`,
                fontWeight: 700,
                color: defaults.accentColor,
                userSelect: 'none',
              }}
            >
              {headingNumber}
            </span>
          )}
          <RichEditable
            tagName={tag}
            blockId={block.id}
            html={block.html}
            onFocus={() => onFocusBlock(block.id)}
            onChange={(html) => onUpdateBlock({ ...block, html })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                onAddParagraphAfter?.(block.id);
              }
            }}
            style={{
              flex: block.align === 'center' || block.align === 'right' ? undefined : 1,
              margin: 0,
              fontFamily: block.fontFamily || defaults.fontFamily,
              fontSize: `${sizePt}pt`,
              fontWeight: 700,
              color: block.color || defaults.headingColor,
              textAlign: block.align,
              lineHeight: 1.25,
            }}
          />
          {isSel && (
            <>
              <div
                className="resize-handle se no-print"
                title="Drag corner to resize Heading width (toggle Auto-Text to scale font)"
                onMouseDown={(e) =>
                  startTextResize(e, block, sizePt, (nextW, nextFont) =>
                    onUpdateBlock({ ...block, widthPx: nextW, fontSize: nextFont })
                  )
                }
              />
              <div
                className="resize-handle e no-print"
                onMouseDown={(e) =>
                  startTextResize(e, block, sizePt, (nextW, nextFont) =>
                    onUpdateBlock({ ...block, widthPx: nextW, fontSize: nextFont })
                  )
                }
              />
            </>
          )}
        </div>
      );
    }

    case 'paragraph': {
      const pb = block as ParagraphBlock;
      const indentPx = pb.indent * 24;
      const marker =
        pb.listType === 'bullet' ? '•' : pb.listType === 'numbered' ? `${paragraphNumber ?? 1}.` : null;
      const isSel = !isMeasurement && activeBlockId === pb.id;
      const sizePt = pb.fontSize ?? defaults.baseFontSize;

      return (
        <div
          className={`text-resizable-frame ${isSel ? 'selected-frame' : ''}`}
          style={{
            position: 'relative',
            width: pb.widthPx ? `${pb.widthPx}px` : '100%',
            maxWidth: '100%',
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8,
            paddingLeft: `${indentPx + (marker ? 8 : 0)}px`,
          }}
        >
          {isSel && (
            <div className="text-resize-mini-bar no-print" onClick={(e) => e.stopPropagation()}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(pb.scaleFontOnResize)}
                  onChange={(e) => onUpdateBlock({ ...pb, scaleFontOnResize: e.target.checked })}
                />
                Auto-Text
              </label>
              {pb.widthPx ? (
                <button
                  type="button"
                  onClick={() => onUpdateBlock({ ...pb, widthPx: null })}
                  style={{ border: 'none', background: 'transparent', color: '#2563eb', cursor: 'pointer', fontSize: 10, padding: 0 }}
                >
                  Reset W
                </button>
              ) : null}
            </div>
          )}
          {marker && (
            <span
              style={{
                fontFamily: pb.fontFamily || defaults.fontFamily,
                fontSize: `${sizePt}pt`,
                lineHeight: pb.lineHeight ?? defaults.lineHeight,
                color: pb.color || defaults.textColor,
                fontWeight: pb.listType === 'numbered' ? 600 : 700,
                userSelect: 'none',
                minWidth: 16,
              }}
            >
              {marker}
            </span>
          )}
          <RichEditable
            tagName="div"
            blockId={pb.id}
            html={pb.html}
            placeholder="Type text here... (Enter for new block, Shift+Enter for line break)"
            onFocus={() => onFocusBlock(pb.id)}
            onChange={(html) => onUpdateBlock({ ...pb, html })}
            onSplitAtCaret={(beforeHtml, afterHtml) => {
              if (onSplitParagraph) {
                onSplitParagraph(pb.id, beforeHtml, afterHtml);
              } else {
                onUpdateBlock({ ...pb, html: beforeHtml });
                onAddParagraphAfter?.(pb.id, afterHtml);
              }
            }}
            onBackspaceEmpty={() => onBackspaceEmptyBlock?.(pb.id)}
            style={{
              flex: 1,
              fontFamily: pb.fontFamily || defaults.fontFamily,
              fontSize: `${sizePt}pt`,
              color: pb.color || defaults.textColor,
              lineHeight: pb.lineHeight ?? defaults.lineHeight,
              textAlign: pb.align,
              minHeight: '1.3em',
            }}
          />
          {isSel && (
            <>
              <div
                className="resize-handle se no-print"
                title="Drag corner to resize paragraph box width (toggle Auto-Text to scale font)"
                onMouseDown={(e) =>
                  startTextResize(e, pb, sizePt, (nextW, nextFont) =>
                    onUpdateBlock({ ...pb, widthPx: nextW, fontSize: nextFont })
                  )
                }
              />
              <div
                className="resize-handle e no-print"
                onMouseDown={(e) =>
                  startTextResize(e, pb, sizePt, (nextW, nextFont) =>
                    onUpdateBlock({ ...pb, widthPx: nextW, fontSize: nextFont })
                  )
                }
              />
            </>
          )}
        </div>
      );
    }

    case 'checklist': {
      const ch = block as ChecklistBlock;
      const checkedCount = ch.items.filter((i) => i.state === 'checked').length;
      const crossedCount = ch.items.filter((i) => i.state === 'crossed').length;

      return (
        <div
          className="checklist-box"
          style={{ fontFamily: defaults.fontFamily }}
          onClick={() => onFocusBlock(ch.id)}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            {isMeasurement ? (
              <div style={{ fontWeight: 700, fontSize: '10.5pt', color: defaults.headingColor }}>{ch.title}</div>
            ) : (
              <input
                className="cover-editable-input"
                value={ch.title}
                onChange={(e) => onUpdateBlock({ ...ch, title: e.target.value })}
                style={{ fontWeight: 700, fontSize: '10.5pt', color: defaults.headingColor }}
              />
            )}
            <span style={{ fontSize: '9pt', color: '#475569', whiteSpace: 'nowrap', marginLeft: 8 }}>
              <span style={{ color: '#15803d', fontWeight: 700 }}>✓ {checkedCount}</span>
              {' · '}
              <span style={{ color: '#b91c1c', fontWeight: 700 }}>✗ {crossedCount}</span>
              {' · '}
              <span>Total {ch.items.length}</span>
            </span>
          </div>

          {ch.items.map((item, idx) => (
            <div key={item.id} className="checklist-item-row">
              <TriCheckbox
                state={item.state}
                onChange={(nextState) => {
                  const nextItems = ch.items.map((it, i) => (i === idx ? { ...it, state: nextState } : it));
                  onUpdateBlock({ ...ch, items: nextItems });
                }}
              />
              {isMeasurement ? (
                <div style={{ flex: 1, fontSize: `${defaults.baseFontSize}pt` }}>{item.text}</div>
              ) : (
                <input
                  className="cover-editable-input"
                  value={item.text}
                  onChange={(e) => {
                    const nextItems = ch.items.map((it, i) =>
                      i === idx ? { ...it, text: e.target.value } : it
                    );
                    onUpdateBlock({ ...ch, items: nextItems });
                  }}
                  style={{
                    flex: 1,
                    fontSize: `${defaults.baseFontSize}pt`,
                    color: item.state === 'crossed' ? '#991b1b' : defaults.textColor,
                  }}
                />
              )}
              {!isMeasurement && ch.items.length > 1 && (
                <button
                  type="button"
                  className="tool-btn danger no-print"
                  title="Remove item"
                  onClick={() =>
                    onUpdateBlock({ ...ch, items: ch.items.filter((_, i) => i !== idx) })
                  }
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}

          {!isMeasurement ? (
            <button
              type="button"
              className="tool-btn no-print"
              style={{ marginTop: 6, fontSize: 11.5 }}
              onClick={() =>
                onUpdateBlock({
                  ...ch,
                  items: [...ch.items, { id: nextId('ci'), state: 'unchecked', text: 'New verification item' }],
                })
              }
            >
              <Plus size={13} /> Add Checklist Item
            </button>
          ) : (
            <div style={{ marginTop: 6, height: 28 }} />
          )}
        </div>
      );
    }

    case 'table': {
      return (
        <div
          style={{ fontFamily: defaults.fontFamily }}
          onClick={() => onFocusBlock(block.id)}
        >
          <TableBlockView
            block={block}
            defaults={defaults}
            activeCell={activeCell}
            selectedRange={selectedRange}
            onSelectCell={(sel) => {
              onFocusBlock(block.id);
              onSelectCell(sel);
            }}
            onSelectRange={onSelectRange}
            onUpdateBlock={(nextTbl) => onUpdateBlock(nextTbl)}
            rowStart={tableSlice?.rowStart}
            rowEnd={tableSlice?.rowEnd}
            repeatHeader={tableSlice?.repeatHeader}
            isMeasurement={isMeasurement}
            isFormulaBarSelecting={isFormulaBarSelecting}
            activeFormulaPreview={activeFormulaPreview}
            onInsertFormulaRef={onInsertFormulaRef}
            swapPendingCell={swapPendingCell}
            onSetSwapPendingCell={onSetSwapPendingCell}
            onSaveTableTemplate={onSaveTableTemplate}
            allTables={allTables}
            highlightFixedVar={highlightFixedVar}
            isBlockSelected={!isMeasurement && activeBlockId === block.id}
            onUndo={onUndo}
            onRedo={onRedo}
            onTransferToPageAtPoint={onTransferToPageAtPoint}
            onSplitTableIntoTwoParts={onSplitTableIntoTwoParts}
          />
        </div>
      );
    }

    case 'textbox': {
      return (
        <TextBoxBlockView
          block={block}
          defaults={defaults}
          isSelected={!isMeasurement && activeBlockId === block.id}
          isMeasurement={isMeasurement}
          onFocus={() => onFocusBlock(block.id)}
          onUpdate={(next) => onUpdateBlock(next)}
          onTransferToPageAtPoint={onTransferToPageAtPoint}
        />
      );
    }

    case 'callout': {
      return (
        <div
          className={`callout-block variant-${block.variant}`}
          style={{ fontFamily: defaults.fontFamily }}
          onClick={() => onFocusBlock(block.id)}
        >
          {isMeasurement ? (
            <div style={{ fontWeight: 700, fontSize: '10.5pt', marginBottom: 4 }}>{block.title}</div>
          ) : (
            <input
              className="cover-editable-input"
              value={block.title}
              onChange={(e) => onUpdateBlock({ ...block, title: e.target.value })}
              style={{ fontWeight: 700, fontSize: '10.5pt', marginBottom: 3, color: '#0f172a' }}
            />
          )}
          <RichEditable
            blockId={block.id}
            html={block.html}
            onFocus={() => onFocusBlock(block.id)}
            onChange={(html) => onUpdateBlock({ ...block, html })}
            style={{ fontSize: `${Math.max(9.5, defaults.baseFontSize - 0.5)}pt`, lineHeight: 1.4 }}
          />
        </div>
      );
    }

    case 'image': {
      return (
        <ImageBlockView
          block={block}
          defaults={defaults}
          isSelected={!isMeasurement && activeBlockId === block.id}
          isMeasurement={isMeasurement}
          onFocus={() => onFocusBlock(block.id)}
          onUpdate={(next) => onUpdateBlock(next)}
          onScanTableWithOcr={onScanImageTableWithOcr}
          onTransferToPageAtPoint={onTransferToPageAtPoint}
        />
      );
    }

    case 'stamp': {
      return (
        <StampBlockView
          block={block}
          isSelected={!isMeasurement && activeBlockId === block.id}
          isMeasurement={isMeasurement}
          onFocus={() => onFocusBlock(block.id)}
          onUpdate={(next) => onUpdateBlock(next)}
          onTransferToPageAtPoint={onTransferToPageAtPoint}
        />
      );
    }

    case 'revision': {
      return (
        <RevisionBlockView
          block={block}
          defaults={defaults}
          isSelected={!isMeasurement && activeBlockId === block.id}
          isMeasurement={isMeasurement}
          onFocus={() => onFocusBlock(block.id)}
          onUpdate={(next) => onUpdateBlock(next)}
        />
      );
    }

    case 'signature': {
      const sb = block as SignatureBlock;
      return (
        <SignatureBlockView
          block={sb}
          defaults={defaults}
          isSelected={!isMeasurement && activeBlockId === block.id}
          isMeasurement={isMeasurement}
          onFocus={() => onFocusBlock(sb.id)}
          onUpdate={(next) => onUpdateBlock(next)}
        />
      );
    }

    case 'divider':
      return <hr style={{ border: 'none', borderTop: '1.5px solid #cbd5e1', margin: '6px 0' }} />;

    case 'pagebreak':
      return (
        <div className="pagebreak-pill no-print">
          <span>── Manual Page Break (Ctrl+Enter) ──</span>
        </div>
      );
  }
};
