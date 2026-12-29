import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Award,
  BarChart3,
  Bold,
  BookMarked,
  CheckSquare,
  ChevronDown,
  Columns,
  Eraser,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  History,
  Image as ImageIcon,
  Indent,
  Italic,
  Layers,
  List,
  ListOrdered,
  Lock,
  Merge,
  Minus,
  Outdent,
  Paintbrush,
  Palette,
  PenTool,
  Plus,
  QrCode,
  RotateCcw,
  Save,
  ScanText,
  Scissors,
  ShieldAlert,
  Sparkles,
  Split,
  Square,
  Strikethrough,
  Table as TableIcon,
  Trash2,
  Type,
  Underline,
  WrapText,
} from 'lucide-react';
import type {
  CellAlign,
  DocBlock,
  MarginPreset,
  NumberFormatKind,
  PageNumberFormat,
  PageNumberPosition,
  PageOrientation,
  PageSizeKey,
  ReportDocument,
  TableBlock,
  TextAlign,
} from '../types/document';
import { MARGIN_PRESETS_MM, PAGE_SIZES_MM } from '../utils/paginationEngine';
import {
  FONT_FAMILIES,
  FONT_SIZES_PT,
  HIGHLIGHT_COLORS,
  PRESET_COLORS,
  applyInlineCommand,
  applyInlineSpanStyle,
  hasNonCollapsedSelectionInEditable,
} from '../utils/richText';
import {
  createRevisionBlock,
  createStampBlock,
  createTableBlock,
  createTextBoxBlock,
  deleteTableColumn,
  deleteTableRow,
  fillDownTableColumn,
  insertTableColumn,
  insertTableRow,
  insertTableRowAtExactFirst,
  isTableHeaderRow,
  mergeTableCells,
  moveTableColumn,
  moveTableRow,
  nextId,
  normalizeCellRange,
  promoteRowToFirstHeading,
  shiftTableCell,
  splitTableCell,
  toggleTableHeaderRow,
  type CellRangeSelection,
} from '../utils/tableOps';
import type { ActiveCellSelection } from './TableBlockView';

export type RibbonTab = 'home' | 'insert' | 'table' | 'page';

interface RibbonToolbarProps {
  activeTab: RibbonTab;
  onChangeTab: (tab: RibbonTab) => void;
  doc: ReportDocument;
  onChangeDoc: (updater: (prev: ReportDocument) => ReportDocument) => void;
  activeBlock: DocBlock | null;
  activeCell: ActiveCellSelection | null;
  selectedRange?: CellRangeSelection | null;
  onInsertBlock: (block: DocBlock) => void;
  onUpdateActiveBlock: (next: DocBlock) => void;
  onResetStandardDefaults: () => void;
  showMarginGuides: boolean;
  onToggleMarginGuides: () => void;
  onInsertFormulaSnippet: (fnPrefix: string) => void;
  onOpenWatermark: () => void;
  onOpenDocImport?: () => void;
  onOpenCoverDesigner?: () => void;
  onOpenTemplateLibrary?: (mode?: 'browse' | 'save-table' | 'save-report') => void;
  onSaveTableTemplate?: (table: TableBlock) => void;
  onOpenCombineTables?: (tableId: string | null) => void;
  onResetVariableData?: () => void;
  onOpenBatchGenerator?: () => void;
  highlightFixedVar?: boolean;
  onToggleHighlightFixedVar?: () => void;
  onSelectCell?: (sel: ActiveCellSelection) => void;
  swapPendingCell?: ActiveCellSelection | null;
  onSetSwapPendingCell?: (sel: ActiveCellSelection | null) => void;
  formatPainterActive?: boolean;
  onToggleFormatPainter?: () => void;
  totalPagesCount?: number;
  activePhysicalPage?: number;
}

