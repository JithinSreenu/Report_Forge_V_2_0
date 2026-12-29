import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Move, RotateCcw } from 'lucide-react';
import type { CheckState, ReportDefaults, TableBlock, TableCell } from '../types/document';
import { extractReferencedCellKeys, filterFormulaCatalog } from '../utils/formulaCatalog';
import { evaluateCellValidation, evaluateTable, formatCellRef } from '../utils/formulaEngine';
import {
  parseRichClipboardTable,
  serializeTableSelectionToRichHtml,
} from '../utils/clipboardRichParser';
import {
  createCell,
  deleteTableColumn,
  deleteTableRow,
  fillDownTableColumn,
  findNextVisibleCell,
  getEffectiveHeaderRowCount,
  insertTableColumn,
  insertTableRow,
  insertTableRowAtExactFirst,
  isTableHeaderRow,
  mergeTableCells,
  moveTableColumn,
  moveTableRow,
  normalizeCellRange,
  promoteRowToFirstHeading,
  shiftTableCell,
  splitTableCell,
  swapTableCells,
  toggleTableHeaderRow,
  type CellRangeSelection,
} from '../utils/tableOps';

// Module-level fallback clipboard so cell Copy/Cut/Paste works reliably across ALL tables & file:// mode
let internalCellClipboard: TableCell[][] | null = null;
let lastInternalClipboardTsv = '';
import { TriCheckbox } from './TriCheckbox';

export interface ActiveCellSelection {
  blockId: string;
  row: number;
  col: number;
}

export type { CellRangeSelection };

interface TableBlockViewProps {
  block: TableBlock;
  defaults: ReportDefaults;
  activeCell: ActiveCellSelection | null;
  selectedRange?: CellRangeSelection | null;
  onSelectCell: (sel: ActiveCellSelection) => void;
  onSelectRange?: (range: CellRangeSelection | null) => void;
  onUpdateBlock: (next: TableBlock) => void;
  rowStart?: number;
  rowEnd?: number;
  repeatHeader?: boolean;
  isMeasurement?: boolean;
  isFormulaBarSelecting?: boolean;
  activeFormulaPreview?: string;
  onInsertFormulaRef?: (refStr: string) => boolean;
  swapPendingCell?: ActiveCellSelection | null;
  onSetSwapPendingCell?: (sel: ActiveCellSelection | null) => void;
  onSaveTableTemplate?: (table: TableBlock) => void;
  allTables?: TableBlock[];
  highlightFixedVar?: boolean;
  isBlockSelected?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onTransferToPageAtPoint?: (blockId: string, clientX: number, clientY: number) => boolean;
  onSplitTableIntoTwoParts?: (tableId: string, splitAtRowIndex: number) => void;
}