export const RibbonToolbar: React.FC<RibbonToolbarProps> = ({
  activeTab,
  onChangeTab,
  doc,
  onChangeDoc,
  activeBlock,
  activeCell,
  selectedRange = null,
  onInsertBlock,
  onUpdateActiveBlock,
  onResetStandardDefaults,
  showMarginGuides,
  onToggleMarginGuides,
  onInsertFormulaSnippet,
  onOpenWatermark,
  onOpenDocImport,
  onOpenCoverDesigner,
  onOpenTemplateLibrary,
  onSaveTableTemplate,
  onOpenCombineTables,
  onResetVariableData,
  onOpenBatchGenerator,
  highlightFixedVar = false,
  onToggleHighlightFixedVar,
  onSelectCell,
  swapPendingCell,
  onSetSwapPendingCell,
  formatPainterActive = false,
  onToggleFormatPainter,
  totalPagesCount = 1,
  activePhysicalPage = 1,
}) => {
  const [selectionFontPt, setSelectionFontPt] = useState<number | null>(null);
  const [orientFromPg, setOrientFromPg] = useState(1);
  const [orientToPg, setOrientToPg] = useState(1);
  const [showTextColors, setShowTextColors] = useState(false);
  const [showHighlights, setShowHighlights] = useState(false);
  const [showTablePicker, setShowTablePicker] = useState(false);
  const [showTolerancePop, setShowTolerancePop] = useState(false);
  const [tolMin, setTolMin] = useState('');
  const [tolMax, setTolMax] = useState('');
  const [showDropdownPop, setShowDropdownPop] = useState(false);
  const [dropdownOptionsDraft, setDropdownOptionsDraft] = useState('Pass, Fail, N/A, Hold');
  const [gridHover, setGridHover] = useState<{ r: number; c: number }>({ r: 4, c: 4 });
  const [customRows, setCustomRows] = useState(5);
  const [customCols, setCustomCols] = useState(4);
  const ribbonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showTextColors && !showHighlights && !showTablePicker && !showTolerancePop && !showDropdownPop) return;
    const onOutside = (e: MouseEvent) => {
      if (ribbonRef.current && !ribbonRef.current.contains(e.target as Node)) {
        setShowTextColors(false);
        setShowHighlights(false);
        setShowTablePicker(false);
        setShowTolerancePop(false);
        setShowDropdownPop(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowTextColors(false);
        setShowHighlights(false);
        setShowTablePicker(false);
        setShowTolerancePop(false);
        setShowDropdownPop(false);
      }
    };
    window.addEventListener('mousedown', onOutside, true);
    window.addEventListener('keydown', onEsc, true);
    return () => {
      window.removeEventListener('mousedown', onOutside, true);
      window.removeEventListener('keydown', onEsc, true);
    };
  }, [showDropdownPop, showHighlights, showTablePicker, showTextColors, showTolerancePop]);

  useEffect(() => {
    const syncSelectionFont = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) {
        setSelectionFontPt(null);
        return;
      }
      const node = sel.anchorNode;
      const el = node?.nodeType === Node.TEXT_NODE ? node.parentElement : (node as HTMLElement | null);
      const editable = el?.closest?.('[contenteditable="true"]') as HTMLElement | null;
      if (!editable || !el) {
        setSelectionFontPt(null);
        return;
      }
      const inlineEl = el.closest?.('span[style*="font-size"], font[size]') as HTMLElement | null;
      const targetEl = inlineEl || el;
      const px = parseFloat(window.getComputedStyle(targetEl).fontSize);
      if (Number.isFinite(px) && px > 0) {
        const pt = Math.round(((px * 72) / 96) * 2) / 2;
        setSelectionFontPt(pt);
      } else {
        setSelectionFontPt(null);
      }
    };
    document.addEventListener('selectionchange', syncSelectionFont);
    return () => document.removeEventListener('selectionchange', syncSelectionFont);
  }, []);

  const activeTable =
    activeBlock?.type === 'table'
      ? (activeBlock as TableBlock)
      : activeCell
      ? ((doc.blocks.find((b) => b.id === activeCell.blockId && b.type === 'table') as TableBlock) ?? null)
      : null;

  const selectedCell =
    activeTable && activeCell && activeCell.blockId === activeTable.id
      ? activeTable.rows[activeCell.row]?.[activeCell.col] ?? null
      : null;

  const patchSelectedCells = (patch: Partial<import('../types/document').TableCell>) => {
    if (!activeTable || !activeCell) return;
    const norm =
      selectedRange && selectedRange.blockId === activeTable.id
        ? normalizeCellRange(selectedRange)
        : { rMin: activeCell.row, rMax: activeCell.row, cMin: activeCell.col, cMax: activeCell.col };
    const nextRows = activeTable.rows.map((r, ri) =>
      ri >= norm.rMin && ri <= norm.rMax
        ? r.map((c, ci) => (ci >= norm.cMin && ci <= norm.cMax ? { ...c, ...patch } : c))
        : r
    );
    onUpdateActiveBlock({ ...activeTable, rows: nextRows });
  };

  const applyFontFamily = (fontFamily: string) => {
    if (hasNonCollapsedSelectionInEditable()) {
      applyInlineSpanStyle('fontFamily', fontFamily);
      return;
    }
    if (selectedCell && activeTable && activeCell) {
      patchSelectedCells({ fontFamily });
      return;
    }
    if (activeBlock && (activeBlock.type === 'paragraph' || activeBlock.type === 'heading')) {
      onUpdateActiveBlock({ ...activeBlock, fontFamily });
    } else if (activeBlock?.type === 'textbox') {
      onUpdateActiveBlock({ ...activeBlock, fontFamily });
    } else {
      onChangeDoc((prev) => ({ ...prev, defaults: { ...prev.defaults, fontFamily } }));
    }
  };

  const applyFontSize = (pt: number) => {
    setSelectionFontPt(pt);
    if (hasNonCollapsedSelectionInEditable()) {
      applyInlineSpanStyle('fontSize', `${pt}pt`);
      return;
    }
    if (selectedCell && activeTable && activeCell) {
      patchSelectedCells({ fontSize: pt });
      return;
    }
    if (activeBlock && (activeBlock.type === 'paragraph' || activeBlock.type === 'heading' || activeBlock.type === 'textbox')) {
      onUpdateActiveBlock({ ...activeBlock, fontSize: pt });
    } else {
      onChangeDoc((prev) => ({ ...prev, defaults: { ...prev.defaults, baseFontSize: pt } }));
    }
  };

  const applyTextColor = (color: string) => {
    setShowTextColors(false);
    if (hasNonCollapsedSelectionInEditable()) {
      applyInlineSpanStyle('color', color);
      return;
    }
    if (selectedCell && activeTable && activeCell) {
      patchSelectedCells({ color });
      return;
    }
    if (activeBlock && (activeBlock.type === 'paragraph' || activeBlock.type === 'heading')) {
      onUpdateActiveBlock({ ...activeBlock, color });
    } else if (activeBlock?.type === 'textbox') {
      onUpdateActiveBlock({ ...activeBlock, textColor: color });
    } else {
      onChangeDoc((prev) => ({ ...prev, defaults: { ...prev.defaults, textColor: color } }));
    }
  };

  const applyHighlightColor = (bg: string) => {
    setShowHighlights(false);
    if (hasNonCollapsedSelectionInEditable()) {
      applyInlineSpanStyle('backgroundColor', bg);
      return;
    }
    if (selectedCell && activeTable && activeCell) {
      patchSelectedCells({ bgColor: bg === 'transparent' ? undefined : bg });
    } else if (activeBlock?.type === 'textbox') {
      onUpdateActiveBlock({ ...activeBlock, bgColor: bg === 'transparent' ? '#ffffff' : bg });
    }
  };

  const applyAlignment = (align: TextAlign) => {
    if (selectedCell && activeTable && activeCell) {
      const cellAlign: CellAlign = align === 'justify' ? 'left' : align;
      patchSelectedCells({ align: cellAlign });
      return;
    }
    if (activeBlock && (activeBlock.type === 'paragraph' || activeBlock.type === 'heading' || activeBlock.type === 'textbox')) {
      onUpdateActiveBlock({ ...activeBlock, align });
    } else if (activeBlock?.type === 'image') {
      const cellAlign: CellAlign = align === 'justify' ? 'center' : align;
      onUpdateActiveBlock({ ...activeBlock, align: cellAlign });
    }
  };

  const toggleBoldItalicUnderline = (style: 'bold' | 'italic' | 'underline' | 'strikeThrough') => {
    if (hasNonCollapsedSelectionInEditable()) {
      applyInlineCommand(style);
      return;
    }
    if (selectedCell && activeTable && activeCell && style !== 'strikeThrough') {
      if (style === 'bold') patchSelectedCells({ bold: !selectedCell.bold });
      else if (style === 'italic') patchSelectedCells({ italic: !selectedCell.italic });
      else if (style === 'underline') patchSelectedCells({ underline: !selectedCell.underline });
      return;
    }
    applyInlineCommand(style);
  };

  const convertActiveTextBlock = (kind: 'normal' | 'h1' | 'h2' | 'h3') => {
    if (!activeBlock || (activeBlock.type !== 'paragraph' && activeBlock.type !== 'heading')) return;
    if (kind === 'normal') {
      onUpdateActiveBlock({
        id: activeBlock.id,
        type: 'paragraph',
        html: activeBlock.html,
        align: activeBlock.align,
        fontFamily: activeBlock.fontFamily,
        color: activeBlock.color,
        listType: 'none',
        indent: 0,
      });
    } else {
      const level = kind === 'h1' ? 1 : kind === 'h2' ? 2 : 3;
      onUpdateActiveBlock({
        id: activeBlock.id,
        type: 'heading',
        level,
        html: activeBlock.html,
        align: activeBlock.align,
        fontFamily: activeBlock.fontFamily,
        color: activeBlock.color,
      });
    }
  };

  const activeHeadingDefaultSize =
    activeBlock?.type === 'heading'
      ? activeBlock.level === 1
        ? doc.defaults.h1FontSize
        : activeBlock.level === 2
        ? doc.defaults.h2FontSize
        : doc.defaults.h3FontSize
      : undefined;

  const activeTableCellSize =
    selectedCell && activeTable && activeCell
      ? selectedCell.fontSize ??
        (activeTable.hasHeaderRow && activeCell.row === 0
          ? doc.defaults.tableHeaderFontSize
          : doc.defaults.tableBodyFontSize)
      : undefined;

  const activeTextBlockSize =
    activeBlock && (activeBlock.type === 'paragraph' || activeBlock.type === 'heading' || activeBlock.type === 'textbox')
      ? activeBlock.fontSize
      : undefined;

  const currentFontSize =
    selectionFontPt ??
    activeTableCellSize ??
    activeTextBlockSize ??
    activeHeadingDefaultSize ??
    doc.defaults.baseFontSize;

  const fontSizeOptions = FONT_SIZES_PT.includes(currentFontSize)
    ? FONT_SIZES_PT
    : [...FONT_SIZES_PT, currentFontSize].sort((a, b) => a - b);

  return (
    <div ref={ribbonRef} className="ribbon-wrapper no-print">
      <div className="ribbon-tabs">
        <button
          type="button"
          className={`ribbon-tab ${activeTab === 'home' ? 'active' : ''}`}
          onClick={() => onChangeTab('home')}
        >
          Home
        </button>
        <button
          type="button"
          className={`ribbon-tab ${activeTab === 'insert' ? 'active' : ''}`}
          onClick={() => onChangeTab('insert')}
        >
          Insert
        </button>
        <button
          type="button"
          className={`ribbon-tab context-badge ${activeTab === 'table' ? 'active' : ''}`}
          onClick={() => onChangeTab('table')}
        >
          <TableIcon size={13} />
          Table &amp; Excel Formulas
        </button>
        <button
          type="button"
          className={`ribbon-tab ${activeTab === 'page' ? 'active' : ''}`}
          onClick={() => onChangeTab('page')}
        >
          Page Setup &amp; Numbering
        </button>
      </div>

      {/* HOME TAB */}
      {activeTab === 'home' && (
        <div className="ribbon-toolbar">
          <div className="ribbon-group">
            <select
              className="tool-select"
              title="Font Family"
              value={
                selectedCell?.fontFamily
                  ? selectedCell.fontFamily
                  : activeBlock &&
                    (activeBlock.type === 'paragraph' ||
                      activeBlock.type === 'heading' ||
                      activeBlock.type === 'textbox') &&
                    activeBlock.fontFamily
                  ? activeBlock.fontFamily
                  : doc.defaults.fontFamily
              }
              onChange={(e) => applyFontFamily(e.target.value)}
              style={{ width: 145 }}
            >
              {FONT_FAMILIES.map((f) => (
                <option key={f.label} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>

            <select
              className="tool-select"
              title="Font Size (pt)"
              value={currentFontSize}
              onChange={(e) => applyFontSize(Number(e.target.value))}
              style={{ width: 66 }}
            >
              {fontSizeOptions.map((sz) => (
                <option key={sz} value={sz}>
                  {sz} pt
                </option>
              ))}
            </select>

            <button
              type="button"
              className="tool-btn"
              title="Increase Font Size (Ctrl+])"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFontSize(Math.min(48, currentFontSize + 1))}
            >
              A+
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Decrease Font Size (Ctrl+[)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyFontSize(Math.max(7, currentFontSize - 1))}
            >
              A-
            </button>
          </div>

          <div className="ribbon-group">
            <button
              type="button"
              className={`tool-btn ${selectedCell?.bold ? 'active' : ''}`}
              title="Bold (Ctrl+B)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleBoldItalicUnderline('bold')}
            >
              <Bold size={14} />
            </button>
            <button
              type="button"
              className={`tool-btn ${selectedCell?.italic ? 'active' : ''}`}
              title="Italic (Ctrl+I)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleBoldItalicUnderline('italic')}
            >
              <Italic size={14} />
            </button>
            <button
              type="button"
              className={`tool-btn ${selectedCell?.underline ? 'active' : ''}`}
              title="Underline (Ctrl+U)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleBoldItalicUnderline('underline')}
            >
              <Underline size={14} />
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Strikethrough (Ctrl+Shift+X)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => toggleBoldItalicUnderline('strikeThrough')}
            >
              <Strikethrough size={14} />
            </button>

            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="color-swatch-btn"
                title="Font Color"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setShowTextColors((s) => !s);
                  setShowHighlights(false);
                }}
              >
                <span style={{ fontWeight: 700 }}>A</span>
                <span className="color-bar" style={{ background: doc.defaults.textColor }} />
                <ChevronDown size={11} />
              </button>
              {showTextColors && (
                <div className="popover-menu" style={{ width: 170, display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 5 }}>
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      title={c}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyTextColor(c)}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 4,
                        border: '1px solid #cbd5e1',
                        background: c,
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                  <input
                    type="color"
                    title="Custom color"
                    onChange={(e) => applyTextColor(e.target.value)}
                    style={{ width: 24, height: 24, padding: 0, border: 'none', cursor: 'pointer' }}
                  />
                </div>
              )}
            </div>

            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="color-swatch-btn"
                title="Highlight / Cell Fill Color"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setShowHighlights((s) => !s);
                  setShowTextColors(false);
                }}
              >
                <Highlighter size={13} />
                <ChevronDown size={11} />
              </button>
              {showHighlights && (
                <div className="popover-menu" style={{ width: 145, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 5 }}>
                  {HIGHLIGHT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      title={c === 'transparent' ? 'No Fill' : c}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyHighlightColor(c)}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 4,
                        border: '1px solid #cbd5e1',
                        background: c === 'transparent' ? '#ffffff' : c,
                        cursor: 'pointer',
                        fontSize: 10,
                      }}
                    >
                      {c === 'transparent' ? '∅' : ''}
                    </button>
                  ))}
                  <input
                    type="color"
                    title="Custom Cell / Text Fill Color"
                    onChange={(e) => applyHighlightColor(e.target.value)}
                    style={{ width: 24, height: 24, padding: 0, border: 'none', cursor: 'pointer' }}
                  />
                </div>
              )}
            </div>
            {onToggleFormatPainter && (
              <button
                type="button"
                className={`tool-btn ${formatPainterActive ? 'active' : ''}`}
                title="Format Painter: Click to copy active formatting, then click target block/cell"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onToggleFormatPainter}
              >
                <Paintbrush size={13} /> Painter
              </button>
            )}
          </div>

          <div className="ribbon-group">
            <button
              type="button"
              className="tool-btn"
              title="Align Left (Ctrl+L)"
              onClick={() => applyAlignment('left')}
            >
              <AlignLeft size={14} />
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Align Center (Ctrl+E)"
              onClick={() => applyAlignment('center')}
            >
              <AlignCenter size={14} />
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Align Right (Ctrl+R)"
              onClick={() => applyAlignment('right')}
            >
              <AlignRight size={14} />
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Justify (Ctrl+J)"
              onClick={() => applyAlignment('justify')}
            >
              <AlignJustify size={14} />
            </button>
          </div>

          <div className="ribbon-group">
            <button
              type="button"
              className={`tool-btn ${activeBlock?.type === 'paragraph' && activeBlock.listType === 'bullet' ? 'active' : ''}`}
              title="Bullet List (Ctrl+Shift+L)"
              onClick={() => {
                if (activeBlock?.type === 'paragraph') {
                  onUpdateActiveBlock({
                    ...activeBlock,
                    listType: activeBlock.listType === 'bullet' ? 'none' : 'bullet',
                  });
                }
              }}
            >
              <List size={14} />
            </button>
            <button
              type="button"
              className={`tool-btn ${activeBlock?.type === 'paragraph' && activeBlock.listType === 'numbered' ? 'active' : ''}`}
              title="Numbered List"
              onClick={() => {
                if (activeBlock?.type === 'paragraph') {
                  onUpdateActiveBlock({
                    ...activeBlock,
                    listType: activeBlock.listType === 'numbered' ? 'none' : 'numbered',
                  });
                }
              }}
            >
              <ListOrdered size={14} />
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Decrease Indent"
              onClick={() => {
                if (activeBlock?.type === 'paragraph') {
                  onUpdateActiveBlock({
                    ...activeBlock,
                    indent: Math.max(0, activeBlock.indent - 1),
                  });
                }
              }}
            >
              <Outdent size={14} />
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Increase Indent"
              onClick={() => {
                if (activeBlock?.type === 'paragraph') {
                  onUpdateActiveBlock({
                    ...activeBlock,
                    indent: Math.min(4, activeBlock.indent + 1),
                  });
                }
              }}
            >
              <Indent size={14} />
            </button>

            <select
              className="tool-select"
              title="Line Spacing (Ctrl+1 / Ctrl+5 / Ctrl+2)"
              value={
                activeBlock &&
                (activeBlock.type === 'paragraph' ||
                  activeBlock.type === 'heading' ||
                  activeBlock.type === 'textbox' ||
                  activeBlock.type === 'callout') &&
                activeBlock.lineHeight
                  ? activeBlock.lineHeight
                  : doc.defaults.lineHeight
              }
              onChange={(e) => {
                const lh = Number(e.target.value);
                if (
                  activeBlock &&
                  (activeBlock.type === 'paragraph' ||
                    activeBlock.type === 'heading' ||
                    activeBlock.type === 'textbox' ||
                    activeBlock.type === 'callout')
                ) {
                  onUpdateActiveBlock({ ...activeBlock, lineHeight: lh });
                } else {
                  onChangeDoc((prev) => ({ ...prev, defaults: { ...prev.defaults, lineHeight: lh } }));
                }
              }}
              style={{ width: 62 }}
            >
              <option value={0.9}>0.9×</option>
              <option value={1.0}>1.0×</option>
              <option value={1.15}>1.15×</option>
              <option value={1.25}>1.25×</option>
              <option value={1.45}>1.45×</option>
              <option value={1.5}>1.5×</option>
              <option value={2.0}>2.0×</option>
              <option value={2.5}>2.5×</option>
            </select>

            {activeBlock &&
              (activeBlock.type === 'heading' ||
                activeBlock.type === 'paragraph' ||
                activeBlock.type === 'textbox' ||
                activeBlock.type === 'callout') && (
                <>
                  <label
                    title="Letter Spacing (px) for selected Heading / Paragraph / Box"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5, color: '#475569' }}
                  >
                    <span>Aa↔</span>
                    <input
                      type="number"
                      step={0.5}
                      min={-2}
                      max={16}
                      className="tool-input"
                      aria-label="Letter spacing px"
                      style={{ width: 42, height: 24, padding: '0 3px', fontSize: 11 }}
                      value={activeBlock.letterSpacingPx ?? 0}
                      onChange={(e) =>
                        onUpdateActiveBlock({ ...activeBlock, letterSpacingPx: Number(e.target.value) })
                      }
                    />
                  </label>
                  <label
                    title="Space Before / Margin Top (px)"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 10.5, color: '#475569' }}
                  >
                    <span>↑</span>
                    <input
                      type="number"
                      min={0}
                      max={80}
                      className="tool-input"
                      aria-label="Margin top px"
                      style={{ width: 38, height: 24, padding: '0 3px', fontSize: 11 }}
                      value={activeBlock.marginTopPx ?? 0}
                      onChange={(e) =>
                        onUpdateActiveBlock({ ...activeBlock, marginTopPx: Number(e.target.value) })
                      }
                    />
                  </label>
                  <label
                    title="Space After / Margin Bottom (px)"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 10.5, color: '#475569' }}
                  >
                    <span>↓</span>
                    <input
                      type="number"
                      min={0}
                      max={80}
                      className="tool-input"
                      aria-label="Margin bottom px"
                      style={{ width: 38, height: 24, padding: '0 3px', fontSize: 11 }}
                      value={activeBlock.marginBottomPx ?? 0}
                      onChange={(e) =>
                        onUpdateActiveBlock({ ...activeBlock, marginBottomPx: Number(e.target.value) })
                      }
                    />
                  </label>
                  <label
                    title="Inner Box Padding (px)"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 10.5, color: '#475569' }}
                  >
                    <span>Pad</span>
                    <input
                      type="number"
                      min={0}
                      max={40}
                      className="tool-input"
                      aria-label="Inner padding px"
                      style={{ width: 38, height: 24, padding: '0 3px', fontSize: 11 }}
                      value={activeBlock.paddingTopPx ?? 0}
                      onChange={(e) => {
                        const p = Math.max(0, Number(e.target.value));
                        onUpdateActiveBlock({
                          ...activeBlock,
                          paddingTopPx: p,
                          paddingBottomPx: p,
                          paddingLeftPx: p,
                          paddingRightPx: p,
                        });
                      }}
                    />
                  </label>
                </>
              )}
          </div>

          <div className="ribbon-group">
            <button
              type="button"
              className={`tool-btn ${activeBlock?.type === 'paragraph' ? 'active' : ''}`}
              title="Normal Text (Ctrl+Alt+0)"
              onClick={() => convertActiveTextBlock('normal')}
            >
              Normal
            </button>
            <button
              type="button"
              className={`tool-btn ${activeBlock?.type === 'heading' && activeBlock.level === 1 ? 'active' : ''}`}
              title="Heading 1 (Ctrl+Alt+1)"
              onClick={() => convertActiveTextBlock('h1')}
            >
              H1
            </button>
            <button
              type="button"
              className={`tool-btn ${activeBlock?.type === 'heading' && activeBlock.level === 2 ? 'active' : ''}`}
              title="Heading 2 (Ctrl+Alt+2)"
              onClick={() => convertActiveTextBlock('h2')}
            >
              H2
            </button>
            <button
              type="button"
              className={`tool-btn ${activeBlock?.type === 'heading' && activeBlock.level === 3 ? 'active' : ''}`}
              title="Heading 3 (Ctrl+Alt+3)"
              onClick={() => convertActiveTextBlock('h3')}
            >
              H3
            </button>
          </div>

          <div className="ribbon-group">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={doc.defaults.autoNumberHeadings}
                onChange={(e) =>
                  onChangeDoc((prev) => ({
                    ...prev,
                    defaults: { ...prev.defaults, autoNumberHeadings: e.target.checked },
                  }))
                }
              />
              Auto-Number Headings
            </label>
            <button
              type="button"
              className="tool-btn"
              title="Insert Numberless Heading (excluded from 1., 1.1 auto-numbering)"
              onClick={() =>
                onInsertBlock({
                  id: nextId('h'),
                  type: 'heading',
                  level: 1,
                  html: 'Numberless Heading',
                  align: 'left',
                  numberless: true,
                  includeInIndex: true,
                })
              }
            >
              + No-# H1
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Quick Insert 4×4 Table"
              onClick={() => onInsertBlock(createTableBlock(4, 4))}
            >
              <TableIcon size={13} /> + Table
            </button>
            {onOpenDocImport && (
              <button
                type="button"
                className="tool-btn active"
                title="Upload PDF, Word, Excel, or Scanned Image (OCR) to convert into editable blocks"
                onClick={onOpenDocImport}
              >
                <ScanText size={13} /> Upload / OCR
              </button>
            )}
            <button
              type="button"
              className="tool-btn"
              title="Apply Standard Report Font, Sizes & Spacing Defaults"
              onClick={onResetStandardDefaults}
            >
              <RotateCcw size={13} /> Standard Defaults
            </button>
            {onResetVariableData && (
              <button
                type="button"
                className="tool-btn"
                title="Reset Only Variable Data (keeps Fixed 🔒 values, Headings & Excel Formulas intact)"
                onClick={onResetVariableData}
              >
                <Eraser size={13} /> Reset Var Data
              </button>
            )}
          </div>
        </div>
      )}

      {/* INSERT TAB */}
      {activeTab === 'insert' && (
        <div className="ribbon-toolbar">
          {onOpenCoverDesigner && (
            <div className="ribbon-group">
              <button
                type="button"
                className="tool-btn active"
                title="Design or insert a styled Cover Page (8 presets, colors, logo, background photo)"
                onClick={onOpenCoverDesigner}
              >
                <Palette size={14} /> Cover Design
              </button>
            </div>
          )}
          <div className="ribbon-group">
            <button
              type="button"
              className="tool-btn"
              onClick={() =>
                onInsertBlock({
                  id: `p_${Date.now()}`,
                  type: 'paragraph',
                  html: 'New paragraph text...',
                  align: 'left',
                  listType: 'none',
                  indent: 0,
                })
              }
            >
              <Type size={14} /> Paragraph
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() =>
                onInsertBlock({
                  id: `h1_${Date.now()}`,
                  type: 'heading',
                  level: 1,
                  html: 'New Section Heading',
                  align: 'left',
                })
              }
            >
              <Heading1 size={14} /> Heading 1
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() =>
                onInsertBlock({
                  id: `h2_${Date.now()}`,
                  type: 'heading',
                  level: 2,
                  html: 'New Subsection',
                  align: 'left',
                })
              }
            >
              <Heading2 size={14} /> Heading 2
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() =>
                onInsertBlock({
                  id: `h3_${Date.now()}`,
                  type: 'heading',
                  level: 3,
                  html: 'Sub-topic',
                  align: 'left',
                })
              }
            >
              <Heading3 size={14} /> Heading 3
            </button>
          </div>

          <div className="ribbon-group" style={{ position: 'relative' }}>
            <button
              type="button"
              className="tool-btn active"
              onClick={() => setShowTablePicker((s) => !s)}
            >
              <TableIcon size={14} /> Insert Table <ChevronDown size={11} />
            </button>
            {showTablePicker && (
              <div className="popover-menu" style={{ width: 230 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 6 }}>
                  Table Size: {gridHover.r} Rows × {gridHover.c} Columns
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 3, marginBottom: 10 }}>
                  {Array.from({ length: 8 }, (_, rIdx) =>
                    Array.from({ length: 8 }, (__, cIdx) => {
                      const active = rIdx + 1 <= gridHover.r && cIdx + 1 <= gridHover.c;
                      return (
                        <div
                          key={`${rIdx}-${cIdx}`}
                          onMouseEnter={() => setGridHover({ r: rIdx + 1, c: cIdx + 1 })}
                          onClick={() => {
                            onInsertBlock(createTableBlock(rIdx + 1, cIdx + 1));
                            setShowTablePicker(false);
                          }}
                          style={{
                            width: 22,
                            height: 18,
                            border: `1px solid ${active ? '#2563eb' : '#cbd5e1'}`,
                            background: active ? '#dbeafe' : '#ffffff',
                            borderRadius: 2,
                            cursor: 'pointer',
                          }}
                        />
                      );
                    })
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, borderTop: '1px solid #e2e8f0', paddingTop: 8 }}>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={customRows}
                    onChange={(e) => setCustomRows(Math.max(1, Number(e.target.value)))}
                    className="tool-input"
                    style={{ width: 48 }}
                  />
                  <span style={{ fontSize: 11 }}>×</span>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={customCols}
                    onChange={(e) => setCustomCols(Math.max(1, Number(e.target.value)))}
                    className="tool-input"
                    style={{ width: 48 }}
                  />
                  <button
                    type="button"
                    className="tool-btn active"
                    style={{ flex: 1 }}
                    onClick={() => {
                      onInsertBlock(createTableBlock(customRows, customCols));
                      setShowTablePicker(false);
                    }}
                  >
                    Create
                  </button>
                </div>
                <button
                  type="button"
                  className="tool-btn"
                  style={{ width: '100%', marginTop: 6, justifyContent: 'flex-start' }}
                  onClick={() => {
                    onInsertBlock(
                      createTableBlock(5, 4, {
                        caption: 'Verification Checklist Table',
                        headers: ['Item', 'Specification', 'Status (✓/✗)', 'Remarks'],
                        checkboxCols: [2],
                      })
                    );
                    setShowTablePicker(false);
                  }}
                >
                  + Insert QA Checkbox Table
                </button>
              </div>
            )}

            <button
              type="button"
              className="tool-btn"
              onClick={() =>
                onInsertBlock({
                  id: `chk_${Date.now()}`,
                  type: 'checklist',
                  title: 'Verification Checklist',
                  items: [
                    { id: `ci_${Date.now()}_1`, state: 'checked', text: 'Passed requirement' },
                    { id: `ci_${Date.now()}_2`, state: 'crossed', text: 'Failed / requires action' },
                    { id: `ci_${Date.now()}_3`, state: 'unchecked', text: 'Pending review' },
                  ],
                })
              }
            >
              <CheckSquare size={14} /> Checklist (✓/✗)
            </button>
          </div>

          <div className="ribbon-group">
            <button
              type="button"
              className="tool-btn"
              onClick={() =>
                onInsertBlock({
                  id: `toc_${Date.now()}`,
                  type: 'toc',
                  title: 'Table of Contents (Automatic Index)',
                  maxLevel: 3,
                  showPageNumbers: true,
                  dotLeader: true,
                })
              }
            >
              <FileText size={14} /> Automatic Index (TOC)
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Insert Manual Page Break (Ctrl+Enter)"
              onClick={() =>
                onInsertBlock({
                  id: `pb_${Date.now()}`,
                  type: 'pagebreak',
                })
              }
            >
              <Scissors size={14} /> Page Break
            </button>
          </div>

          <div className="ribbon-group">
            <button
              type="button"
              className="tool-btn"
              title="Insert Resizable & Draggable Text Box"
              onClick={() => onInsertBlock(createTextBoxBlock())}
            >
              <Square size={14} /> Text Box
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() =>
                onInsertBlock({
                  id: `callout_${Date.now()}`,
                  type: 'callout',
                  variant: 'info',
                  title: 'Key Note',
                  html: 'Highlight important findings or executive notes here.',
                })
              }
            >
              <Sparkles size={14} /> Callout Note
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() =>
                onInsertBlock({
                  id: `img_${Date.now()}`,
                  type: 'image',
                  src: '',
                  alt: 'Figure',
                  caption: 'Figure 1: Description',
                  widthPercent: 75,
                  align: 'center',
                })
              }
            >
              <ImageIcon size={14} /> Image / Figure
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() =>
                onInsertBlock({
                  id: `sig_${Date.now()}`,
                  type: 'signature',
                  title: 'Authorized Sign-Off',
                  items: [
                    { id: `s_${Date.now()}_1`, label: 'Prepared By', name: 'Name', role: 'Title', date: 'Date' },
                    { id: `s_${Date.now()}_2`, label: 'Approved By', name: 'Name', role: 'Title', date: 'Date' },
                  ],
                })
              }
            >
              <PenTool size={14} /> Signature Block
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() => onInsertBlock({ id: `div_${Date.now()}`, type: 'divider' })}
            >
              <Minus size={14} /> Divider
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Insert Official Stamp / Seal (CONFIDENTIAL, VERIFIED, CALIBRATED, etc.)"
              onClick={() => onInsertBlock(createStampBlock('VERIFIED'))}
            >
              <Award size={14} /> Stamp / Seal
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Insert Document Revision Control & Change History Table"
              onClick={() => onInsertBlock(createRevisionBlock())}
            >
              <History size={14} /> Revision Table
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Insert Live Vector SVG Chart (Bar / Line / Pie) linked to a Table"
              onClick={() => {
                const firstTbl = doc.blocks.find((b) => b.type === 'table');
                onInsertBlock({
                  id: nextId('chr'),
                  type: 'chart',
                  title: 'Data Summary Chart',
                  chartKind: 'bar',
                  sourceTableId: firstTbl?.id ?? '',
                  labelCol: 0,
                  valueCols: [1],
                  heightPx: 240,
                  palette: 'corporate',
                  showValues: true,
                  showLegend: true,
                  align: 'center',
                });
              }}
            >
              <BarChart3 size={14} /> Chart
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Insert Offline QR Code or Code 128 Barcode"
              onClick={() =>
                onInsertBlock({
                  id: nextId('qr'),
                  type: 'qr',
                  mode: 'qr',
                  value: doc.title || 'REPORTFORGE-DOC',
                  caption: 'Scan to verify Document ID',
                  sizePx: 112,
                  color: '#0f172a',
                  bgColor: '#ffffff',
                  align: 'center',
                  autoFromDoc: true,
                })
              }
            >
              <QrCode size={14} /> QR / Barcode
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Insert Auto-Numbered List of Tables"
              onClick={() =>
                onInsertBlock({
                  id: nextId('lot'),
                  type: 'list-items',
                  kind: 'tables',
                  title: 'List of Tables',
                  showPageNumbers: true,
                  dotLeader: true,
                })
              }
            >
              List of Tables
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Insert Auto-Numbered List of Figures & Charts"
              onClick={() =>
                onInsertBlock({
                  id: nextId('lof'),
                  type: 'list-items',
                  kind: 'figures',
                  title: 'List of Figures',
                  showPageNumbers: true,
                  dotLeader: true,
                })
              }
            >
              List of Figures
            </button>
            {onOpenBatchGenerator && (
              <button
                type="button"
                className="tool-btn"
                title="Generate Multiple Reports in Batch from Excel / CSV"
                onClick={onOpenBatchGenerator}
              >
                <Layers size={14} /> Batch Reports
              </button>
            )}
            {onOpenTemplateLibrary && (
              <button
                type="button"
                className="tool-btn"
                title="Browse / Search Saved Tables & Classified Report Templates"
                onClick={() => onOpenTemplateLibrary('browse')}
              >
                <BookMarked size={14} /> Template Library
              </button>
            )}
            {onOpenDocImport && (
              <button
                type="button"
                className="tool-btn active"
                title="Upload PDF, Word (.docx), Excel (.xlsx), or Image (Offline OCR) to convert to editable format"
                onClick={onOpenDocImport}
              >
                <ScanText size={14} /> Upload / Offline OCR
              </button>
            )}
          </div>
        </div>
      )}

      {/* TABLE & EXCEL FORMULAS TAB */}
      {activeTab === 'table' && (
        <div className="ribbon-toolbar">
          {!activeTable ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, color: '#64748b' }}>
              <span>Click any table in the report to edit rows/columns/formulas, or:</span>
              <button
                type="button"
                className="tool-btn active"
                onClick={() => onInsertBlock(createTableBlock(5, 4))}
              >
                <Plus size={14} /> Insert Standard 5×4 Table
              </button>
            </div>
          ) : (
            <>
              <div className="ribbon-group">
                <span className="ribbon-label">Rows:</span>
                <button
                  type="button"
                  className="tool-btn"
                  title="Insert Row at First (Top)"
                  onClick={() => onUpdateActiveBlock(insertTableRowAtExactFirst(activeTable))}
                >
                  + First
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  title="Insert Row Above Selected"
                  onClick={() => onUpdateActiveBlock(insertTableRow(activeTable, 'above', activeCell?.row ?? 1))}
                >
                  + Above
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  title="Insert Row Below Selected"
                  onClick={() => onUpdateActiveBlock(insertTableRow(activeTable, 'below', activeCell?.row ?? activeTable.rows.length - 1))}
                >
                  + Below
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  title="Insert Row at Last (Bottom)"
                  onClick={() => onUpdateActiveBlock(insertTableRow(activeTable, 'last', activeCell?.row ?? 0))}
                >
                  + Last
                </button>
                <button
                  type="button"
                  className="tool-btn danger"
                  title="Delete Selected Row"
                  disabled={activeTable.rows.length <= 1}
                  onClick={() =>
                    onUpdateActiveBlock(deleteTableRow(activeTable, activeCell?.row ?? activeTable.rows.length - 1))
                  }
                >
                  <Trash2 size={13} /> Row
                </button>
              </div>

              <div className="ribbon-group">
                <span className="ribbon-label">Cols:</span>
                <button
                  type="button"
                  className="tool-btn"
                  title="Insert Column at First (Start)"
                  onClick={() => onUpdateActiveBlock(insertTableColumn(activeTable, 'first', activeCell?.col ?? 0))}
                >
                  + First
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  title="Insert Column Left of Selected"
                  onClick={() => onUpdateActiveBlock(insertTableColumn(activeTable, 'left', activeCell?.col ?? 0))}
                >
                  + Left
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  title="Insert Column Right of Selected"
                  onClick={() =>
                    onUpdateActiveBlock(
                      insertTableColumn(activeTable, 'right', activeCell?.col ?? (activeTable.rows[0]?.length ?? 1) - 1)
                    )
                  }
                >
                  + Right
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  title="Insert Column at Last (End)"
                  onClick={() => onUpdateActiveBlock(insertTableColumn(activeTable, 'last', activeCell?.col ?? 0))}
                >
                  + Last
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  title="Insert Checkbox Column (✓ / ✗)"
                  onClick={() =>
                    onUpdateActiveBlock(
                      insertTableColumn(
                        activeTable,
                        'right',
                        activeCell?.col ?? (activeTable.rows[0]?.length ?? 1) - 1,
                        'checkbox'
                      )
                    )
                  }
                >
                  <Columns size={13} /> + ✓/✗ Col
                </button>
                <button
                  type="button"
                  className="tool-btn danger"
                  title="Delete Selected Column"
                  disabled={(activeTable.rows[0]?.length ?? 0) <= 1}
                  onClick={() =>
                    onUpdateActiveBlock(
                      deleteTableColumn(activeTable, activeCell?.col ?? (activeTable.rows[0]?.length ?? 1) - 1)
                    )
                  }
                >
                  <Trash2 size={13} /> Col
                </button>
              </div>

              <div className="ribbon-group">
                <span className="ribbon-label">Shift/Swap:</span>
                <button
                  type="button"
                  className="tool-btn"
                  title="Shift/Swap Selected Cell Left (Alt+Left)"
                  disabled={!activeCell || activeCell.col <= 0}
                  onClick={() => {
                    if (!activeCell) return;
                    const res = shiftTableCell(activeTable, activeCell.row, activeCell.col, 'left');
                    onUpdateActiveBlock(res.table);
                    onSelectCell?.({ blockId: activeTable.id, row: res.nextRow, col: res.nextCol });
                  }}
                >
                  ←
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  title="Shift/Swap Selected Cell Right (Alt+Right)"
                  disabled={!activeCell || activeCell.col >= (activeTable.rows[0]?.length ?? 1) - 1}
                  onClick={() => {
                    if (!activeCell) return;
                    const res = shiftTableCell(activeTable, activeCell.row, activeCell.col, 'right');
                    onUpdateActiveBlock(res.table);
                    onSelectCell?.({ blockId: activeTable.id, row: res.nextRow, col: res.nextCol });
                  }}
                >
                  →
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  title="Shift/Swap Selected Cell Up (Alt+Up)"
                  disabled={!activeCell || activeCell.row <= 0}
                  onClick={() => {
                    if (!activeCell) return;
                    const res = shiftTableCell(activeTable, activeCell.row, activeCell.col, 'up');
                    onUpdateActiveBlock(res.table);
                    onSelectCell?.({ blockId: activeTable.id, row: res.nextRow, col: res.nextCol });
                  }}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  title="Shift/Swap Selected Cell Down (Alt+Down)"
                  disabled={!activeCell || activeCell.row >= activeTable.rows.length - 1}
                  onClick={() => {
                    if (!activeCell) return;
                    const res = shiftTableCell(activeTable, activeCell.row, activeCell.col, 'down');
                    onUpdateActiveBlock(res.table);
                    onSelectCell?.({ blockId: activeTable.id, row: res.nextRow, col: res.nextCol });
                  }}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className={`tool-btn ${swapPendingCell ? 'active' : ''}`}
                  title="Swap selected cell with any other cell (click this, then click target cell)"
                  disabled={!activeCell}
                  onClick={() => {
                    if (!activeCell) return;
                    if (swapPendingCell) onSetSwapPendingCell?.(null);
                    else onSetSwapPendingCell?.(activeCell);
                  }}
                >
                  {swapPendingCell ? 'Cancel Swap' : '⇄ Swap Cell'}
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  title="Move Selected Row Up"
                  disabled={!activeCell || activeCell.row <= 0}
                  onClick={() => {
                    if (!activeCell) return;
                    const res = moveTableRow(activeTable, activeCell.row, 'up');
                    onUpdateActiveBlock(res.table);
                    onSelectCell?.({ blockId: activeTable.id, row: res.nextRow, col: activeCell.col });
                  }}
                >
                  ↑ Row
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  title="Move Selected Row Down"
                  disabled={!activeCell || activeCell.row >= activeTable.rows.length - 1}
                  onClick={() => {
                    if (!activeCell) return;
                    const res = moveTableRow(activeTable, activeCell.row, 'down');
                    onUpdateActiveBlock(res.table);
                    onSelectCell?.({ blockId: activeTable.id, row: res.nextRow, col: activeCell.col });
                  }}
                >
                  ↓ Row
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  title="Move Selected Column Left"
                  disabled={!activeCell || activeCell.col <= 0}
                  onClick={() => {
                    if (!activeCell) return;
                    const res = moveTableColumn(activeTable, activeCell.col, 'left');
                    onUpdateActiveBlock(res.table);
                    onSelectCell?.({ blockId: activeTable.id, row: activeCell.row, col: res.nextCol });
                  }}
                >
                  ← Col
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  title="Move Selected Column Right"
                  disabled={!activeCell || activeCell.col >= (activeTable.rows[0]?.length ?? 1) - 1}
                  onClick={() => {
                    if (!activeCell) return;
                    const res = moveTableColumn(activeTable, activeCell.col, 'right');
                    onUpdateActiveBlock(res.table);
                    onSelectCell?.({ blockId: activeTable.id, row: activeCell.row, col: res.nextCol });
                  }}
                >
                  → Col
                </button>
              </div>

              <div className="ribbon-group">
                <span className="ribbon-label">fx:</span>
                {['=SUM(', '=AVERAGE(', '=COUNT(', '=IF(', '=CHECKED(', '=PASSRATE('].map((fn) => (
                  <button
                    key={fn}
                    type="button"
                    className="tool-btn"
                    title={`Insert ${fn}...) into selected cell`}
                    onClick={() => onInsertFormulaSnippet(fn)}
                    style={{ fontFamily: 'Consolas, monospace', fontSize: 11 }}
                  >
                    {fn.slice(1, -1)}
                  </button>
                ))}
              </div>

              <div className="ribbon-group">
                <span className="ribbon-label">Cell Style &amp; Merge:</span>
                {selectedCell && (
                  <>
                    <button
                      type="button"
                      className={`tool-btn ${selectedCell.bold ? 'active' : ''}`}
                      title="Bold Cell(s)"
                      onClick={() => patchSelectedCells({ bold: !selectedCell.bold })}
                    >
                      <Bold size={13} />
                    </button>
                    <button
                      type="button"
                      className={`tool-btn ${selectedCell.italic ? 'active' : ''}`}
                      title="Italic Cell(s)"
                      onClick={() => patchSelectedCells({ italic: !selectedCell.italic })}
                    >
                      <Italic size={13} />
                    </button>
                    <button
                      type="button"
                      className={`tool-btn ${selectedCell.underline ? 'active' : ''}`}
                      title="Underline Cell(s)"
                      onClick={() => patchSelectedCells({ underline: !selectedCell.underline })}
                    >
                      <Underline size={13} />
                    </button>
                    <label title="Cell Text Color" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 10.5, cursor: 'pointer' }}>
                      <span>A</span>
                      <input
                        type="color"
                        value={selectedCell.color || '#0f172a'}
                        onChange={(e) => patchSelectedCells({ color: e.target.value })}
                        style={{ width: 20, height: 22, padding: 0, border: '1px solid #cbd5e1', borderRadius: 3 }}
                      />
                    </label>
                    <label title="Cell Background Fill" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 10.5, cursor: 'pointer' }}>
                      <span>Fill</span>
                      <input
                        type="color"
                        value={selectedCell.bgColor || '#ffffff'}
                        onChange={(e) => patchSelectedCells({ bgColor: e.target.value })}
                        style={{ width: 20, height: 22, padding: 0, border: '1px solid #cbd5e1', borderRadius: 3 }}
                      />
                    </label>
                    <button
                      type="button"
                      className={`tool-btn ${selectedCell.wrapText !== false ? 'active' : ''}`}
                      title="Toggle Text Wrap ON / OFF (No-wrap clips on single line)"
                      onClick={() => patchSelectedCells({ wrapText: !(selectedCell.wrapText !== false) })}
                    >
                      <WrapText size={13} /> {selectedCell.wrapText === false ? 'No Wrap' : 'Wrap'}
                    </button>
                    <button
                      type="button"
                      className="tool-btn"
                      title="Merge Drag-Selected Rectangular Range"
                      disabled={
                        !selectedRange ||
                        selectedRange.blockId !== activeTable.id ||
                        (selectedRange.startRow === selectedRange.endRow && selectedRange.startCol === selectedRange.endCol)
                      }
                      onClick={() => {
                        if (!selectedRange || selectedRange.blockId !== activeTable.id) return;
                        onUpdateActiveBlock(mergeTableCells(activeTable, selectedRange));
                      }}
                    >
                      <Merge size={13} /> Merge
                    </button>
                    <button
                      type="button"
                      className="tool-btn"
                      title="Split / Unmerge Cell"
                      disabled={!activeCell}
                      onClick={() => {
                        if (!activeCell) return;
                        onUpdateActiveBlock(splitTableCell(activeTable, activeCell.row, activeCell.col));
                      }}
                    >
                      <Split size={13} /> Split
                    </button>
                    <button
                      type="button"
                      className={`tool-btn ${selectedCell.lockedFixed ? 'active' : ''}`}
                      title="Mark cell as Fixed Template Value (retained in Next-Version Reports)"
                      onClick={() => patchSelectedCells({ lockedFixed: !selectedCell.lockedFixed })}
                    >
                      <Lock size={12} /> {selectedCell.lockedFixed ? 'Fixed' : 'Var'}
                    </button>
                    <button
                      type="button"
                      className="tool-btn"
                      title="Excel Fill Down top row value/formula through selected cells below (Ctrl+D)"
                      disabled={
                        !selectedRange ||
                        selectedRange.blockId !== activeTable.id ||
                        Math.abs(selectedRange.endRow - selectedRange.startRow) < 1
                      }
                      onClick={() => {
                        if (!selectedRange) return;
                        onUpdateActiveBlock(fillDownTableColumn(activeTable, selectedRange));
                      }}
                    >
                      Fill ↓
                    </button>
                    <div style={{ position: 'relative' }}>
                      <button
                        type="button"
                        className={`tool-btn ${selectedCell.validation ? 'active' : ''}`}
                        title="Set Min/Max Tolerance or Pass/Fail Conditional Highlighting"
                        onClick={() => {
                          setTolMin(
                            selectedCell.validation?.min !== undefined
                              ? String(selectedCell.validation.min)
                              : ''
                          );
                          setTolMax(
                            selectedCell.validation?.max !== undefined
                              ? String(selectedCell.validation.max)
                              : ''
                          );
                          setShowTolerancePop((s) => !s);
                          setShowDropdownPop(false);
                        }}
                      >
                        <ShieldAlert size={12} /> Spec Rule
                      </button>
                      {showTolerancePop && (
                        <div className="popover-menu" style={{ width: 220, display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div style={{ fontSize: 11, fontWeight: 700 }}>Min / Max Spec Tolerance</div>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input
                              type="number"
                              placeholder="Min"
                              className="tool-input"
                              style={{ width: '50%' }}
                              value={tolMin}
                              onChange={(e) => setTolMin(e.target.value)}
                            />
                            <input
                              type="number"
                              placeholder="Max"
                              className="tool-input"
                              style={{ width: '50%' }}
                              value={tolMax}
                              onChange={(e) => setTolMax(e.target.value)}
                            />
                          </div>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button
                              type="button"
                              className="tool-btn active"
                              style={{ flex: 1, fontSize: 11 }}
                              onClick={() => {
                                patchSelectedCells({
                                  validation: {
                                    mode: 'range',
                                    min: tolMin.trim() === '' ? undefined : Number(tolMin),
                                    max: tolMax.trim() === '' ? undefined : Number(tolMax),
                                  },
                                });
                                setShowTolerancePop(false);
                              }}
                            >
                              Apply Range
                            </button>
                            <button
                              type="button"
                              className="tool-btn"
                              style={{ fontSize: 11 }}
                              onClick={() => {
                                patchSelectedCells({
                                  validation: { mode: 'passfail', passText: 'PASS,OK,YES,✓', failText: 'FAIL,NO,✗' },
                                });
                                setShowTolerancePop(false);
                              }}
                            >
                              Pass/Fail
                            </button>
                          </div>
                          <button
                            type="button"
                            className="tool-btn danger"
                            style={{ fontSize: 11 }}
                            onClick={() => {
                              patchSelectedCells({ validation: undefined });
                              setShowTolerancePop(false);
                            }}
                          >
                            Clear Rule
                          </button>
                        </div>
                      )}
                    </div>
                    <div style={{ position: 'relative' }}>
                      <button
                        type="button"
                        className={`tool-btn ${selectedCell.options?.length ? 'active' : ''}`}
                        title="Add In-Cell Dropdown List Options"
                        onClick={() => {
                          if (selectedCell.options?.length) {
                            setDropdownOptionsDraft(selectedCell.options.join(', '));
                          }
                          setShowDropdownPop((s) => !s);
                          setShowTolerancePop(false);
                        }}
                      >
                        List ▾
                      </button>
                      {showDropdownPop && (
                        <div className="popover-menu" style={{ width: 230, display: 'flex', flexDirection: 'column', gap: 6 }}>
                          <div style={{ fontSize: 11, fontWeight: 700 }}>In-Cell Dropdown Choices (comma separated)</div>
                          <input
                            type="text"
                            className="tool-input"
                            style={{ width: '100%' }}
                            value={dropdownOptionsDraft}
                            onChange={(e) => setDropdownOptionsDraft(e.target.value)}
                          />
                          <div style={{ display: 'flex', gap: 4 }}>
                            <button
                              type="button"
                              className="tool-btn active"
                              style={{ flex: 1, fontSize: 11 }}
                              onClick={() => {
                                const opts = dropdownOptionsDraft
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean);
                                patchSelectedCells({ options: opts.length > 0 ? opts : undefined });
                                setShowDropdownPop(false);
                              }}
                            >
                              Apply List
                            </button>
                            <button
                              type="button"
                              className="tool-btn danger"
                              style={{ fontSize: 11 }}
                              onClick={() => {
                                patchSelectedCells({ options: undefined });
                                setShowDropdownPop(false);
                              }}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
                {onToggleHighlightFixedVar && (
                  <button
                    type="button"
                    className={`tool-btn ${highlightFixedVar ? 'active' : ''}`}
                    title="Highlight Fixed (Amber) vs Formula (Teal) vs Variable (Blue) Cells"
                    onClick={onToggleHighlightFixedVar}
                  >
                    Highlight Map
                  </button>
                )}
                {onSaveTableTemplate && (
                  <button
                    type="button"
                    className="tool-btn active"
                    title="Save this Table into Classified Shared Template Library"
                    onClick={() => onSaveTableTemplate(activeTable)}
                  >
                    <Save size={13} /> Save Table Template
                  </button>
                )}
                {onOpenCombineTables && (
                  <button
                    type="button"
                    className="tool-btn"
                    title="Combine 2 different tables under a single heading or separate headings"
                    onClick={() => onOpenCombineTables(activeTable.id)}
                  >
                    <Layers size={13} /> Combine Tables
                  </button>
                )}
              </div>

              {/* Per-Table Heading Row Selection & Heading / Body / Row Color Customization */}
              <div className="ribbon-group">
                {activeCell && activeCell.blockId === activeTable.id && (
                  <>
                    <button
                      type="button"
                      className={`tool-btn ${isTableHeaderRow(activeTable, activeCell.row) ? 'active' : ''}`}
                      title={`Toggle Row ${activeCell.row + 1} as a Heading row (choose ANY row as heading!)`}
                      onClick={() => onUpdateActiveBlock(toggleTableHeaderRow(activeTable, activeCell.row))}
                    >
                      {isTableHeaderRow(activeTable, activeCell.row)
                        ? `★ Hdr R${activeCell.row + 1}`
                        : `Make R${activeCell.row + 1} Hdr`}
                    </button>
                    {activeCell.row > 0 && (
                      <button
                        type="button"
                        className="tool-btn"
                        title={`Move Row ${activeCell.row + 1} to Row 1 (top) and make it the Heading row`}
                        onClick={() => {
                          onUpdateActiveBlock(promoteRowToFirstHeading(activeTable, activeCell.row));
                          onSelectCell?.({ blockId: activeTable.id, row: 0, col: activeCell.col });
                        }}
                      >
                        ↑ R{activeCell.row + 1}→Hdr1
                      </button>
                    )}
                  </>
                )}
                <label
                  title="This Table Heading Row Fill Color"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5, fontWeight: 600 }}
                >
                  <span>Hdr Fill</span>
                  <input
                    type="color"
                    aria-label="Table Heading Fill Color"
                    value={activeTable.headerBgColor || doc.defaults.tableHeaderBg}
                    onChange={(e) => onUpdateActiveBlock({ ...activeTable, headerBgColor: e.target.value })}
                    style={{ width: 22, height: 22, padding: 0, border: '1px solid #cbd5e1', borderRadius: 3, cursor: 'pointer' }}
                  />
                </label>
                <label
                  title="This Table Heading Row Text Color"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5, fontWeight: 600 }}
                >
                  <span>Hdr Txt</span>
                  <input
                    type="color"
                    aria-label="Table Heading Text Color"
                    value={activeTable.headerTextColor || doc.defaults.tableHeaderColor}
                    onChange={(e) => onUpdateActiveBlock({ ...activeTable, headerTextColor: e.target.value })}
                    style={{ width: 22, height: 22, padding: 0, border: '1px solid #cbd5e1', borderRadius: 3, cursor: 'pointer' }}
                  />
                </label>
                <label
                  title="Other (Body) Rows Fill Color"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5, fontWeight: 600 }}
                >
                  <span>Rows Fill</span>
                  <input
                    type="color"
                    aria-label="Table Body Rows Fill Color"
                    value={activeTable.bodyBgColor || '#ffffff'}
                    onChange={(e) => onUpdateActiveBlock({ ...activeTable, bodyBgColor: e.target.value })}
                    style={{ width: 22, height: 22, padding: 0, border: '1px solid #cbd5e1', borderRadius: 3, cursor: 'pointer' }}
                  />
                </label>
                <label
                  title="Alternating (Striped) Rows Fill Color"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5, fontWeight: 600 }}
                >
                  <span>Alt Fill</span>
                  <input
                    type="color"
                    aria-label="Table Alternating Rows Fill Color"
                    value={activeTable.bodyAltBgColor || '#f8fafc'}
                    onChange={(e) => onUpdateActiveBlock({ ...activeTable, bodyAltBgColor: e.target.value })}
                    style={{ width: 22, height: 22, padding: 0, border: '1px solid #cbd5e1', borderRadius: 3, cursor: 'pointer' }}
                  />
                </label>
                {activeCell && activeCell.blockId === activeTable.id && (
                  <label
                    title={`Color ONLY Row ${activeCell.row + 1} Background`}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5, fontWeight: 600 }}
                  >
                    <span>R{activeCell.row + 1}</span>
                    <input
                      type="color"
                      aria-label={`Row ${activeCell.row + 1} Fill Color`}
                      value={activeTable.rowBgColors?.[activeCell.row] || '#fef3c7'}
                      onChange={(e) =>
                        onUpdateActiveBlock({
                          ...activeTable,
                          rowBgColors: {
                            ...(activeTable.rowBgColors ?? {}),
                            [activeCell.row]: e.target.value,
                          },
                        })
                      }
                      style={{ width: 22, height: 22, padding: 0, border: '1px solid #cbd5e1', borderRadius: 3, cursor: 'pointer' }}
                    />
                  </label>
                )}
                {(activeTable.headerBgColor ||
                  activeTable.headerTextColor ||
                  activeTable.bodyBgColor ||
                  activeTable.bodyAltBgColor ||
                  activeTable.rowBgColors ||
                  activeTable.rowTextColors) && (
                  <button
                    type="button"
                    className="tool-btn"
                    title="Reset this table's custom heading & row colors to default"
                    style={{ fontSize: 10.5 }}
                    onClick={() =>
                      onUpdateActiveBlock({
                        ...activeTable,
                        headerBgColor: undefined,
                        headerTextColor: undefined,
                        bodyBgColor: undefined,
                        bodyAltBgColor: undefined,
                        bodyTextColor: undefined,
                        rowBgColors: undefined,
                        rowTextColors: undefined,
                      })
                    }
                  >
                    <RotateCcw size={11} /> Reset
                  </button>
                )}
              </div>

              <div className="ribbon-group">
                <label
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: doc.defaults.uniformTableFormatLocked ? 'not-allowed' : 'pointer', fontWeight: 600 }}
                  title="Optional: Force all tables (except marked Exceptions) to share constant format & width"
                >
                  <input
                    type="checkbox"
                    disabled={Boolean(doc.defaults.uniformTableFormatLocked)}
                    checked={Boolean(doc.defaults.enforceUniformTables)}
                    onChange={(e) =>
                      onChangeDoc((prev) => ({
                        ...prev,
                        defaults: { ...prev.defaults, enforceUniformTables: e.target.checked },
                      }))
                    }
                  />
                  Constant All Tables
                </label>
                <label
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: 'pointer', color: doc.defaults.uniformTableFormatLocked ? '#b45309' : undefined }}
                  title="Lock Constant Table Format rule so it cannot be changed accidentally"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(doc.defaults.uniformTableFormatLocked)}
                    onChange={(e) =>
                      onChangeDoc((prev) => ({
                        ...prev,
                        defaults: { ...prev.defaults, uniformTableFormatLocked: e.target.checked },
                      }))
                    }
                  />
                  <Lock size={11} /> Lock Rule
                </label>
                {doc.defaults.enforceUniformTables && (
                  <label
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: doc.defaults.uniformTableFormatLocked ? 'not-allowed' : 'pointer', color: activeTable.exemptFromUniformFormat ? '#b45309' : '#334155' }}
                    title="Exception: Allow this specific table to use custom format & size even when Constant All Tables is enabled"
                  >
                    <input
                      type="checkbox"
                      disabled={Boolean(doc.defaults.uniformTableFormatLocked)}
                      checked={Boolean(activeTable.exemptFromUniformFormat)}
                      onChange={(e) => onUpdateActiveBlock({ ...activeTable, exemptFromUniformFormat: e.target.checked })}
                    />
                    Table Exception
                  </label>
                )}
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={activeTable.hasHeaderRow}
                    onChange={(e) => onUpdateActiveBlock({ ...activeTable, hasHeaderRow: e.target.checked })}
                  />
                  Header Row
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={activeTable.striped}
                    onChange={(e) => onUpdateActiveBlock({ ...activeTable, striped: e.target.checked })}
                  />
                  Striped
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={activeTable.keepOnSinglePage !== false}
                    onChange={(e) => onUpdateActiveBlock({ ...activeTable, keepOnSinglePage: e.target.checked })}
                  />
                  Keep 1 Page
                </label>
                <span className="ribbon-label" style={{ marginLeft: 4 }}>Hdr Size:</span>
                <select
                  className="tool-select"
                  title="Table Heading Font Size (updates header row & standard size)"
                  value={activeTable.rows[0]?.[0]?.fontSize ?? doc.defaults.tableHeaderFontSize}
                  onChange={(e) => {
                    const sz = Number(e.target.value);
                    const nextRows = activeTable.rows.map((r, ri) =>
                      ri === 0 ? r.map((c) => ({ ...c, fontSize: sz })) : r
                    );
                    onUpdateActiveBlock({ ...activeTable, rows: nextRows });
                    onChangeDoc((prev) => ({
                      ...prev,
                      defaults: { ...prev.defaults, tableHeaderFontSize: sz },
                    }));
                  }}
                  style={{ width: 68 }}
                >
                  {[8, 9, 9.5, 10, 10.5, 11, 12, 13, 14, 16, 18].map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}pt
                    </option>
                  ))}
                </select>
                <select
                  className="tool-select"
                  title="Quick Office Table Theme Preset"
                  defaultValue=""
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    const themes: Record<string, { bg: string; fg: string; striped: boolean }> = {
                      navy: { bg: '#1e3a5f', fg: '#ffffff', striped: true },
                      royal: { bg: '#1e40af', fg: '#ffffff', striped: true },
                      slate: { bg: '#334155', fg: '#ffffff', striped: true },
                      teal: { bg: '#0f766e', fg: '#ffffff', striped: true },
                      light: { bg: '#e2e8f0', fg: '#0f172a', striped: false },
                    };
                    const t = themes[val];
                    if (!t) return;
                    const nextRows = activeTable.rows.map((r, ri) =>
                      ri === 0 ? r.map((c) => ({ ...c, bgColor: t.bg, color: t.fg, bold: true })) : r
                    );
                    onUpdateActiveBlock({ ...activeTable, hasHeaderRow: true, striped: t.striped, rows: nextRows });
                    onChangeDoc((prev) => ({
                      ...prev,
                      defaults: { ...prev.defaults, tableHeaderBg: t.bg, tableHeaderColor: t.fg },
                    }));
                    e.target.value = '';
                  }}
                  style={{ width: 96 }}
                >
                  <option value="">Table Theme...</option>
                  <option value="navy">Classic Navy</option>
                  <option value="royal">Office Blue</option>
                  <option value="slate">Executive Slate</option>
                  <option value="teal">Emerald QA</option>
                  <option value="light">Minimal Light</option>
                </select>
                {selectedCell && (
                  <select
                    className="tool-select"
                    title="Number Format for Selected Cell(s)"
                    value={selectedCell.numberFormat ?? 'auto'}
                    onChange={(e) => {
                      if (!activeCell) return;
                      const fmt = e.target.value as NumberFormatKind;
                      patchSelectedCells({ numberFormat: fmt });
                    }}
                  >
                    <option value="auto">Format: Auto</option>
                    <option value="integer">Integer (1,234)</option>
                    <option value="number">Decimal (1,234.00)</option>
                    <option value="currency-usd">Currency ($)</option>
                    <option value="currency-inr">Currency (₹)</option>
                    <option value="currency-eur">Currency (€)</option>
                    <option value="percent">Percent (%)</option>
                  </select>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* PAGE SETUP & NUMBERING TAB */}
      {activeTab === 'page' && (
        <div className="ribbon-toolbar">
          <div className="ribbon-group">
            <span className="ribbon-label">Page Size:</span>
            <select
              className="tool-select"
              value={doc.pageSetup.size}
              onChange={(e) => {
                const nextSize = e.target.value as PageSizeKey;
                const fallbackDims = PAGE_SIZES_MM[nextSize] ?? PAGE_SIZES_MM.A4;
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    size: nextSize,
                    customSizeMm:
                      nextSize === 'Custom'
                        ? prev.pageSetup.customSizeMm ?? { width: fallbackDims.width, height: fallbackDims.height }
                        : prev.pageSetup.customSizeMm,
                  },
                }));
              }}
            >
              {Object.entries(PAGE_SIZES_MM).map(([key, info]) => (
                <option key={key} value={key}>
                  {info.label}
                </option>
              ))}
            </select>

            {doc.pageSetup.size === 'Custom' && (
              <>
                <input
                  type="number"
                  min={80}
                  max={1000}
                  title="Custom Page Width (mm)"
                  className="tool-input"
                  style={{ width: 56 }}
                  value={doc.pageSetup.customSizeMm?.width ?? 210}
                  onChange={(e) =>
                    onChangeDoc((prev) => ({
                      ...prev,
                      pageSetup: {
                        ...prev.pageSetup,
                        customSizeMm: {
                          width: Math.max(80, Number(e.target.value) || 210),
                          height: prev.pageSetup.customSizeMm?.height ?? 297,
                        },
                      },
                    }))
                  }
                />
                <span style={{ fontSize: 11 }}>×</span>
                <input
                  type="number"
                  min={80}
                  max={1000}
                  title="Custom Page Height (mm)"
                  className="tool-input"
                  style={{ width: 56 }}
                  value={doc.pageSetup.customSizeMm?.height ?? 297}
                  onChange={(e) =>
                    onChangeDoc((prev) => ({
                      ...prev,
                      pageSetup: {
                        ...prev.pageSetup,
                        customSizeMm: {
                          width: prev.pageSetup.customSizeMm?.width ?? 210,
                          height: Math.max(80, Number(e.target.value) || 297),
                        },
                      },
                    }))
                  }
                />
                <span style={{ fontSize: 11, color: '#64748b' }}>mm</span>
              </>
            )}

            <select
              className="tool-select"
              title="All Pages Base Orientation (Together)"
              value={doc.pageSetup.orientation}
              onChange={(e) => {
                const ori = e.target.value as PageOrientation;
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    orientation: ori,
                    pageOrientationOverrides: undefined,
                  },
                }));
              }}
            >
              <option value="portrait">All: Portrait</option>
              <option value="landscape">All: Landscape</option>
            </select>

            <button
              type="button"
              className="tool-btn"
              title={`Flip Current Page (P${activePhysicalPage}) Orientation Independently`}
              onClick={() =>
                onChangeDoc((prev) => {
                  const curOverrides = { ...(prev.pageSetup.pageOrientationOverrides ?? {}) };
                  const cur = curOverrides[activePhysicalPage] ?? prev.pageSetup.orientation;
                  curOverrides[activePhysicalPage] = cur === 'portrait' ? 'landscape' : 'portrait';
                  return {
                    ...prev,
                    pageSetup: { ...prev.pageSetup, pageOrientationOverrides: curOverrides },
                  };
                })
              }
            >
              Flip P{activePhysicalPage}
            </button>

            <span className="ribbon-label" title="Apply orientation from page X to page Y">Pg Range:</span>
            <input
              type="number"
              min={1}
              max={Math.max(1, totalPagesCount)}
              className="tool-input"
              style={{ width: 44 }}
              title="Start Page X"
              value={orientFromPg}
              onChange={(e) => setOrientFromPg(Math.max(1, Number(e.target.value) || 1))}
            />
            <span style={{ fontSize: 11 }}>-</span>
            <input
              type="number"
              min={1}
              max={Math.max(1, totalPagesCount)}
              className="tool-input"
              style={{ width: 44 }}
              title="End Page Y"
              value={orientToPg}
              onChange={(e) => setOrientToPg(Math.max(1, Number(e.target.value) || 1))}
            />
            <button
              type="button"
              className="tool-btn"
              title="Set pages X to Y as Landscape"
              onClick={() =>
                onChangeDoc((prev) => {
                  const from = Math.max(1, Math.min(orientFromPg, orientToPg));
                  const to = Math.max(from, Math.max(orientFromPg, orientToPg));
                  const curOverrides = { ...(prev.pageSetup.pageOrientationOverrides ?? {}) };
                  for (let p = from; p <= to; p++) curOverrides[p] = 'landscape';
                  return {
                    ...prev,
                    pageSetup: { ...prev.pageSetup, pageOrientationOverrides: curOverrides },
                  };
                })
              }
            >
              Land X–Y
            </button>
            <button
              type="button"
              className="tool-btn"
              title="Set pages X to Y as Portrait"
              onClick={() =>
                onChangeDoc((prev) => {
                  const from = Math.max(1, Math.min(orientFromPg, orientToPg));
                  const to = Math.max(from, Math.max(orientFromPg, orientToPg));
                  const curOverrides = { ...(prev.pageSetup.pageOrientationOverrides ?? {}) };
                  for (let p = from; p <= to; p++) curOverrides[p] = 'portrait';
                  return {
                    ...prev,
                    pageSetup: { ...prev.pageSetup, pageOrientationOverrides: curOverrides },
                  };
                })
              }
            >
              Port X–Y
            </button>

            <span className="ribbon-label">Margins:</span>
            <select
              className="tool-select"
              title="Page Margin Presets"
              value={doc.pageSetup.marginPreset}
              onChange={(e) => {
                const preset = e.target.value as MarginPreset;
                if (preset === 'custom') {
                  onChangeDoc((prev) => ({
                    ...prev,
                    pageSetup: { ...prev.pageSetup, marginPreset: 'custom' },
                  }));
                  return;
                }
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    marginPreset: preset,
                    margins: { ...MARGIN_PRESETS_MM[preset] },
                  },
                }));
              }}
            >
              <option value="normal">Normal (25.4 mm / 1 in)</option>
              <option value="narrow">Narrow (12.7 mm / 0.5 in)</option>
              <option value="moderate">Moderate (25.4 / 19.1 mm)</option>
              <option value="wide">Wide (25.4 / 38.1 mm)</option>
              <option value="custom">Custom (mm)</option>
            </select>

            <span className="ribbon-label" title="Top Margin (mm)">T:</span>
            <input
              type="number"
              min={5}
              max={80}
              step={0.5}
              title="Top Margin (mm)"
              className="tool-input"
              style={{ width: 50 }}
              value={doc.pageSetup.margins.top}
              onChange={(e) =>
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    marginPreset: 'custom',
                    margins: { ...prev.pageSetup.margins, top: Math.max(5, Number(e.target.value) || 5) },
                  },
                }))
              }
            />
            <span className="ribbon-label" title="Bottom Margin (mm)">B:</span>
            <input
              type="number"
              min={5}
              max={80}
              step={0.5}
              title="Bottom Margin (mm)"
              className="tool-input"
              style={{ width: 50 }}
              value={doc.pageSetup.margins.bottom}
              onChange={(e) =>
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    marginPreset: 'custom',
                    margins: { ...prev.pageSetup.margins, bottom: Math.max(5, Number(e.target.value) || 5) },
                  },
                }))
              }
            />
            <span className="ribbon-label" title="Left Margin (mm)">L:</span>
            <input
              type="number"
              min={5}
              max={80}
              step={0.5}
              title="Left Margin (mm)"
              className="tool-input"
              style={{ width: 50 }}
              value={doc.pageSetup.margins.left}
              onChange={(e) =>
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    marginPreset: 'custom',
                    margins: { ...prev.pageSetup.margins, left: Math.max(5, Number(e.target.value) || 5) },
                  },
                }))
              }
            />
            <span className="ribbon-label" title="Right Margin (mm)">R:</span>
            <input
              type="number"
              min={5}
              max={80}
              step={0.5}
              title="Right Margin (mm)"
              className="tool-input"
              style={{ width: 50 }}
              value={doc.pageSetup.margins.right}
              onChange={(e) =>
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    marginPreset: 'custom',
                    margins: { ...prev.pageSetup.margins, right: Math.max(5, Number(e.target.value) || 5) },
                  },
                }))
              }
            />
          </div>

          <div className="ribbon-group">
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={doc.pageSetup.pageNumbers.enabled}
                onChange={(e) =>
                  onChangeDoc((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      pageNumbers: { ...prev.pageSetup.pageNumbers, enabled: e.target.checked },
                    },
                  }))
                }
              />
              Page Numbers
            </label>
            <label
              className="hf-check-label"
              title="Automatically hide page numbers on Index (Table of Contents) pages"
            >
              <input
                type="checkbox"
                checked={doc.pageSetup.pageNumbers.excludeIndexPages !== false}
                onChange={(e) =>
                  onChangeDoc((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      pageNumbers: { ...prev.pageSetup.pageNumbers, excludeIndexPages: e.target.checked },
                    },
                  }))
                }
              />
              Hide Pg # on Index
            </label>

            <span className="ribbon-label">From Pg:</span>
            <input
              type="number"
              min={1}
              className="tool-input"
              title="Physical page number where numbering starts appearing"
              value={doc.pageSetup.pageNumbers.startFromPage}
              onChange={(e) =>
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    pageNumbers: {
                      ...prev.pageSetup.pageNumbers,
                      startFromPage: Math.max(1, Number(e.target.value) || 1),
                    },
                  },
                }))
              }
              style={{ width: 52 }}
            />

            <span className="ribbon-label">End Pg:</span>
            <input
              type="number"
              min={1}
              placeholder="End"
              className="tool-input"
              title="Physical page number where numbering stops (leave blank for last page)"
              value={doc.pageSetup.pageNumbers.endAtPage ?? ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    pageNumbers: {
                      ...prev.pageSetup.pageNumbers,
                      endAtPage: raw === '' ? null : Math.max(1, Number(raw) || 1),
                    },
                  },
                }));
              }}
              style={{ width: 56 }}
            />

            <span className="ribbon-label">Start #:</span>
            <input
              type="number"
              min={1}
              className="tool-input"
              title="Number printed on the first numbered page"
              value={doc.pageSetup.pageNumbers.startNumber}
              onChange={(e) =>
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    pageNumbers: {
                      ...prev.pageSetup.pageNumbers,
                      startNumber: Math.max(1, Number(e.target.value) || 1),
                    },
                  },
                }))
              }
              style={{ width: 50 }}
            />

            <span className="ribbon-label">Format:</span>
            <select
              className="tool-select"
              value={doc.pageSetup.pageNumbers.format}
              onChange={(e) =>
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    pageNumbers: { ...prev.pageSetup.pageNumbers, format: e.target.value as PageNumberFormat },
                  },
                }))
              }
            >
              <option value="numeric">1, 2, 3</option>
              <option value="page-x">Page 1, Page 2</option>
              <option value="page-of">Page 1 of N</option>
              <option value="roman-lower">i, ii, iii</option>
              <option value="roman-upper">I, II, III</option>
              <option value="alpha-upper">A, B, C</option>
            </select>

            <span className="ribbon-label">Pos:</span>
            <select
              className="tool-select"
              value={doc.pageSetup.pageNumbers.position}
              onChange={(e) =>
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    pageNumbers: { ...prev.pageSetup.pageNumbers, position: e.target.value as PageNumberPosition },
                  },
                }))
              }
            >
              <option value="footer-right">Footer Right</option>
              <option value="footer-center">Footer Center</option>
              <option value="footer-left">Footer Left</option>
              <option value="header-right">Header Right</option>
              <option value="header-center">Header Center</option>
              <option value="header-left">Header Left</option>
            </select>
          </div>

          <div className="ribbon-group">
            <span className="ribbon-label">Header Pg:</span>
            <input
              type="number"
              min={1}
              className="tool-input"
              title="First page showing Header"
              value={doc.pageSetup.headerFooter.headerStartPage ?? 1}
              onChange={(e) =>
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    headerFooter: {
                      ...prev.pageSetup.headerFooter,
                      headerStartPage: Math.max(1, Number(e.target.value) || 1),
                    },
                  },
                }))
              }
              style={{ width: 46 }}
            />
            <span className="ribbon-label">–</span>
            <input
              type="number"
              min={1}
              placeholder="End"
              className="tool-input"
              title="Last page showing Header (blank = end of document)"
              value={doc.pageSetup.headerFooter.headerEndPage ?? ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    headerFooter: {
                      ...prev.pageSetup.headerFooter,
                      headerEndPage: raw === '' ? null : Math.max(1, Number(raw) || 1),
                    },
                  },
                }));
              }}
              style={{ width: 48 }}
            />
            <span className="ribbon-label">Footer Pg:</span>
            <input
              type="number"
              min={1}
              className="tool-input"
              title="First page showing Footer"
              value={doc.pageSetup.headerFooter.footerStartPage ?? 1}
              onChange={(e) =>
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    headerFooter: {
                      ...prev.pageSetup.headerFooter,
                      footerStartPage: Math.max(1, Number(e.target.value) || 1),
                    },
                  },
                }))
              }
              style={{ width: 46 }}
            />
            <span className="ribbon-label">–</span>
            <input
              type="number"
              min={1}
              placeholder="End"
              className="tool-input"
              title="Last page showing Footer (blank = end of document)"
              value={doc.pageSetup.headerFooter.footerEndPage ?? ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    headerFooter: {
                      ...prev.pageSetup.headerFooter,
                      footerEndPage: raw === '' ? null : Math.max(1, Number(raw) || 1),
                    },
                  },
                }));
              }}
              style={{ width: 48 }}
            />

            <input
              type="text"
              className="tool-input"
              placeholder="Header Left text..."
              value={doc.pageSetup.headerFooter.headerLeft}
              onChange={(e) =>
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    headerFooter: { ...prev.pageSetup.headerFooter, headerLeft: e.target.value },
                  },
                }))
              }
              style={{ width: 118 }}
            />
            <input
              type="text"
              className="tool-input"
              placeholder="Footer Left text..."
              value={doc.pageSetup.headerFooter.footerLeft}
              onChange={(e) =>
                onChangeDoc((prev) => ({
                  ...prev,
                  pageSetup: {
                    ...prev.pageSetup,
                    headerFooter: { ...prev.pageSetup.headerFooter, footerLeft: e.target.value },
                  },
                }))
              }
              style={{ width: 118 }}
            />
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={doc.pageSetup.headerFooter.differentFirstPage}
                onChange={(e) =>
                  onChangeDoc((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      headerFooter: { ...prev.pageSetup.headerFooter, differentFirstPage: e.target.checked },
                    },
                  }))
                }
              />
              Diff 1st Pg
            </label>
            <label
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: 'pointer' }}
              title="Allow dragging Header & Footer bands freely like a Text Box"
            >
              <input
                type="checkbox"
                checked={Boolean(doc.pageSetup.headerFooter.headerFreeMove || doc.pageSetup.headerFooter.footerFreeMove)}
                onChange={(e) =>
                  onChangeDoc((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      headerFooter: {
                        ...prev.pageSetup.headerFooter,
                        headerFreeMove: e.target.checked,
                        footerFreeMove: e.target.checked,
                        headerBoxPos: e.target.checked ? prev.pageSetup.headerFooter.headerBoxPos : null,
                        footerBoxPos: e.target.checked ? prev.pageSetup.headerFooter.footerBoxPos : null,
                      },
                    },
                  }))
                }
              />
              Free-Move H/F
            </label>
            {(doc.pageSetup.headerFooter.headerBoxPos || doc.pageSetup.headerFooter.footerBoxPos) && (
              <button
                type="button"
                className="tool-btn"
                title="Reset Header/Footer Drag Offset"
                onClick={() =>
                  onChangeDoc((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      headerFooter: {
                        ...prev.pageSetup.headerFooter,
                        headerBoxPos: null,
                        footerBoxPos: null,
                      },
                    },
                  }))
                }
              >
                Reset H/F
              </button>
            )}
            <label
              className="hf-check-label"
              title="Free-move Page Number box independently of Header & Footer"
            >
              <input
                type="checkbox"
                checked={Boolean(doc.pageSetup.pageNumbers.pageNumberFreeMove)}
                onChange={(e) =>
                  onChangeDoc((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      pageNumbers: {
                        ...prev.pageSetup.pageNumbers,
                        pageNumberFreeMove: e.target.checked,
                      },
                    },
                  }))
                }
              />
              Free-Move Pg #
            </label>
            {doc.pageSetup.pageNumbers.pageNumberBoxPos && (
              <button
                type="button"
                className="tool-btn"
                title="Reset Page Number Drag Offset"
                onClick={() =>
                  onChangeDoc((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      pageNumbers: {
                        ...prev.pageSetup.pageNumbers,
                        pageNumberBoxPos: null,
                      },
                    },
                  }))
                }
              >
                Reset Pg #
              </button>
            )}
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, cursor: 'pointer' }}>
              <input type="checkbox" checked={showMarginGuides} onChange={onToggleMarginGuides} />
              Guides
            </label>
            <button
              type="button"
              className={`tool-btn ${doc.pageSetup.watermark?.enabled ? 'active' : ''}`}
              title="Configure Page Watermark (Text or Image + Opacity)"
              onClick={onOpenWatermark}
            >
              Watermark {doc.pageSetup.watermark?.enabled ? `(${Math.round(doc.pageSetup.watermark.opacity * 100)}%)` : ''}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