export const TableBlockView: React.FC<TableBlockViewProps> = ({
  block,
  defaults,
  activeCell,
  selectedRange = null,
  onSelectCell,
  onSelectRange,
  onUpdateBlock,
  rowStart,
  rowEnd,
  repeatHeader,
  isMeasurement = false,
  isFormulaBarSelecting = false,
  activeFormulaPreview = '',
  onInsertFormulaRef,
  swapPendingCell = null,
  onSetSwapPendingCell,
  onSaveTableTemplate,
  allTables = [],
  highlightFixedVar = false,
  isBlockSelected = false,
  onUndo,
  onRedo,
  onTransferToPageAtPoint,
  onSplitTableIntoTwoParts,
}) => {
  const evaluated = useMemo(() => evaluateTable(block.rows, allTables), [allTables, block.rows]);
  const [editingCoord, setEditingCoord] = useState<{ row: number; col: number } | null>(null);
  const [draftValue, setDraftValue] = useState<string>('');
  const [dragRefRange, setDragRefRange] = useState<{
    startR: number;
    startC: number;
    endR: number;
    endC: number;
  } | null>(null);
  const [isDraggingSelect, setIsDraggingSelect] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    row: number;
    col: number;
  } | null>(null);

  const tableRef = useRef<HTMLTableElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const inlineInputRef = useRef<HTMLTextAreaElement>(null);
  const cellDomRefs = useRef<Record<string, HTMLTableCellElement | null>>({});
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const isCommittingEditRef = useRef<boolean>(false);

  useEffect(() => {
    if (!contextMenu) return;
    const handleOutsideMouseDown = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContextMenu(null);
      }
    };
    window.addEventListener('mousedown', handleOutsideMouseDown, true);
    window.addEventListener('keydown', handleEscape, true);
    return () => {
      window.removeEventListener('mousedown', handleOutsideMouseDown, true);
      window.removeEventListener('keydown', handleEscape, true);
    };
  }, [contextMenu]);

  const isSelectedBlock = activeCell?.blockId === block.id;
  const isSliced = rowStart !== undefined && rowEnd !== undefined;

  const isInlineFormulaSelecting =
    Boolean(editingCoord) && draftValue.trim().startsWith('=');
  const isSelectingCellsForFormula =
    isInlineFormulaSelecting || (isSelectedBlock && isFormulaBarSelecting);

  const referencedKeys = useMemo(() => {
    if (editingCoord && draftValue.trim().startsWith('=')) {
      return extractReferencedCellKeys(draftValue);
    }
    if (isSelectedBlock && activeFormulaPreview.trim().startsWith('=')) {
      return extractReferencedCellKeys(activeFormulaPreview);
    }
    return new Set<string>();
  }, [activeFormulaPreview, draftValue, editingCoord, isSelectedBlock]);

  const formulaSuggestions = useMemo(() => {
    if (!editingCoord) return [];
    return filterFormulaCatalog(draftValue);
  }, [draftValue, editingCoord]);

  const headerRowCount = useMemo(() => getEffectiveHeaderRowCount(block), [block]);

  const visibleRowIndices: number[] = useMemo(() => {
    if (!isSliced) {
      return block.rows.map((_, idx) => idx);
    }
    const indices: number[] = [];
    const wantRepeat = repeatHeader && block.repeatHeaderOnSplit !== false && headerRowCount > 0 && rowStart! >= headerRowCount;
    if (wantRepeat) {
      for (let h = 0; h < headerRowCount && h < block.rows.length; h++) {
        indices.push(h);
      }
    }
    for (let r = rowStart!; r < rowEnd!; r++) {
      if (r >= 0 && r < block.rows.length && !indices.includes(r)) indices.push(r);
    }
    return indices;
  }, [block.repeatHeaderOnSplit, block.rows, headerRowCount, isSliced, repeatHeader, rowEnd, rowStart]);

  const showCaption = !isSliced || rowStart === 0 || (headerRowCount > 0 && rowStart === headerRowCount);

  const normalizedSelection = useMemo(() => {
    if (!selectedRange || selectedRange.blockId !== block.id) return null;
    return normalizeCellRange(selectedRange);
  }, [block.id, selectedRange]);

  const focusCellDom = (r: number, c: number) => {
    const immediate = cellDomRefs.current[`${r}:${c}`];
    if (immediate && document.activeElement !== immediate) {
      immediate.focus({ preventScroll: true });
    }
    requestAnimationFrame(() => {
      const delayed = cellDomRefs.current[`${r}:${c}`];
      if (delayed && document.activeElement !== delayed) {
        delayed.focus({ preventScroll: true });
      }
    });
  };

  const selectAndFocusCell = (r: number, c: number) => {
    onSelectCell({ blockId: block.id, row: r, col: c });
    onSelectRange?.(null);
    focusCellDom(r, c);
  };

  const updateCell = (r: number, c: number, patch: Partial<TableCell>) => {
    const nextRows = block.rows.map((row, rIdx) =>
      rIdx === r ? row.map((cell, cIdx) => (cIdx === c ? { ...cell, ...patch } : cell)) : row
    );
    onUpdateBlock({ ...block, rows: nextRows });
  };

  const patchTargetCells = (r: number, c: number, patch: Partial<TableCell>) => {
    const norm = normalizedSelection ?? { rMin: r, rMax: r, cMin: c, cMax: c };
    const nextRows = block.rows.map((row, ri) =>
      ri >= norm.rMin && ri <= norm.rMax
        ? row.map((cell, ci) =>
            ci >= norm.cMin && ci <= norm.cMax && !cell.mergedInto ? { ...cell, ...patch } : cell
          )
        : row
    );
    onUpdateBlock({ ...block, rows: nextRows });
  };

  const clearSelectedCells = (fallbackR: number, fallbackC: number) => {
    const rMin = normalizedSelection ? normalizedSelection.rMin : fallbackR;
    const rMax = normalizedSelection ? normalizedSelection.rMax : fallbackR;
    const cMin = normalizedSelection ? normalizedSelection.cMin : fallbackC;
    const cMax = normalizedSelection ? normalizedSelection.cMax : fallbackC;
    const nextRows = block.rows.map((row, ri) =>
      ri >= rMin && ri <= rMax
        ? row.map((cell, ci) =>
            ci >= cMin && ci <= cMax && !cell.mergedInto
              ? cell.kind === 'checkbox'
                ? { ...cell, checkState: 'unchecked' as const }
                : { ...cell, raw: '' }
              : cell
          )
        : row
    );
    onUpdateBlock({ ...block, rows: nextRows });
  };

  const startEditing = (r: number, c: number, initialOverride?: string) => {
    const cell = block.rows[r]?.[c];
    if (!cell || cell.kind === 'checkbox' || cell.mergedInto) return;
    isCommittingEditRef.current = false;
    setEditingCoord({ row: r, col: c });
    setDraftValue(initialOverride !== undefined ? initialOverride : cell.raw);
    requestAnimationFrame(() => {
      const inp = inlineInputRef.current;
      if (inp) {
        inp.focus();
        const len = inp.value.length;
        inp.setSelectionRange(len, len);
      }
    });
  };

  const commitEdit = (r: number, c: number, moveNext?: 'down' | 'up' | 'right' | 'left') => {
    if (isCommittingEditRef.current) return;
    isCommittingEditRef.current = true;
    if ((block.rows[r]?.[c]?.raw ?? '') !== draftValue) {
      updateCell(r, c, { raw: draftValue });
    }
    setEditingCoord(null);
    if (moveNext) {
      const target = findNextVisibleCell(block, r, c, moveNext);
      if (target) {
        selectAndFocusCell(target.row, target.col);
      } else if (moveNext === 'right' && r === block.rows.length - 1) {
        const nextTbl = insertTableRow({ ...block, rows: block.rows.map((row, ri) => ri === r ? row.map((cl, ci) => ci === c ? { ...cl, raw: draftValue } : cl) : row) }, 'last', r);
        onUpdateBlock(nextTbl);
        onSelectCell({ blockId: block.id, row: r + 1, col: 0 });
        focusCellDom(r + 1, 0);
      } else {
        focusCellDom(r, c);
      }
    }
    requestAnimationFrame(() => {
      isCommittingEditRef.current = false;
    });
  };

  const applyFormulaSuggestion = (template: string) => {
    const afterEq = draftValue.trim().slice(1);
    const replaced = afterEq.replace(/([A-Za-z]*)$/, template.slice(1));
    const nextVal = `=${replaced}`;
    setDraftValue(nextVal);
    inlineInputRef.current?.focus();
  };

  const insertRefIntoInlineDraft = (refText: string) => {
    const input = inlineInputRef.current;
    if (input && input.selectionStart !== null && input.selectionEnd !== null) {
      const start = input.selectionStart;
      const end = input.selectionEnd;
      const next = draftValue.slice(0, start) + refText + draftValue.slice(end);
      setDraftValue(next);
      requestAnimationFrame(() => {
        input.focus();
        const pos = start + refText.length;
        input.setSelectionRange(pos, pos);
      });
    } else {
      setDraftValue((prev) => prev + refText);
    }
  };

  const handleColResizeStart = (e: React.MouseEvent, colIdx: number) => {
    e.preventDefault();
    e.stopPropagation();
    const tbl = tableRef.current;
    if (!tbl) return;
    const totalWidth = tbl.getBoundingClientRect().width || 600;
    const startX = e.clientX;
    const colCount = block.rows[0]?.length ?? 1;
    const startWidths =
      block.colWidths.length === colCount
        ? [...block.colWidths]
        : Array.from({ length: colCount }, () => Number((100 / colCount).toFixed(2)));
    const nextIdx = colIdx + 1;
    if (nextIdx >= startWidths.length) return;

    const onMove = (ev: MouseEvent) => {
      const dxPct = ((ev.clientX - startX) / totalWidth) * 100;
      const minPct = 6;
      const maxDelta = startWidths[nextIdx] - minPct;
      const minDelta = -(startWidths[colIdx] - minPct);
      const clamped = Math.max(minDelta, Math.min(maxDelta, dxPct));
      const updated = [...startWidths];
      updated[colIdx] = Number((startWidths[colIdx] + clamped).toFixed(2));
      updated[nextIdx] = Number((startWidths[nextIdx] - clamped).toFixed(2));
      onUpdateBlock({ ...block, colWidths: updated });
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  /**
   * Double-click column border: Excel-like Auto-Fit Column Width based on content width
   */
  const autoFitColumnWidth = (colIdx: number) => {
    const tbl = tableRef.current;
    const totalWidth = tbl?.getBoundingClientRect().width || 600;
    const colCount = block.rows[0]?.length ?? 1;
    if (colCount <= 1) return;

    // Measure text pixel widths for all rows using an offscreen canvas context
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    const desiredPxPerCol = Array.from({ length: colCount }, (_, c) => {
      let maxPx = 42;
      for (let r = 0; r < block.rows.length; r++) {
        const cell = block.rows[r]?.[c];
        if (!cell || cell.mergedInto || (cell.colSpan ?? 1) > 1) continue;
        const txt = cell.kind === 'checkbox' ? '✓' : (evaluated[r]?.[c]?.display ?? cell.raw);
        const fontSz = cell.fontSize ?? (block.hasHeaderRow && r === 0 ? defaults.tableHeaderFontSize : defaults.tableBodyFontSize);
        if (ctx) {
          ctx.font = `${cell.bold || (block.hasHeaderRow && r === 0) ? '700' : '400'} ${fontSz}pt ${cell.fontFamily || defaults.fontFamily}`;
          const lines = String(txt || '').split('\n');
          for (const line of lines) {
            maxPx = Math.max(maxPx, ctx.measureText(line).width + 24);
          }
        } else {
          maxPx = Math.max(maxPx, String(txt || '').length * 8 + 24);
        }
      }
      return Math.min(totalWidth * 0.55, Math.max(44, maxPx));
    });

    const startWidths =
      block.colWidths.length === colCount
        ? [...block.colWidths]
        : Array.from({ length: colCount }, () => Number((100 / colCount).toFixed(2)));

    // Adjust target column + borrow/return difference from neighbor column (like Excel border double-click)
    const desiredPct = Math.max(7, Math.min(60, (desiredPxPerCol[colIdx] / totalWidth) * 100));
    const nextIdx = colIdx + 1 < colCount ? colIdx + 1 : colIdx - 1;
    if (nextIdx < 0) return;

    const combined = startWidths[colIdx] + startWidths[nextIdx];
    const clampedTarget = Math.max(7, Math.min(combined - 7, desiredPct));
    const updated = [...startWidths];
    updated[colIdx] = Number(clampedTarget.toFixed(2));
    updated[nextIdx] = Number((combined - clampedTarget).toFixed(2));
    onUpdateBlock({ ...block, colWidths: updated });
  };

  const handleRowResizeStart = (e: React.MouseEvent, rowIdx: number) => {
    e.preventDefault();
    e.stopPropagation();
    const tr = (e.currentTarget as HTMLElement).closest('tr');
    const startH = tr ? tr.getBoundingClientRect().height : 32;
    const startY = e.clientY;
    const baseHeights = Array.from({ length: block.rows.length }, (_, i) => block.rowHeights?.[i] ?? null);

    const onMove = (ev: MouseEvent) => {
      const nextH = Math.max(22, Math.round(startH + (ev.clientY - startY)));
      const updated = [...baseHeights];
      updated[rowIdx] = nextH;
      onUpdateBlock({ ...block, rowHeights: updated });
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  /**
   * Double-click row border: Excel-like Auto-Fit Row Height to natural wrapped content
   */
  const autoFitRowHeight = (rowIdx: number) => {
    const baseHeights = Array.from({ length: block.rows.length }, (_, i) => block.rowHeights?.[i] ?? null);
    baseHeights[rowIdx] = null;
    onUpdateBlock({ ...block, rowHeights: baseHeights });
  };

  const copySelectionToClipboard = (fallbackR: number, fallbackC: number) => {
    const rMin = normalizedSelection ? normalizedSelection.rMin : fallbackR;
    const rMax = normalizedSelection ? normalizedSelection.rMax : fallbackR;
    const cMin = normalizedSelection ? normalizedSelection.cMin : fallbackC;
    const cMax = normalizedSelection ? normalizedSelection.cMax : fallbackC;

    // Populate module-level internal clipboard (preserves exact styles, formulas, checkboxes, validation rules!)
    internalCellClipboard = [];
    for (let rr = rMin; rr <= rMax; rr++) {
      const copiedRow: TableCell[] = [];
      for (let cc = cMin; cc <= cMax; cc++) {
        const src = block.rows[rr]?.[cc];
        if (!src) continue;
        copiedRow.push(
          src.mergedInto
            ? {
                ...src,
                mergedInto: {
                  r: Math.max(0, src.mergedInto.r - rMin),
                  c: Math.max(0, src.mergedInto.c - cMin),
                },
              }
            : { ...src }
        );
      }
      internalCellClipboard.push(copiedRow);
    }

    const tsv = block.rows
      .slice(rMin, rMax + 1)
      .map((rowSlice, rOff) =>
        rowSlice
          .slice(cMin, cMax + 1)
          .map((_, cOff) => evaluated[rMin + rOff]?.[cMin + cOff]?.display ?? '')
          .join('\t')
      )
      .join('\n');
    lastInternalClipboardTsv = tsv;

    const htmlTable = serializeTableSelectionToRichHtml(block, evaluated, rMin, rMax, cMin, cMax);

    if (navigator.clipboard && typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
      const item = new ClipboardItem({
        'text/plain': new Blob([tsv], { type: 'text/plain' }),
        'text/html': new Blob([htmlTable], { type: 'text/html' }),
      });
      navigator.clipboard.write([item]).catch(() => {
        navigator.clipboard.writeText(tsv).catch(() => {});
      });
    } else {
      navigator.clipboard?.writeText(tsv).catch(() => {});
    }
  };

  const cutSelectionToClipboard = (fallbackR: number, fallbackC: number) => {
    copySelectionToClipboard(fallbackR, fallbackC);
    clearSelectedCells(fallbackR, fallbackC);
  };

  const pasteInternalCellsAt = (targetR: number, targetC: number) => {
    if (!internalCellClipboard || internalCellClipboard.length === 0) return false;
    const srcRows = internalCellClipboard;
    const srcCols = Math.max(...srcRows.map((r) => r.length));
    const neededRows = targetR + srcRows.length;
    const neededCols = targetC + srcCols;
    let nextRows = block.rows.map((r) => [...r]);
    const colCountCurr = nextRows[0]?.length ?? 1;
    if (neededCols > colCountCurr) {
      nextRows = nextRows.map((r) => [
        ...r,
        ...Array.from({ length: neededCols - colCountCurr }, () => createCell()),
      ]);
    }
    while (nextRows.length < neededRows) {
      nextRows.push(Array.from({ length: Math.max(colCountCurr, neededCols) }, () => createCell()));
    }
    srcRows.forEach((pRow, rOff) => {
      pRow.forEach((pCell, cOff) => {
        const rr = targetR + rOff;
        const cc = targetC + cOff;
        if (pCell.mergedInto) {
          nextRows[rr][cc] = {
            ...pCell,
            id: nextRows[rr][cc]?.id || createCell().id,
            mergedInto: { r: targetR + pCell.mergedInto.r, c: targetC + pCell.mergedInto.c },
          };
        } else {
          nextRows[rr][cc] = {
            ...pCell,
            id: nextRows[rr][cc]?.id || createCell().id,
          };
        }
      });
    });
    const finalCols = nextRows[0]?.length ?? 1;
    const nextWidths =
      finalCols === block.colWidths.length
        ? block.colWidths
        : Array.from({ length: finalCols }, () => Number((100 / finalCols).toFixed(2)));
    onUpdateBlock({ ...block, colWidths: nextWidths, rows: nextRows });
    return true;
  };

  const startTableResize = (
    e: React.MouseEvent,
    dir: 'se' | 'e' | 's' | 'sw' | 'ne' | 'nw'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const el = frameRef.current;
    const rect = el?.getBoundingClientRect();
    const pageContent = el?.closest('.report-page-content') as HTMLElement | null;
    const maxW = pageContent?.getBoundingClientRect().width || 680;
    const baseW = block.widthPx || rect?.width || maxW;
    const baseH = block.heightPx ?? (rect?.height || 140);
    const baseCellFonts = block.rows.map((r, rIdx) =>
      r.map((c) => c.fontSize ?? (block.hasHeaderRow && rIdx === 0 ? defaults.tableHeaderFontSize : defaults.tableBodyFontSize))
    );

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      let nextW = baseW;
      let nextH: number | null = block.heightPx ?? null;

      if (dir.includes('e')) nextW = Math.max(200, Math.min(maxW, Math.round(baseW + dx)));
      if (dir.includes('w')) nextW = Math.max(200, Math.min(maxW, Math.round(baseW - dx)));
      if (dir.includes('s')) nextH = Math.max(60, Math.min(900, Math.round(baseH + dy)));
      if (dir.includes('n')) nextH = Math.max(60, Math.min(900, Math.round(baseH - dy)));

      let nextRows = block.rows;
      if (block.scaleFontOnResize && baseW > 0) {
        const ratio = nextW / baseW;
        nextRows = block.rows.map((r, rIdx) =>
          r.map((c, cIdx) => ({
            ...c,
            fontSize: Math.max(
              7,
              Math.min(28, Number((baseCellFonts[rIdx][cIdx] * ratio).toFixed(1)))
            ),
          }))
        );
      }
      onUpdateBlock({ ...block, widthPx: nextW, heightPx: nextH, rows: nextRows });
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const isSplitContinuation =
    rowStart !== undefined && rowStart > (block.hasHeaderRow ? 1 : 0);
  const splitOffsetKey = rowStart ?? 0;
  const activePartOffset = isSplitContinuation
    ? block.splitPartOffsets?.[splitOffsetKey] ?? { x: 0, y: 0 }
    : { x: block.offsetX ?? 0, y: block.offsetY ?? 0 };
  const isUniformEnforced = Boolean(defaults.enforceUniformTables && !block.exemptFromUniformFormat);

  const startTableDragMove = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = activePartOffset.x;
    const origY = activePartOffset.y;
    const pageContent = frameRef.current?.closest('.report-page-content') as HTMLElement | null;
    const contentRect = pageContent?.getBoundingClientRect();
    const tableRect = frameRef.current?.getBoundingClientRect();

    const onMove = (ev: MouseEvent) => {
      let nextX = Math.round(origX + (ev.clientX - startX));
      let nextY = Math.round(origY + (ev.clientY - startY));
      if (contentRect && tableRect) {
        const maxDx = Math.max(0, contentRect.width - tableRect.width);
        nextX = Math.max(-24, Math.min(Math.round(maxDx + 24), nextX));
      }
      if (isSplitContinuation && rowStart !== undefined) {
        onUpdateBlock({
          ...block,
          splitPartOffsets: {
            ...(block.splitPartOffsets ?? {}),
            [rowStart]: { x: nextX, y: nextY },
          },
        });
      } else {
        onUpdateBlock({
          ...block,
          freePosition: true,
          offsetX: nextX,
          offsetY: nextY,
        });
      }
    };

    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (!isSplitContinuation && onTransferToPageAtPoint) {
        onTransferToPageAtPoint(block.id, ev.clientX, ev.clientY);
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const colCount = block.rows[0]?.length ?? 0;
  const activeContextCell = contextMenu ? block.rows[contextMenu.row]?.[contextMenu.col] : null;
  const selectionHasSpan =
    normalizedSelection !== null &&
    (normalizedSelection.rMax > normalizedSelection.rMin || normalizedSelection.cMax > normalizedSelection.cMin);

  return (
    <div
      className="report-table-wrap"
      data-table-block-id={block.id}
      onClick={() => setContextMenu(null)}
    >
      {showCaption && (!isMeasurement || block.caption || true) && (
        <div
          className={`report-table-caption ${!block.caption.trim() ? 'no-print' : ''}`}
          data-table-caption
          style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
        >
          {isMeasurement ? (
            block.caption ? (
              <div
                style={{
                  fontWeight: block.captionStyle?.bold !== false ? 600 : 400,
                  fontStyle: block.captionStyle?.italic ? 'italic' : 'normal',
                  fontSize: `${block.captionStyle?.fontSize ?? 9.5}pt`,
                  color: block.captionStyle?.color || '#334155',
                  backgroundColor: block.captionStyle?.bgColor || 'transparent',
                  textAlign: block.captionStyle?.align || 'left',
                  padding: `${block.captionStyle?.paddingY ?? 2}px ${block.captionStyle?.paddingX ?? 4}px`,
                  width: block.captionStyle?.widthPx ? `${block.captionStyle.widthPx}px` : '100%',
                  minHeight: block.captionStyle?.heightPx ? `${block.captionStyle.heightPx}px` : undefined,
                  border:
                    block.captionStyle?.borderStyle && block.captionStyle.borderStyle !== 'none'
                      ? `1px ${block.captionStyle.borderStyle} ${block.captionStyle.borderColor || '#94a3b8'}`
                      : undefined,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {block.caption}
              </div>
            ) : (
              <span style={{ display: 'inline-block', height: 18 }} />
            )
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, flexWrap: 'wrap' }}>
                <textarea
                  rows={1}
                  value={block.caption}
                  placeholder="Optional table caption (drag bottom-right corner to resize H/V)..."
                  onChange={(e) => onUpdateBlock({ ...block, caption: e.target.value })}
                  onMouseUp={(e) => {
                    const el = e.currentTarget;
                    const w = Math.round(el.offsetWidth);
                    const h = Math.round(el.offsetHeight);
                    if (
                      (block.captionStyle?.widthPx ?? null) !== w ||
                      (block.captionStyle?.heightPx ?? null) !== h
                    ) {
                      onUpdateBlock({
                        ...block,
                        captionStyle: { ...block.captionStyle, widthPx: w, heightPx: h },
                      });
                    }
                  }}
                  className={`cover-editable-input ${!block.caption.trim() ? 'no-print' : ''}`}
                  style={{
                    fontWeight: block.captionStyle?.bold !== false ? 600 : 400,
                    fontStyle: block.captionStyle?.italic ? 'italic' : 'normal',
                    fontSize: `${block.captionStyle?.fontSize ?? 9.5}pt`,
                    color: block.captionStyle?.color || '#334155',
                    backgroundColor: block.captionStyle?.bgColor || 'transparent',
                    textAlign: block.captionStyle?.align || 'left',
                    padding: `${block.captionStyle?.paddingY ?? 2}px ${block.captionStyle?.paddingX ?? 4}px`,
                    width: block.captionStyle?.widthPx ? `${block.captionStyle.widthPx}px` : '100%',
                    height: block.captionStyle?.heightPx ? `${block.captionStyle.heightPx}px` : undefined,
                    maxWidth: '100%',
                    minWidth: 140,
                    minHeight: 24,
                    resize: isBlockSelected ? 'both' : 'none',
                    border:
                      block.captionStyle?.borderStyle && block.captionStyle.borderStyle !== 'none'
                        ? `1px ${block.captionStyle.borderStyle} ${block.captionStyle.borderColor || '#94a3b8'}`
                        : isBlockSelected
                        ? '1px dashed #cbd5e1'
                        : undefined,
                    flex: block.captionStyle?.widthPx ? '0 0 auto' : 1,
                    boxSizing: 'border-box',
                  }}
                />
              </div>
              {isBlockSelected && (
                <div
                  className="no-print"
                  style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', fontSize: 10.5 }}
                >
                  <input
                    type="number"
                    min={7}
                    max={28}
                    step={0.5}
                    title="Caption Font Size (pt)"
                    className="tool-input"
                    style={{ width: 46, height: 21, fontSize: 10.5 }}
                    value={block.captionStyle?.fontSize ?? 9.5}
                    onChange={(e) =>
                      onUpdateBlock({
                        ...block,
                        captionStyle: { ...block.captionStyle, fontSize: Number(e.target.value) || 9.5 },
                      })
                    }
                  />
                  <input
                    type="color"
                    title="Caption Text Color"
                    style={{ width: 22, height: 21, padding: 0, border: '1px solid #cbd5e1' }}
                    value={block.captionStyle?.color || '#334155'}
                    onChange={(e) =>
                      onUpdateBlock({
                        ...block,
                        captionStyle: { ...block.captionStyle, color: e.target.value },
                      })
                    }
                  />
                  <input
                    type="color"
                    title="Caption Background Fill"
                    style={{ width: 22, height: 21, padding: 0, border: '1px solid #cbd5e1' }}
                    value={block.captionStyle?.bgColor || '#ffffff'}
                    onChange={(e) =>
                      onUpdateBlock({
                        ...block,
                        captionStyle: { ...block.captionStyle, bgColor: e.target.value },
                      })
                    }
                  />
                  <select
                    title="Caption Alignment"
                    className="tool-select"
                    style={{ height: 21, fontSize: 10.5 }}
                    value={block.captionStyle?.align || 'left'}
                    onChange={(e) =>
                      onUpdateBlock({
                        ...block,
                        captionStyle: { ...block.captionStyle, align: e.target.value as 'left' | 'center' | 'right' },
                      })
                    }
                  >
                    <option value="left">Cap L</option>
                    <option value="center">Cap C</option>
                    <option value="right">Cap R</option>
                  </select>
                  <select
                    title="Caption Border Style"
                    className="tool-select"
                    style={{ height: 21, fontSize: 10.5 }}
                    value={block.captionStyle?.borderStyle || 'none'}
                    onChange={(e) =>
                      onUpdateBlock({
                        ...block,
                        captionStyle: {
                          ...block.captionStyle,
                          borderStyle: e.target.value as 'none' | 'solid' | 'dashed' | 'dotted' | 'double',
                        },
                      })
                    }
                  >
                    <option value="none">No Bdr</option>
                    <option value="solid">Solid</option>
                    <option value="dashed">Dashed</option>
                    <option value="dotted">Dotted</option>
                  </select>
                  <button
                    type="button"
                    className="tool-btn"
                    title="Reset Caption Size"
                    style={{ height: 21, fontSize: 10, padding: '0 4px' }}
                    onClick={() =>
                      onUpdateBlock({
                        ...block,
                        captionStyle: { ...block.captionStyle, widthPx: null, heightPx: null },
                      })
                    }
                  >
                    Reset Cap
                  </button>
                  <label
                    className="no-print"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5, cursor: 'pointer', color: '#334155' }}
                    title="Repeat merged heading row(s) on continuation split pages (uncheck = heading only on first split)"
                  >
                    <input
                      type="checkbox"
                      checked={block.repeatHeaderOnSplit !== false}
                      onChange={(e) => onUpdateBlock({ ...block, repeatHeaderOnSplit: e.target.checked })}
                    />
                    Repeat Hdr
                  </label>
                </div>
              )}
              {isBlockSelected && (
                <>
                  <label
                    className="no-print"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5, cursor: 'pointer', color: '#334155' }}
                    title="When enabled, dragging table corners also scales table text size"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(block.scaleFontOnResize)}
                      onChange={(e) => onUpdateBlock({ ...block, scaleFontOnResize: e.target.checked })}
                    />
                    Auto-Resize Text
                  </label>
                  <label
                    className="no-print"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5, cursor: 'pointer', color: '#334155' }}
                    title="Keep complete table on a single page (avoids splitting across page break unless taller than a whole page)"
                  >
                    <input
                      type="checkbox"
                      checked={block.keepOnSinglePage !== false}
                      onChange={(e) => onUpdateBlock({ ...block, keepOnSinglePage: e.target.checked })}
                    />
                    Keep 1 Page
                  </label>
                  {defaults.enforceUniformTables && (
                    <label
                      className="no-print"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        fontSize: 10.5,
                        cursor: defaults.uniformTableFormatLocked ? 'not-allowed' : 'pointer',
                        color: block.exemptFromUniformFormat ? '#b45309' : '#1e40af',
                        fontWeight: 600,
                      }}
                      title="Exception: Opt this table out of the global constant Table Format & Size rule"
                    >
                      <input
                        type="checkbox"
                        disabled={Boolean(defaults.uniformTableFormatLocked)}
                        checked={Boolean(block.exemptFromUniformFormat)}
                        onChange={(e) => onUpdateBlock({ ...block, exemptFromUniformFormat: e.target.checked })}
                      />
                      {block.exemptFromUniformFormat ? 'Exception (Custom)' : 'Uniform Format'}
                    </label>
                  )}
                  {(block.widthPx || block.heightPx || block.offsetX || block.offsetY) ? (
                    <button
                      type="button"
                      className="tool-btn no-print"
                      title="Reset Table Size & Free Position"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateBlock({
                          ...block,
                          widthPx: null,
                          heightPx: null,
                          freePosition: false,
                          offsetX: 0,
                          offsetY: 0,
                        });
                      }}
                      style={{ fontSize: 10.5, height: 22, border: '1px solid #cbd5e1', padding: '0 6px' }}
                    >
                      <RotateCcw size={10} /> Reset
                    </button>
                  ) : null}
                </>
              )}
              {onSaveTableTemplate && (
                <button
                  type="button"
                  className="tool-btn no-print"
                  title="Save this table to Classified Template Library"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSaveTableTemplate(block);
                  }}
                  style={{ fontSize: 10.5, height: 22, border: '1px solid #cbd5e1', padding: '0 6px' }}
                >
                  Save Table Template
                </button>
              )}
            </>
          )}
        </div>
      )}

      <div
        ref={frameRef}
        className={`table-resize-frame ${(isBlockSelected || isSelectedBlock) && !isMeasurement ? 'selected-frame' : ''}`}
        style={{
          position: 'relative',
          width: !isUniformEnforced && block.widthPx ? `${block.widthPx}px` : '100%',
          maxWidth: '100%',
          minHeight: !isUniformEnforced && block.heightPx ? `${block.heightPx}px` : undefined,
          transform:
            activePartOffset.x || activePartOffset.y
              ? `translate(${activePartOffset.x}px, ${activePartOffset.y}px)`
              : undefined,
          zIndex: block.freePosition || activePartOffset.x || activePartOffset.y ? 8 : undefined,
        }}
      >
        {!isMeasurement && (isBlockSelected || isSelectedBlock) && (
          <div
            className="free-drag-pill no-print"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <span
              title="Drag this table part independently within margins or onto another page"
              onMouseDown={startTableDragMove}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'move' }}
            >
              <Move size={10} /> {isSplitContinuation ? 'Move Split Part' : 'Move Table'}
            </span>
            {isSplitContinuation && rowStart !== undefined && onSplitTableIntoTwoParts && (
              <button
                type="button"
                title="Detach this continuation part into a completely separate table block"
                onClick={(e) => {
                  e.stopPropagation();
                  onSplitTableIntoTwoParts(block.id, rowStart);
                }}
                style={{
                  border: '1px solid rgba(255,255,255,0.45)',
                  background: 'rgba(15,23,42,0.45)',
                  color: '#ffffff',
                  borderRadius: 999,
                  fontSize: 9.5,
                  padding: '0 5px',
                  cursor: 'pointer',
                }}
              >
                ✂ Separate Table
              </button>
            )}
          </div>
        )}

        <table
          ref={tableRef}
          className={`report-table ${isUniformEnforced || block.showGridLines ? 'grid-lines' : ''}`}
          style={{ width: '100%', tableLayout: 'fixed' }}
        >
        <colgroup>
          {Array.from({ length: colCount }, (_, c) => (
            <col
              key={c}
              style={{
                width: isUniformEnforced
                  ? `${100 / Math.max(1, colCount)}%`
                  : `${block.colWidths[c] ?? 100 / Math.max(1, colCount)}%`,
              }}
            />
          ))}
        </colgroup>
        <tbody>
          {visibleRowIndices.map((rIdx) => {
            const row = block.rows[rIdx];
            const isHeader = isUniformEnforced ? rIdx < Math.max(1, headerRowCount) : isTableHeaderRow(block, rIdx);
            const isEvenStriped = !isHeader && (isUniformEnforced || block.striped) && rIdx % 2 === 0;
            const customRowHeight = block.rowHeights?.[rIdx] ?? null;

            return (
              <tr
                key={rIdx}
                data-table-row-index={rIdx}
                style={customRowHeight ? { height: `${customRowHeight}px` } : undefined}
              >
                {row.map((cell, cIdx) => {
                  // Skip cells absorbed by a rowSpan / colSpan merge anchor
                  if (cell.mergedInto) return null;

                  const ev = evaluated[rIdx]?.[cIdx];
                  const isCellSelected =
                    !isMeasurement && isSelectedBlock && activeCell?.row === rIdx && activeCell?.col === cIdx;
                  const isEditing =
                    !isMeasurement && editingCoord?.row === rIdx && editingCoord?.col === cIdx;

                  const isInDragRange =
                    dragRefRange !== null &&
                    rIdx >= Math.min(dragRefRange.startR, dragRefRange.endR) &&
                    rIdx <= Math.max(dragRefRange.startR, dragRefRange.endR) &&
                    cIdx >= Math.min(dragRefRange.startC, dragRefRange.endC) &&
                    cIdx <= Math.max(dragRefRange.startC, dragRefRange.endC);

                  const isInSelectedRange =
                    !isMeasurement &&
                    normalizedSelection !== null &&
                    rIdx >= normalizedSelection.rMin &&
                    rIdx <= normalizedSelection.rMax &&
                    cIdx >= normalizedSelection.cMin &&
                    cIdx <= normalizedSelection.cMax;

                  const isFormulaReferenced = !isEditing && referencedKeys.has(`${rIdx}:${cIdx}`);
                  const isSwapSource =
                    !isMeasurement &&
                    swapPendingCell?.blockId === block.id &&
                    swapPendingCell.row === rIdx &&
                    swapPendingCell.col === cIdx;

                  const Tag = isHeader ? 'th' : 'td';
                  const defaultBg = isHeader
                    ? block.headerBgColor || defaults.tableHeaderBg
                    : isEvenStriped
                    ? block.bodyAltBgColor || '#f8fafc'
                    : block.bodyBgColor || '#ffffff';
                  const rowBgOverride = !isUniformEnforced ? block.rowBgColors?.[rIdx] : undefined;
                  const rowTextOverride = !isUniformEnforced ? block.rowTextColors?.[rIdx] : undefined;
                  const validationState = isHeader ? null : evaluateCellValidation(ev, cell.validation);
                  const modeBg =
                    highlightFixedVar && !isHeader
                      ? cell.lockedFixed
                        ? '#fef3c7'
                        : ev?.isFormula
                        ? '#ccfbf1'
                        : '#eff6ff'
                      : null;
                  const validationBg =
                    validationState === 'pass'
                      ? '#dcfce7'
                      : validationState === 'fail'
                      ? '#fee2e2'
                      : null;
                  const cellBg =
                    validationBg ||
                    (isUniformEnforced
                      ? modeBg || (isHeader ? defaults.tableHeaderBg : isEvenStriped ? '#f8fafc' : '#ffffff')
                      : cell.bgColor || modeBg || rowBgOverride || defaultBg);
                  const cellColor =
                    validationState === 'pass'
                      ? '#15803d'
                      : validationState === 'fail'
                      ? '#b91c1c'
                      : isUniformEnforced
                      ? isHeader
                        ? defaults.tableHeaderColor
                        : defaults.textColor
                      : cell.color ||
                        rowTextOverride ||
                        (isHeader
                          ? block.headerTextColor || defaults.tableHeaderColor
                          : block.bodyTextColor || defaults.textColor);
                  const cellFontSize = isUniformEnforced
                    ? isHeader
                      ? defaults.tableHeaderFontSize
                      : defaults.tableBodyFontSize
                    : cell.fontSize ??
                      (isHeader ? defaults.tableHeaderFontSize : defaults.tableBodyFontSize);
                  const wrapEnabled = cell.wrapText !== false;
                  const spanCols = Math.max(1, cell.colSpan ?? 1);
                  const spanRows = Math.max(1, cell.rowSpan ?? 1);
                  const borderColIndex = cIdx + spanCols - 1;

                  return (
                    <Tag
                      key={cell.id}
                      ref={(el) => {
                        if (!isMeasurement) cellDomRefs.current[`${rIdx}:${cIdx}`] = el;
                      }}
                      colSpan={spanCols > 1 ? spanCols : undefined}
                      rowSpan={spanRows > 1 ? spanRows : undefined}
                      className={[
                        'report-cell',
                        isCellSelected ? 'selected-cell' : '',
                        isInSelectedRange ? 'range-selected-cell' : '',
                        isInDragRange ? 'formula-drag-cell' : '',
                        isFormulaReferenced ? 'formula-ref-cell' : '',
                        isSwapSource ? 'swap-source-cell' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      tabIndex={isMeasurement ? undefined : 0}
                      style={{
                        backgroundColor: cellBg,
                        color: ev?.error ? '#dc2626' : cellColor,
                        fontFamily: cell.fontFamily || defaults.fontFamily,
                        fontSize: `${cellFontSize}pt`,
                        fontWeight: isHeader || cell.bold ? 700 : 400,
                        fontStyle: cell.italic ? 'italic' : 'normal',
                        textDecoration: cell.underline ? 'underline' : 'none',
                        textAlign: cell.align || 'left',
                        whiteSpace: wrapEnabled ? 'pre-wrap' : 'nowrap',
                        overflow: wrapEnabled ? 'visible' : 'hidden',
                        textOverflow: wrapEnabled ? 'clip' : 'ellipsis',
                        userSelect: isDraggingSelect ? 'none' : undefined,
                        height: customRowHeight ? `${customRowHeight}px` : undefined,
                      }}
                      onMouseDown={(e) => {
                        if (isMeasurement || e.button !== 0) return;
                        const isSelfEditing = editingCoord?.row === rIdx && editingCoord?.col === cIdx;
                        if (isSelectingCellsForFormula && !isSelfEditing) {
                          e.preventDefault();
                          e.stopPropagation();
                          setDragRefRange({ startR: rIdx, startC: cIdx, endR: rIdx, endC: cIdx });

                          const handleDocMouseUp = (upEvent: MouseEvent) => {
                            window.removeEventListener('mouseup', handleDocMouseUp);
                            setDragRefRange((curr) => {
                              if (!curr) return null;
                              const rMin = Math.min(curr.startR, curr.endR);
                              const rMax = Math.max(curr.startR, curr.endR);
                              const cMin = Math.min(curr.startC, curr.endC);
                              const cMax = Math.max(curr.startC, curr.endC);
                              const refStr =
                                rMin === rMax && cMin === cMax
                                  ? formatCellRef(cMin, rMin)
                                  : `${formatCellRef(cMin, rMin)}:${formatCellRef(cMax, rMax)}`;
                              if (isInlineFormulaSelecting) {
                                insertRefIntoInlineDraft(refStr);
                              } else if (onInsertFormulaRef) {
                                onInsertFormulaRef(refStr);
                              }
                              upEvent.stopPropagation();
                              return null;
                            });
                          };
                          window.addEventListener('mouseup', handleDocMouseUp);
                          return;
                        }

                        if (!isSelfEditing && !swapPendingCell) {
                          if (e.shiftKey && isSelectedBlock && activeCell) {
                            onSelectRange?.({
                              blockId: block.id,
                              startRow: activeCell.row,
                              startCol: activeCell.col,
                              endRow: rIdx,
                              endCol: cIdx,
                            });
                            return;
                          }
                          setIsDraggingSelect(true);
                          onSelectCell({ blockId: block.id, row: rIdx, col: cIdx });
                          onSelectRange?.({
                            blockId: block.id,
                            startRow: rIdx,
                            startCol: cIdx,
                            endRow: rIdx,
                            endCol: cIdx,
                          });
                          const onDragDone = () => {
                            setIsDraggingSelect(false);
                            window.removeEventListener('mouseup', onDragDone);
                          };
                          window.addEventListener('mouseup', onDragDone);
                        }
                      }}
                      onMouseEnter={() => {
                        if (dragRefRange) {
                          setDragRefRange((prev) =>
                            prev ? { ...prev, endR: rIdx, endC: cIdx } : null
                          );
                        } else if (isDraggingSelect && isSelectedBlock && activeCell) {
                          onSelectRange?.({
                            blockId: block.id,
                            startRow: activeCell.row,
                            startCol: activeCell.col,
                            endRow: rIdx,
                            endCol: cIdx,
                          });
                        }
                      }}
                      onClick={(e) => {
                        if (isMeasurement) return;
                        e.stopPropagation();
                        setContextMenu(null);
                        const isSelfEditing = editingCoord?.row === rIdx && editingCoord?.col === cIdx;
                        if (isSelectingCellsForFormula && !isSelfEditing) {
                          return;
                        }
                        if (swapPendingCell && swapPendingCell.blockId === block.id) {
                          const swapped = swapTableCells(
                            block,
                            swapPendingCell.row,
                            swapPendingCell.col,
                            rIdx,
                            cIdx
                          );
                          onUpdateBlock(swapped);
                          onSetSwapPendingCell?.(null);
                          selectAndFocusCell(rIdx, cIdx);
                          return;
                        }
                        onSelectCell({ blockId: block.id, row: rIdx, col: cIdx });
                      }}
                      onPaste={(e) => {
                        if (isMeasurement || isEditing) return;
                        const html = e.clipboardData?.getData('text/html') || '';
                        const text = e.clipboardData?.getData('text/plain') || '';
                        if (
                          internalCellClipboard &&
                          internalCellClipboard.length > 0 &&
                          ((!html && !text) || text === lastInternalClipboardTsv)
                        ) {
                          e.preventDefault();
                          pasteInternalCellsAt(rIdx, cIdx);
                          return;
                        }
                        const parsedTbl = parseRichClipboardTable(html, text);
                        if (!parsedTbl || parsedTbl.rows.length === 0) {
                          if (internalCellClipboard && internalCellClipboard.length > 0) {
                            e.preventDefault();
                            pasteInternalCellsAt(rIdx, cIdx);
                          }
                          return;
                        }

                        if (parsedTbl.rows.length === 1 && parsedTbl.rows[0].length === 1 && cell.kind === 'text') {
                          e.preventDefault();
                          const single = parsedTbl.rows[0][0];
                          updateCell(rIdx, cIdx, {
                            raw: single.raw,
                            bgColor: single.bgColor ?? cell.bgColor,
                            color: single.color ?? cell.color,
                            fontFamily: single.fontFamily ?? cell.fontFamily,
                            fontSize: single.fontSize ?? cell.fontSize,
                            bold: single.bold ?? cell.bold,
                            italic: single.italic ?? cell.italic,
                            underline: single.underline ?? cell.underline,
                            align: single.align ?? cell.align,
                          });
                          return;
                        }
                        e.preventDefault();
                        const srcRows = parsedTbl.rows;
                        const srcCols = Math.max(...srcRows.map((r) => r.length));
                        const neededRows = rIdx + srcRows.length;
                        const neededCols = cIdx + srcCols;
                        let nextRows = block.rows.map((r) => [...r]);
                        const colCountCurr = nextRows[0]?.length ?? 1;
                        if (neededCols > colCountCurr) {
                          nextRows = nextRows.map((r) => [
                            ...r,
                            ...Array.from({ length: neededCols - colCountCurr }, () => createCell()),
                          ]);
                        }
                        while (nextRows.length < neededRows) {
                          nextRows.push(
                            Array.from({ length: Math.max(colCountCurr, neededCols) }, () => createCell())
                          );
                        }
                        srcRows.forEach((pRow, rOff) => {
                          pRow.forEach((pCell, cOff) => {
                            const rr = rIdx + rOff;
                            const cc = cIdx + cOff;
                            if (pCell.mergedInto) {
                              nextRows[rr][cc] = {
                                ...pCell,
                                mergedInto: {
                                  r: rIdx + pCell.mergedInto.r,
                                  c: cIdx + pCell.mergedInto.c,
                                },
                              };
                            } else {
                              nextRows[rr][cc] = {
                                ...pCell,
                                id: nextRows[rr][cc]?.id || pCell.id,
                              };
                            }
                          });
                        });
                        const finalCols = nextRows[0]?.length ?? 1;
                        const nextWidths =
                          rIdx === 0 && cIdx === 0 && parsedTbl.colWidths.length === finalCols
                            ? parsedTbl.colWidths
                            : finalCols === block.colWidths.length
                            ? block.colWidths
                            : Array.from({ length: finalCols }, () => Number((100 / finalCols).toFixed(2)));
                        onUpdateBlock({
                          ...block,
                          colWidths: nextWidths,
                          rows: nextRows,
                          hasHeaderRow: rIdx === 0 && cIdx === 0 ? parsedTbl.hasHeaderRow : block.hasHeaderRow,
                        });
                      }}
                      onDoubleClick={(e) => {
                        if (isMeasurement) return;
                        e.stopPropagation();
                        onSelectCell({ blockId: block.id, row: rIdx, col: cIdx });
                        if (cell.kind === 'text') {
                          startEditing(rIdx, cIdx);
                        }
                      }}
                      onContextMenu={(e) => {
                        if (isMeasurement) return;
                        e.preventDefault();
                        e.stopPropagation();
                        onSelectCell({ blockId: block.id, row: rIdx, col: cIdx });
                        setContextMenu({ x: e.clientX, y: e.clientY, row: rIdx, col: cIdx });
                      }}
                      onKeyDown={(e) => {
                        if (isMeasurement || isEditing) return;
                        if (cell.kind === 'checkbox') {
                          if (e.key === ' ') {
                            e.preventDefault();
                            const next: CheckState =
                              cell.checkState === 'unchecked'
                                ? 'checked'
                                : cell.checkState === 'checked'
                                ? 'crossed'
                                : 'unchecked';
                            updateCell(rIdx, cIdx, { checkState: next });
                            return;
                          }
                        }

                        if (e.key === 'F2') {
                          e.preventDefault();
                          if (cell.kind === 'text') startEditing(rIdx, cIdx);
                        } else if (e.key === 'Enter' && e.shiftKey) {
                          e.preventDefault();
                          if (cell.kind === 'text') startEditing(rIdx, cIdx, `${cell.raw}\n`);
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          const target = findNextVisibleCell(block, rIdx, cIdx, e.shiftKey ? 'up' : 'down');
                          if (target) {
                            selectAndFocusCell(target.row, target.col);
                          }
                        } else if (e.key === 'Tab') {
                          e.preventDefault();
                          const dir = e.shiftKey ? 'left' : 'right';
                          const target = findNextVisibleCell(block, rIdx, cIdx, dir);
                          if (target) {
                            selectAndFocusCell(target.row, target.col);
                          } else if (!e.shiftKey) {
                            const nextTbl = insertTableRow(block, 'last', rIdx);
                            onUpdateBlock(nextTbl);
                            onSelectCell({ blockId: block.id, row: rIdx + 1, col: 0 });
                            onSelectRange?.(null);
                            requestAnimationFrame(() => cellDomRefs.current[`${rIdx + 1}:0`]?.focus());
                          }
                        } else if (e.altKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
                          e.preventDefault();
                          const dir =
                            e.key === 'ArrowUp'
                              ? 'up'
                              : e.key === 'ArrowDown'
                              ? 'down'
                              : e.key === 'ArrowLeft'
                              ? 'left'
                              : 'right';
                          const res = shiftTableCell(block, rIdx, cIdx, dir);
                          onUpdateBlock(res.table);
                          selectAndFocusCell(res.nextRow, res.nextCol);
                        } else if (e.shiftKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
                          e.preventDefault();
                          const baseEndR = normalizedSelection ? selectedRange!.endRow : rIdx;
                          const baseEndC = normalizedSelection ? selectedRange!.endCol : cIdx;
                          const nextEndR =
                            e.key === 'ArrowUp'
                              ? Math.max(0, baseEndR - 1)
                              : e.key === 'ArrowDown'
                              ? Math.min(block.rows.length - 1, baseEndR + 1)
                              : baseEndR;
                          const nextEndC =
                            e.key === 'ArrowLeft'
                              ? Math.max(0, baseEndC - 1)
                              : e.key === 'ArrowRight'
                              ? Math.min(colCount - 1, baseEndC + 1)
                              : baseEndC;
                          onSelectRange?.({
                            blockId: block.id,
                            startRow: rIdx,
                            startCol: cIdx,
                            endRow: nextEndR,
                            endCol: nextEndC,
                          });
                        } else if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          const t = findNextVisibleCell(block, rIdx, cIdx, 'down');
                          if (t) selectAndFocusCell(t.row, t.col);
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          const t = findNextVisibleCell(block, rIdx, cIdx, 'up');
                          if (t) selectAndFocusCell(t.row, t.col);
                        } else if (e.key === 'ArrowRight') {
                          e.preventDefault();
                          const t = findNextVisibleCell(block, rIdx, cIdx, 'right');
                          if (t) selectAndFocusCell(t.row, t.col);
                        } else if (e.key === 'ArrowLeft') {
                          e.preventDefault();
                          const t = findNextVisibleCell(block, rIdx, cIdx, 'left');
                          if (t) selectAndFocusCell(t.row, t.col);
                        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
                          e.preventDefault();
                          e.stopPropagation();
                          copySelectionToClipboard(rIdx, cIdx);
                        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'x') {
                          e.preventDefault();
                          e.stopPropagation();
                          cutSelectionToClipboard(rIdx, cIdx);
                        } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
                          e.preventDefault();
                          const rangeToFill =
                            normalizedSelection && selectedRange && selectedRange.endRow > selectedRange.startRow
                              ? selectedRange
                              : rIdx > 0
                              ? {
                                  blockId: block.id,
                                  startRow: rIdx - 1,
                                  startCol: cIdx,
                                  endRow: rIdx,
                                  endCol: cIdx,
                                }
                              : null;
                          if (rangeToFill) {
                            onUpdateBlock(fillDownTableColumn(block, rangeToFill));
                          }
                        } else if (e.key === 'Delete' || e.key === 'Backspace') {
                          e.preventDefault();
                          clearSelectedCells(rIdx, cIdx);
                        } else if (
                          cell.kind === 'text' &&
                          e.key.length === 1 &&
                          !e.ctrlKey &&
                          !e.metaKey &&
                          !e.altKey
                        ) {
                          e.preventDefault();
                          startEditing(rIdx, cIdx, e.key);
                        }
                      }}
                    >
                      {isCellSelected && (
                        <span className="cell-coord-tag no-print">
                          {formatCellRef(cIdx, rIdx)}
                          {cell.lockedFixed ? ' 🔒' : ''}
                        </span>
                      )}

                      {cell.kind === 'checkbox' ? (
                        <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                          <TriCheckbox
                            state={cell.checkState}
                            onChange={(next) => updateCell(rIdx, cIdx, { checkState: next })}
                          />
                        </div>
                      ) : isEditing ? (
                        <div style={{ position: 'relative' }}>
                          <textarea
                            ref={inlineInputRef}
                            autoFocus
                            rows={Math.max(1, draftValue.split('\n').length)}
                            className="cell-input-inline cell-textarea-inline"
                            value={draftValue}
                            onChange={(e) => setDraftValue(e.target.value)}
                            onBlur={() => commitEdit(rIdx, cIdx)}
                            onKeyDown={(e) => {
                              const mod = e.ctrlKey || e.metaKey;
                              if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
                                if (draftValue === cell.raw && onUndo) {
                                  e.preventDefault();
                                  setEditingCoord(null);
                                  onUndo();
                                }
                                return;
                              }
                              if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
                                if (draftValue === cell.raw && onRedo) {
                                  e.preventDefault();
                                  setEditingCoord(null);
                                  onRedo();
                                }
                                return;
                              }
                              if (mod && ['b', 'i', 'u', 'l', 'e', 'r'].includes(e.key.toLowerCase())) {
                                e.preventDefault();
                                const k = e.key.toLowerCase();
                                if (k === 'b') patchTargetCells(rIdx, cIdx, { bold: !cell.bold });
                                else if (k === 'i') patchTargetCells(rIdx, cIdx, { italic: !cell.italic });
                                else if (k === 'u') patchTargetCells(rIdx, cIdx, { underline: !cell.underline });
                                else if (k === 'l') patchTargetCells(rIdx, cIdx, { align: 'left' });
                                else if (k === 'e') patchTargetCells(rIdx, cIdx, { align: 'center' });
                                else if (k === 'r') patchTargetCells(rIdx, cIdx, { align: 'right' });
                                return;
                              }
                              if (e.key === 'Enter' && e.shiftKey) {
                                return;
                              }
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitEdit(rIdx, cIdx, 'down');
                              } else if (e.key === 'Tab') {
                                e.preventDefault();
                                if (
                                  formulaSuggestions.length > 0 &&
                                  draftValue.trim().startsWith('=') &&
                                  /[A-Za-z]$/.test(draftValue.trim())
                                ) {
                                  applyFormulaSuggestion(formulaSuggestions[0].template);
                                } else {
                                  commitEdit(rIdx, cIdx, e.shiftKey ? 'left' : 'right');
                                }
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                setEditingCoord(null);
                                focusCellDom(rIdx, cIdx);
                              }
                            }}
                          />
                          {formulaSuggestions.length > 0 && (
                            <div
                              className="formula-autocomplete-menu no-print"
                              onMouseDown={(e) => e.preventDefault()}
                            >
                              <div className="formula-ac-hint">
                                Click cells/drag range to insert refs · Click a function:
                              </div>
                              {formulaSuggestions.map((item) => (
                                <button
                                  key={item.name}
                                  type="button"
                                  className="formula-ac-item"
                                  onClick={() => applyFormulaSuggestion(item.template)}
                                >
                                  <span className="formula-ac-name">{item.syntax}</span>
                                  <span className="formula-ac-desc">{item.description}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : !isMeasurement && cell.options && cell.options.length > 0 && !isEditing ? (
                        <select
                          className="cell-input-inline cell-option-select"
                          value={cell.raw}
                          onChange={(e) => updateCell(rIdx, cIdx, { raw: e.target.value })}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            startEditing(rIdx, cIdx);
                          }}
                          style={{ cursor: 'pointer' }}
                        >
                          <option value="">-- Select --</option>
                          {cell.options.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                          {cell.raw && !cell.options.includes(cell.raw) && (
                            <option value={cell.raw}>{cell.raw}</option>
                          )}
                        </select>
                      ) : (
                        <span
                          title={
                            cell.validation?.mode === 'range'
                              ? `Tolerance: ${cell.validation.min ?? '-∞'} to ${cell.validation.max ?? '+∞'}`
                              : ev?.isFormula
                              ? `Formula: ${cell.raw}`
                              : undefined
                          }
                          style={{
                            display: 'block',
                            minHeight: '1.2em',
                            overflow: wrapEnabled ? undefined : 'hidden',
                            textOverflow: wrapEnabled ? undefined : 'ellipsis',
                          }}
                        >
                          {ev?.display ?? cell.raw}
                        </span>
                      )}

                      {/* Vertical Column Border Drag + Double-Click Auto-Fit Handle (on all rows) */}
                      {!isMeasurement && borderColIndex < colCount - 1 && (
                        <div
                          className="col-resize-handle no-print"
                          title="Drag to resize column width · Double-click to auto-fit column"
                          onMouseDown={(e) => handleColResizeStart(e, borderColIndex)}
                          onDoubleClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            autoFitColumnWidth(borderColIndex);
                          }}
                        />
                      )}

                      {/* Horizontal Row Border Drag + Double-Click Auto-Fit Handle */}
                      {!isMeasurement && (
                        <div
                          className="row-resize-handle no-print"
                          title="Drag to resize row height · Double-click to auto-fit row"
                          onMouseDown={(e) => handleRowResizeStart(e, rIdx)}
                          onDoubleClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            autoFitRowHeight(rIdx);
                          }}
                        />
                      )}
                    </Tag>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>

      {!isMeasurement && (isBlockSelected || isSelectedBlock) && (
        <>
          <div className="resize-handle nw no-print" onMouseDown={(e) => startTableResize(e, 'nw')} />
          <div className="resize-handle ne no-print" onMouseDown={(e) => startTableResize(e, 'ne')} />
          <div className="resize-handle sw no-print" onMouseDown={(e) => startTableResize(e, 'sw')} />
          <div className="resize-handle se no-print" onMouseDown={(e) => startTableResize(e, 'se')} />
          <div className="resize-handle e no-print" onMouseDown={(e) => startTableResize(e, 'e')} />
          <div className="resize-handle s no-print" onMouseDown={(e) => startTableResize(e, 's')} />
        </>
      )}
      </div>

      {contextMenu && (
        <div
          ref={contextMenuRef}
          className="popover-menu no-print"
          style={{
            position: 'fixed',
            top: Math.min(window.innerHeight - 400, contextMenu.y),
            left: Math.min(window.innerWidth - 245, contextMenu.x),
            width: 235,
            maxHeight: 390,
            overflowY: 'auto',
            zIndex: 120,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', padding: '2px 6px' }}>
            Cell {formatCellRef(contextMenu.col, contextMenu.row)} Actions
          </div>
          {selectionHasSpan && selectedRange && (
            <button
              className="tool-btn active"
              style={{ justifyContent: 'flex-start' }}
              onClick={() => {
                onUpdateBlock(mergeTableCells(block, selectedRange));
                setContextMenu(null);
              }}
            >
              Merge Selected Cells
            </button>
          )}
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onUpdateBlock(splitTableCell(block, contextMenu.row, contextMenu.col));
              setContextMenu(null);
            }}
          >
            {(activeContextCell?.colSpan ?? 1) > 1 || (activeContextCell?.rowSpan ?? 1) > 1
              ? 'Unmerge / Split Cell'
              : 'Split Cell (Insert Adjacent Col)'}
          </button>
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              const currWrap = activeContextCell?.wrapText !== false;
              patchTargetCells(contextMenu.row, contextMenu.col, { wrapText: !currWrap });
              setContextMenu(null);
            }}
          >
            {activeContextCell?.wrapText === false ? 'Enable Text Wrap' : 'Disable Text Wrap (No Wrap)'}
          </button>
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              patchTargetCells(contextMenu.row, contextMenu.col, {
                lockedFixed: !activeContextCell?.lockedFixed,
              });
              setContextMenu(null);
            }}
          >
            {activeContextCell?.lockedFixed ? 'Unlock Fixed Template Cell' : 'Mark Fixed Value (Next Version)'}
          </button>
          {selectionHasSpan && selectedRange && (
            <button
              className="tool-btn"
              style={{ justifyContent: 'flex-start' }}
              onClick={() => {
                onUpdateBlock(fillDownTableColumn(block, selectedRange));
                setContextMenu(null);
              }}
            >
              Fill Down Values/Formulas (Ctrl+D)
            </button>
          )}
          <hr style={{ width: '100%', border: 'none', borderTop: '1px solid #e2e8f0', margin: '2px 0' }} />
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onUpdateBlock(toggleTableHeaderRow(block, contextMenu.row));
              setContextMenu(null);
            }}
          >
            {isTableHeaderRow(block, contextMenu.row)
              ? `Remove Heading Style (Row ${contextMenu.row + 1})`
              : `★ Make Row ${contextMenu.row + 1} a Heading Row`}
          </button>
          {contextMenu.row > 0 && (
            <button
              className="tool-btn"
              style={{ justifyContent: 'flex-start' }}
              onClick={() => {
                onUpdateBlock(promoteRowToFirstHeading(block, contextMenu.row));
                setContextMenu(null);
              }}
            >
              ↑ Move Row {contextMenu.row + 1} to Row 1 as Heading
            </button>
          )}
          <hr style={{ width: '100%', border: 'none', borderTop: '1px solid #e2e8f0', margin: '2px 0' }} />
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onUpdateBlock(insertTableRow(block, 'above', contextMenu.row));
              setContextMenu(null);
            }}
          >
            + Insert Row Above
          </button>
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              copySelectionToClipboard(contextMenu.row, contextMenu.col);
              setContextMenu(null);
            }}
          >
            Copy Cell / Range (Ctrl+C)
          </button>
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              cutSelectionToClipboard(contextMenu.row, contextMenu.col);
              setContextMenu(null);
            }}
          >
            Cut Cell / Range (Ctrl+X)
          </button>
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            disabled={!internalCellClipboard}
            onClick={() => {
              pasteInternalCellsAt(contextMenu.row, contextMenu.col);
              setContextMenu(null);
            }}
          >
            Paste Cells Here (Ctrl+V)
          </button>
          <hr style={{ width: '100%', border: 'none', borderTop: '1px solid #e2e8f0', margin: '2px 0' }} />
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onUpdateBlock(insertTableRow(block, 'below', contextMenu.row));
              setContextMenu(null);
            }}
          >
            + Insert Row Below
          </button>
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onUpdateBlock(insertTableRowAtExactFirst(block));
              setContextMenu(null);
            }}
          >
            + Insert Row First (Top)
          </button>
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onUpdateBlock(insertTableRow(block, 'last', contextMenu.row));
              setContextMenu(null);
            }}
          >
            + Insert Row Last (Bottom)
          </button>
          <hr style={{ width: '100%', border: 'none', borderTop: '1px solid #e2e8f0', margin: '2px 0' }} />
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onUpdateBlock(insertTableColumn(block, 'left', contextMenu.col));
              setContextMenu(null);
            }}
          >
            + Insert Column Left
          </button>
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onUpdateBlock(insertTableColumn(block, 'right', contextMenu.col));
              setContextMenu(null);
            }}
          >
            + Insert Column Right
          </button>
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onUpdateBlock(insertTableColumn(block, 'first', contextMenu.col));
              setContextMenu(null);
            }}
          >
            + Insert Column First
          </button>
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onUpdateBlock(insertTableColumn(block, 'last', contextMenu.col));
              setContextMenu(null);
            }}
          >
            + Insert Column Last
          </button>
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onUpdateBlock(insertTableColumn(block, 'right', contextMenu.col, 'checkbox'));
              setContextMenu(null);
            }}
          >
            + Insert Checkbox Column (✓/✗)
          </button>
          <hr style={{ width: '100%', border: 'none', borderTop: '1px solid #e2e8f0', margin: '2px 0' }} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
            <button
              className="tool-btn"
              style={{ justifyContent: 'flex-start', fontSize: 11 }}
              disabled={contextMenu.row <= 0}
              onClick={() => {
                const res = shiftTableCell(block, contextMenu.row, contextMenu.col, 'up');
                onUpdateBlock(res.table);
                onSelectCell({ blockId: block.id, row: res.nextRow, col: res.nextCol });
                setContextMenu(null);
              }}
            >
              ↑ Cell Up
            </button>
            <button
              className="tool-btn"
              style={{ justifyContent: 'flex-start', fontSize: 11 }}
              disabled={contextMenu.row >= block.rows.length - 1}
              onClick={() => {
                const res = shiftTableCell(block, contextMenu.row, contextMenu.col, 'down');
                onUpdateBlock(res.table);
                onSelectCell({ blockId: block.id, row: res.nextRow, col: res.nextCol });
                setContextMenu(null);
              }}
            >
              ↓ Cell Down
            </button>
            <button
              className="tool-btn"
              style={{ justifyContent: 'flex-start', fontSize: 11 }}
              disabled={contextMenu.col <= 0}
              onClick={() => {
                const res = shiftTableCell(block, contextMenu.row, contextMenu.col, 'left');
                onUpdateBlock(res.table);
                onSelectCell({ blockId: block.id, row: res.nextRow, col: res.nextCol });
                setContextMenu(null);
              }}
            >
              ← Cell Left
            </button>
            <button
              className="tool-btn"
              style={{ justifyContent: 'flex-start', fontSize: 11 }}
              disabled={contextMenu.col >= colCount - 1}
              onClick={() => {
                const res = shiftTableCell(block, contextMenu.row, contextMenu.col, 'right');
                onUpdateBlock(res.table);
                onSelectCell({ blockId: block.id, row: res.nextRow, col: res.nextCol });
                setContextMenu(null);
              }}
            >
              → Cell Right
            </button>
          </div>
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onSetSwapPendingCell?.({ blockId: block.id, row: contextMenu.row, col: contextMenu.col });
              setContextMenu(null);
            }}
          >
            ⇄ Swap Cell With Another...
          </button>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
            <button
              className="tool-btn"
              style={{ justifyContent: 'flex-start', fontSize: 11 }}
              disabled={contextMenu.row <= 0}
              onClick={() => {
                const res = moveTableRow(block, contextMenu.row, 'up');
                onUpdateBlock(res.table);
                onSelectCell({ blockId: block.id, row: res.nextRow, col: contextMenu.col });
                setContextMenu(null);
              }}
            >
              ↑ Move Row
            </button>
            <button
              className="tool-btn"
              style={{ justifyContent: 'flex-start', fontSize: 11 }}
              disabled={contextMenu.row >= block.rows.length - 1}
              onClick={() => {
                const res = moveTableRow(block, contextMenu.row, 'down');
                onUpdateBlock(res.table);
                onSelectCell({ blockId: block.id, row: res.nextRow, col: contextMenu.col });
                setContextMenu(null);
              }}
            >
              ↓ Move Row
            </button>
            <button
              className="tool-btn"
              style={{ justifyContent: 'flex-start', fontSize: 11 }}
              disabled={contextMenu.col <= 0}
              onClick={() => {
                const res = moveTableColumn(block, contextMenu.col, 'left');
                onUpdateBlock(res.table);
                onSelectCell({ blockId: block.id, row: contextMenu.row, col: res.nextCol });
                setContextMenu(null);
              }}
            >
              ← Move Col
            </button>
            <button
              className="tool-btn"
              style={{ justifyContent: 'flex-start', fontSize: 11 }}
              disabled={contextMenu.col >= colCount - 1}
              onClick={() => {
                const res = moveTableColumn(block, contextMenu.col, 'right');
                onUpdateBlock(res.table);
                onSelectCell({ blockId: block.id, row: contextMenu.row, col: res.nextCol });
                setContextMenu(null);
              }}
            >
              → Move Col
            </button>
          </div>
          <hr style={{ width: '100%', border: 'none', borderTop: '1px solid #e2e8f0', margin: '2px 0' }} />
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              const c = block.rows[contextMenu.row][contextMenu.col];
              updateCell(contextMenu.row, contextMenu.col, {
                kind: c.kind === 'checkbox' ? 'text' : 'checkbox',
                align: c.kind === 'checkbox' ? 'left' : 'center',
              });
              setContextMenu(null);
            }}
          >
            Toggle Text / Checkbox Cell
          </button>
          <button
            className="tool-btn danger"
            style={{ justifyContent: 'flex-start' }}
            disabled={block.rows.length <= 1}
            onClick={() => {
              onUpdateBlock(deleteTableRow(block, contextMenu.row));
              setContextMenu(null);
            }}
          >
            Delete Row
          </button>
          <button
            className="tool-btn danger"
            style={{ justifyContent: 'flex-start' }}
            disabled={colCount <= 1}
            onClick={() => {
              onUpdateBlock(deleteTableColumn(block, contextMenu.col));
              setContextMenu(null);
            }}
          >
            Delete Column
          </button>
          <hr style={{ width: '100%', border: 'none', borderTop: '1px solid #e2e8f0', margin: '2px 0' }} />
          <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', padding: '2px 4px' }}>
            Table Heading &amp; Pagination
          </div>
          <div style={{ display: 'flex', gap: 3, alignItems: 'center', padding: '2px 4px' }}>
            <span style={{ fontSize: 11, color: '#334155' }}>Hdr Fill:</span>
            {['#1e3a5f', '#1e40af', '#0f766e', '#334155', '#7c2d12', '#e2e8f0'].map((hex) => (
              <button
                key={hex}
                type="button"
                title={`Set Table Header Row Fill (${hex})`}
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: 3,
                  border: '1px solid #94a3b8',
                  background: hex,
                  cursor: 'pointer',
                }}
                onClick={() => {
                  const textCol = hex === '#e2e8f0' ? '#0f172a' : '#ffffff';
                  const nextRows = block.rows.map((r, ri) =>
                    ri === 0 ? r.map((c) => ({ ...c, bgColor: hex, color: textCol, bold: true })) : r
                  );
                  onUpdateBlock({ ...block, hasHeaderRow: true, rows: nextRows });
                  setContextMenu(null);
                }}
              />
            ))}
          </div>
          <button
            className="tool-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              onUpdateBlock({ ...block, keepOnSinglePage: block.keepOnSinglePage === false });
              setContextMenu(null);
            }}
          >
            {block.keepOnSinglePage !== false ? '✓ Keep Complete Table on 1 Page' : '○ Allow Table Page Split'}
          </button>
        </div>
      )}
    </div>
  );
};
