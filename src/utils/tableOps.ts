import type {
  CellAlign,
  NumberFormatKind,
  RevisionHistoryBlock,
  StampBlock,
  StampPreset,
  TableBlock,
  TableCell,
  TextBoxBlock,
} from '../types/document';
import { shiftFormulaReferences, swapFormulaReferences } from './formulaEngine';

export interface CellRangeSelection {
  blockId: string;
  startRow: number;
  startCol: number;
  endRow: number;
  endCol: number;
}

export function normalizeCellRange(range: CellRangeSelection) {
  return {
    rMin: Math.min(range.startRow, range.endRow),
    rMax: Math.max(range.startRow, range.endRow),
    cMin: Math.min(range.startCol, range.endCol),
    cMax: Math.max(range.startCol, range.endCol),
  };
}

let idSeq = 1;
export function nextId(prefix = 'id'): string {
  idSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${idSeq.toString(36)}`;
}

export function createCell(overrides: Partial<TableCell> = {}): TableCell {
  return {
    id: nextId('cell'),
    kind: 'text',
    raw: '',
    checkState: 'unchecked',
    checkLabel: '',
    align: 'left',
    numberFormat: 'auto',
    ...overrides,
  };
}

export function createTextBoxBlock(overrides: Partial<TextBoxBlock> = {}): TextBoxBlock {
  return {
    id: nextId('tbx'),
    type: 'textbox',
    html: '<b>Text Box</b><br/>Double-click or click to edit text. Drag corners to resize or drag header bar to move freely.',
    align: 'left',
    widthPx: 340,
    heightPx: null,
    freePosition: false,
    offsetX: 0,
    offsetY: 0,
    borderStyle: 'solid',
    borderWidth: 1.5,
    borderColor: '#1e40af',
    borderRadius: 6,
    bgColor: '#f8fafc',
    textColor: '#0f172a',
    padding: 12,
    shadow: false,
    ...overrides,
  };
}

const STAMP_COLORS: Record<StampPreset, string> = {
  CONFIDENTIAL: '#dc2626',
  VERIFIED: '#16a34a',
  CALIBRATED: '#0284c7',
  APPROVED: '#15803d',
  'QA PASSED': '#0f766e',
  DRAFT: '#d97706',
};

export function createStampBlock(preset: StampPreset = 'VERIFIED'): StampBlock {
  const today = new Date().toISOString().slice(0, 10);
  return {
    id: nextId('stmp'),
    type: 'stamp',
    text: preset,
    subtext: `CONTROLLED · ${today}`,
    shape: 'box',
    color: STAMP_COLORS[preset] ?? '#16a34a',
    rotation: -8,
    opacity: 0.9,
    widthPx: 190,
    align: 'right',
    freePosition: false,
    offsetX: 0,
    offsetY: 0,
  };
}

export function createRevisionBlock(): RevisionHistoryBlock {
  const today = new Date().toISOString().slice(0, 10);
  return {
    id: nextId('rev'),
    type: 'revision',
    title: 'Document Revision Control & Change History',
    entries: [
      {
        id: nextId('re'),
        version: 'v1.0',
        date: today,
        author: 'QA / Engineering Team',
        summary: 'Initial controlled release',
        approvedBy: 'Authorized Signatory',
      },
    ],
  };
}

function offsetFormulaRowsForFillDown(raw: string, deltaRow: number): string {
  if (!raw.trim().startsWith('=')) return raw;
  return raw.replace(/(\$?[A-Za-z]+)(\$?)(\d+)/g, (full, colPart, rowAbs, rowStr) => {
    if (rowAbs === '$') return full;
    const nextRow = Math.max(1, parseInt(rowStr, 10) + deltaRow);
    return `${colPart}${nextRow}`;
  });
}

/**
 * Excel-style Ctrl+D Fill Down: copies the top row of `range` down through all selected rows below it,
 * shifting relative row references in formulas cleanly per row offset.
 */
export function fillDownTableColumn(table: TableBlock, range: CellRangeSelection): TableBlock {
  const { rMin, rMax, cMin, cMax } = normalizeCellRange(range);
  if (rMax <= rMin || rMin < 0 || rMax >= table.rows.length) return table;

  const nextRows = table.rows.map((r) => r.map((c) => ({ ...c })));
  for (let c = cMin; c <= cMax; c++) {
    const srcCell = nextRows[rMin]?.[c];
    if (!srcCell || srcCell.mergedInto) continue;
    for (let r = rMin + 1; r <= rMax; r++) {
      const dst = nextRows[r]?.[c];
      if (!dst || dst.mergedInto) continue;
      const delta = r - rMin;
      nextRows[r][c] = {
        ...dst,
        kind: srcCell.kind,
        checkState: srcCell.checkState,
        align: srcCell.align,
        numberFormat: srcCell.numberFormat,
        options: srcCell.options ? [...srcCell.options] : undefined,
        validation: srcCell.validation ? { ...srcCell.validation } : undefined,
        raw:
          srcCell.kind === 'checkbox'
            ? ''
            : offsetFormulaRowsForFillDown(srcCell.raw, delta),
      };
    }
  }
  return { ...table, rows: nextRows };
}

export function resolveAnchorCell(
  table: TableBlock,
  row: number,
  col: number
): { row: number; col: number } {
  const cell = table.rows[row]?.[col];
  if (cell?.mergedInto) {
    return { row: cell.mergedInto.r, col: cell.mergedInto.c };
  }
  return { row, col };
}

export function findNextVisibleCell(
  table: TableBlock,
  row: number,
  col: number,
  dir: 'up' | 'down' | 'left' | 'right'
): { row: number; col: number } | null {
  const rowCount = table.rows.length;
  const colCount = table.rows[0]?.length ?? 0;
  if (rowCount === 0 || colCount === 0) return null;

  const anchor = resolveAnchorCell(table, row, col);
  const aCell = table.rows[anchor.row]?.[anchor.col];
  const rSpan = Math.max(1, aCell?.rowSpan ?? 1);
  const cSpan = Math.max(1, aCell?.colSpan ?? 1);

  if (dir === 'right') {
    let nc = anchor.col + cSpan;
    let nr = anchor.row;
    if (nc >= colCount) {
      nr += 1;
      nc = 0;
    }
    if (nr >= rowCount) return null;
    return resolveAnchorCell(table, nr, nc);
  }
  if (dir === 'left') {
    let nc = anchor.col - 1;
    let nr = anchor.row;
    if (nc < 0) {
      nr -= 1;
      nc = colCount - 1;
    }
    if (nr < 0) return null;
    return resolveAnchorCell(table, nr, nc);
  }
  if (dir === 'down') {
    const nr = anchor.row + rSpan;
    if (nr >= rowCount) return null;
    return resolveAnchorCell(table, nr, anchor.col);
  }
  const nr = anchor.row - 1;
  if (nr < 0) return null;
  return resolveAnchorCell(table, nr, anchor.col);
}

export function mergeTableCells(
  table: TableBlock,
  range: CellRangeSelection
): TableBlock {
  const rowCount = table.rows.length;
  const colCount = table.rows[0]?.length ?? 0;
  let { rMin, rMax, cMin, cMax } = normalizeCellRange(range);
  rMin = Math.max(0, rMin);
  cMin = Math.max(0, cMin);
  rMax = Math.min(rowCount - 1, rMax);
  cMax = Math.min(colCount - 1, cMax);

  // Expand selection if it intersects any already-merged region
  let changed = true;
  while (changed) {
    changed = false;
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        const cell = table.rows[r]?.[c];
        if (!cell) continue;
        const ar = cell.mergedInto ? cell.mergedInto.r : r;
        const ac = cell.mergedInto ? cell.mergedInto.c : c;
        const anchor = table.rows[ar]?.[ac];
        const rs = Math.max(1, anchor?.rowSpan ?? 1);
        const cs = Math.max(1, anchor?.colSpan ?? 1);
        if (ar < rMin) { rMin = ar; changed = true; }
        if (ac < cMin) { cMin = ac; changed = true; }
        if (ar + rs - 1 > rMax) { rMax = ar + rs - 1; changed = true; }
        if (ac + cs - 1 > cMax) { cMax = ac + cs - 1; changed = true; }
      }
    }
  }

  const rowSpan = rMax - rMin + 1;
  const colSpan = cMax - cMin + 1;
  if (rowSpan <= 1 && colSpan <= 1) return table;

  const anchorCell = table.rows[rMin][cMin];
  // Collect non-empty raw values cleanly if anchor is empty or preserve combined label
  const collectedTexts: string[] = [];
  for (let r = rMin; r <= rMax; r++) {
    for (let c = cMin; c <= cMax; c++) {
      const val = table.rows[r][c]?.raw?.trim();
      if (val && !val.startsWith('=')) collectedTexts.push(val);
    }
  }
  const mergedRaw = anchorCell.raw.trim()
    ? anchorCell.raw
    : collectedTexts.join(' ');

  const nextRows = table.rows.map((row, r) =>
    row.map((cell, c) => {
      if (r < rMin || r > rMax || c < cMin || c > cMax) return cell;
      if (r === rMin && c === cMin) {
        return {
          ...cell,
          raw: mergedRaw,
          colSpan,
          rowSpan,
          mergedInto: undefined,
        };
      }
      return {
        ...cell,
        kind: 'text' as const,
        raw: '',
        colSpan: undefined,
        rowSpan: undefined,
        mergedInto: { r: rMin, c: cMin },
      };
    })
  );

  return { ...table, rows: nextRows };
}

export function splitTableCell(
  table: TableBlock,
  row: number,
  col: number
): TableBlock {
  const anchor = resolveAnchorCell(table, row, col);
  const aCell = table.rows[anchor.row]?.[anchor.col];
  if (!aCell) return table;

  const rSpan = Math.max(1, aCell.rowSpan ?? 1);
  const cSpan = Math.max(1, aCell.colSpan ?? 1);

  if (rSpan > 1 || cSpan > 1) {
    // Unmerge merged block back into individual cells
    const nextRows = table.rows.map((r, rIdx) =>
      r.map((cell, cIdx) => {
        if (
          rIdx >= anchor.row &&
          rIdx < anchor.row + rSpan &&
          cIdx >= anchor.col &&
          cIdx < anchor.col + cSpan
        ) {
          return {
            ...cell,
            colSpan: undefined,
            rowSpan: undefined,
            mergedInto: undefined,
          };
        }
        return cell;
      })
    );
    return { ...table, rows: nextRows };
  }

  // If already a single 1x1 cell, split horizontally into 2 columns (merging rows above/below in that col!)
  const colCount = table.rows[0]?.length ?? 1;
  const insertAt = anchor.col + 1;
  const nextRows = table.rows.map((r, rIdx) => {
    const shifted = r.map((cell) => ({
      ...cell,
      raw: shiftFormulaReferences(cell.raw, 'col', insertAt, 1),
    }));
    if (rIdx === anchor.row) {
      shifted.splice(insertAt, 0, createCell({ align: aCell.align }));
    } else {
      // Absorb the new cell into the adjacent cell on other rows OR keep clean column cell
      shifted.splice(insertAt, 0, createCell({ align: r[anchor.col]?.align ?? 'left' }));
    }
    return shifted;
  });

  const oldWidths =
    table.colWidths.length === colCount
      ? [...table.colWidths]
      : Array(colCount).fill(100 / Math.max(1, colCount));
  const half = Number((oldWidths[anchor.col] / 2).toFixed(2));
  oldWidths[anchor.col] = half;
  oldWidths.splice(insertAt, 0, half);

  return { ...table, colWidths: oldWidths, rows: nextRows };
}

export function createTableBlock(
  rowCount = 4,
  colCount = 4,
  options: {
    caption?: string;
    hasHeaderRow?: boolean;
    headers?: string[];
    checkboxCols?: number[];
  } = {}
): TableBlock {
  const hasHeaderRow = options.hasHeaderRow ?? true;
  const rows: TableCell[][] = [];

  for (let r = 0; r < rowCount; r++) {
    const row: TableCell[] = [];
    for (let c = 0; c < colCount; c++) {
      const isHeader = hasHeaderRow && r === 0;
      const isCheckbox = !isHeader && options.checkboxCols?.includes(c);
      row.push(
        createCell({
          kind: isCheckbox ? 'checkbox' : 'text',
          raw: isHeader ? options.headers?.[c] ?? `Column ${c + 1}` : '',
          align: isCheckbox ? 'center' : isHeader ? 'left' : 'left',
          bold: isHeader,
        })
      );
    }
    rows.push(row);
  }

  const equalW = Number((100 / colCount).toFixed(2));
  const colWidths = Array.from({ length: colCount }, () => equalW);

  return {
    id: nextId('tbl'),
    type: 'table',
    caption: options.caption ?? '',
    hasHeaderRow,
    striped: true,
    showGridLines: true,
    colWidths,
    rows,
  };
}

export function insertTableRow(
  table: TableBlock,
  position: 'first' | 'last' | 'above' | 'below',
  refRowIndex = 0
): TableBlock {
  const colCount = table.rows[0]?.length ?? 1;
  let insertAt: number;
  if (position === 'first') {
    insertAt = table.hasHeaderRow && table.rows.length > 0 ? 1 : 0;
  } else if (position === 'last') {
    insertAt = table.rows.length;
  } else if (position === 'above') {
    insertAt = Math.max(0, refRowIndex);
  } else {
    insertAt = Math.min(table.rows.length, refRowIndex + 1);
  }

  // Inherit column kind (checkbox vs text) & align from template row if available
  const templateRow = table.rows[Math.min(Math.max(insertAt - 1, table.hasHeaderRow ? 1 : 0), table.rows.length - 1)];
  const newRow: TableCell[] = Array.from({ length: colCount }, (_, c) => {
    const tmpl = templateRow?.[c];
    const inheritCheckbox = tmpl?.kind === 'checkbox' && !(table.hasHeaderRow && insertAt === 0);
    return createCell({
      kind: inheritCheckbox ? 'checkbox' : 'text',
      align: tmpl?.align ?? ('left' as CellAlign),
      numberFormat: (tmpl?.numberFormat ?? 'auto') as NumberFormatKind,
      bold: table.hasHeaderRow && insertAt === 0,
    });
  });

  const updatedRows = table.rows.map((row) =>
    row.map((cell) => ({
      ...cell,
      raw: shiftFormulaReferences(cell.raw, 'row', insertAt, 1),
    }))
  );
  updatedRows.splice(insertAt, 0, newRow);

  const nextRowHeights = table.rowHeights ? [...table.rowHeights] : undefined;
  if (nextRowHeights) nextRowHeights.splice(insertAt, 0, null);

  return { ...table, rowHeights: nextRowHeights, rows: updatedRows };
}

export function insertTableRowAtExactFirst(table: TableBlock): TableBlock {
  // Explicitly inserts at row index 0 (even above header if requested, or row 0)
  const colCount = table.rows[0]?.length ?? 1;
  const newRow = Array.from({ length: colCount }, () => createCell());
  const updatedRows = table.rows.map((row) =>
    row.map((cell) => ({
      ...cell,
      raw: shiftFormulaReferences(cell.raw, 'row', 0, 1),
    }))
  );
  updatedRows.unshift(newRow);
  const nextRowHeights = table.rowHeights ? [null, ...table.rowHeights] : undefined;
  return { ...table, rowHeights: nextRowHeights, rows: updatedRows };
}

export function deleteTableRow(table: TableBlock, rowIndex: number): TableBlock {
  if (table.rows.length <= 1) return table;
  const filtered = table.rows.filter((_, idx) => idx !== rowIndex);
  const updatedRows = filtered.map((row) =>
    row.map((cell) => ({
      ...cell,
      raw: shiftFormulaReferences(cell.raw, 'row', rowIndex, -1),
    }))
  );
  const nextRowHeights = table.rowHeights
    ? table.rowHeights.filter((_, idx) => idx !== rowIndex)
    : undefined;
  return { ...table, rowHeights: nextRowHeights, rows: updatedRows };
}

export function insertTableColumn(
  table: TableBlock,
  position: 'first' | 'last' | 'left' | 'right',
  refColIndex = 0,
  kind: 'text' | 'checkbox' = 'text'
): TableBlock {
  const colCount = table.rows[0]?.length ?? 0;
  let insertAt: number;
  if (position === 'first') insertAt = 0;
  else if (position === 'last') insertAt = colCount;
  else if (position === 'left') insertAt = Math.max(0, refColIndex);
  else insertAt = Math.min(colCount, refColIndex + 1);

  const updatedRows = table.rows.map((row, rIdx) => {
    const isHeader = table.hasHeaderRow && rIdx === 0;
    const shifted = row.map((cell) => ({
      ...cell,
      raw: shiftFormulaReferences(cell.raw, 'col', insertAt, 1),
    }));
    const newCell = createCell({
      kind: isHeader ? 'text' : kind,
      raw: isHeader ? (kind === 'checkbox' ? 'Status' : `Column ${colCount + 1}`) : '',
      align: kind === 'checkbox' ? 'center' : 'left',
      bold: isHeader,
    });
    shifted.splice(insertAt, 0, newCell);
    return shifted;
  });

  // Rebalance column widths gracefully
  const oldWidths = table.colWidths.length === colCount ? [...table.colWidths] : Array(colCount).fill(100 / Math.max(1, colCount));
  const newColWidth = Math.max(10, Math.min(25, 100 / (colCount + 1)));
  const scale = (100 - newColWidth) / oldWidths.reduce((a, b) => a + b, 0);
  const nextWidths = oldWidths.map((w) => Number((w * scale).toFixed(2)));
  nextWidths.splice(insertAt, 0, Number(newColWidth.toFixed(2)));

  return {
    ...table,
    colWidths: nextWidths,
    rows: updatedRows,
  };
}

export function deleteTableColumn(table: TableBlock, colIndex: number): TableBlock {
  const colCount = table.rows[0]?.length ?? 0;
  if (colCount <= 1) return table;

  const updatedRows = table.rows.map((row) =>
    row
      .filter((_, cIdx) => cIdx !== colIndex)
      .map((cell) => ({
        ...cell,
        raw: shiftFormulaReferences(cell.raw, 'col', colIndex, -1),
      }))
  );

  const remainingWidths = table.colWidths.filter((_, idx) => idx !== colIndex);
  const sum = remainingWidths.reduce((a, b) => a + b, 0) || 100;
  const normalized = remainingWidths.map((w) => Number(((w / sum) * 100).toFixed(2)));

  return {
    ...table,
    colWidths: normalized,
    rows: updatedRows,
  };
}

export function swapTableCells(
  table: TableBlock,
  r1: number,
  c1: number,
  r2: number,
  c2: number
): TableBlock {
  const rowCount = table.rows.length;
  const colCount = table.rows[0]?.length ?? 0;
  if (
    r1 < 0 || r1 >= rowCount || c1 < 0 || c1 >= colCount ||
    r2 < 0 || r2 >= rowCount || c2 < 0 || c2 >= colCount ||
    (r1 === r2 && c1 === c2)
  ) {
    return table;
  }

  const cellA = table.rows[r1][c1];
  const cellB = table.rows[r2][c2];
  const nextRows = table.rows.map((row, rIdx) =>
    row.map((cell, cIdx) => {
      if (rIdx === r1 && cIdx === c1) return { ...cellB };
      if (rIdx === r2 && cIdx === c2) return { ...cellA };
      return cell;
    })
  );
  return { ...table, rows: nextRows };
}

export function shiftTableCell(
  table: TableBlock,
  rowIndex: number,
  colIndex: number,
  dir: 'up' | 'down' | 'left' | 'right'
): { table: TableBlock; nextRow: number; nextCol: number } {
  const dr = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
  const dc = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
  const targetR = rowIndex + dr;
  const targetC = colIndex + dc;
  const updated = swapTableCells(table, rowIndex, colIndex, targetR, targetC);
  if (updated === table) {
    return { table, nextRow: rowIndex, nextCol: colIndex };
  }
  return { table: updated, nextRow: targetR, nextCol: targetC };
}

export function moveTableRow(
  table: TableBlock,
  rowIndex: number,
  dir: 'up' | 'down'
): { table: TableBlock; nextRow: number } {
  const target = rowIndex + (dir === 'up' ? -1 : 1);
  if (target < 0 || target >= table.rows.length) {
    return { table, nextRow: rowIndex };
  }

  const swappedRows = [...table.rows];
  const tmp = swappedRows[rowIndex];
  swappedRows[rowIndex] = swappedRows[target];
  swappedRows[target] = tmp;

  const updatedRows = swappedRows.map((row) =>
    row.map((cell) => ({
      ...cell,
      raw: swapFormulaReferences(cell.raw, 'row', rowIndex, target),
    }))
  );

  return { table: { ...table, rows: updatedRows }, nextRow: target };
}

export function moveTableColumn(
  table: TableBlock,
  colIndex: number,
  dir: 'left' | 'right'
): { table: TableBlock; nextCol: number } {
  const colCount = table.rows[0]?.length ?? 0;
  const target = colIndex + (dir === 'left' ? -1 : 1);
  if (target < 0 || target >= colCount) {
    return { table, nextCol: colIndex };
  }

  const updatedRows = table.rows.map((row) => {
    const copy = [...row];
    const tmp = copy[colIndex];
    copy[colIndex] = copy[target];
    copy[target] = tmp;
    return copy.map((cell) => ({
      ...cell,
      raw: swapFormulaReferences(cell.raw, 'col', colIndex, target),
    }));
  });

  const nextWidths = [...table.colWidths];
  if (nextWidths.length === colCount) {
    const tmpW = nextWidths[colIndex];
    nextWidths[colIndex] = nextWidths[target];
    nextWidths[target] = tmpW;
  }

  return {
    table: { ...table, colWidths: nextWidths, rows: updatedRows },
    nextCol: target,
  };
}

/**
 * Returns the number of rows belonging to the table header (respects explicit headerRowCount
 * and automatically expands to include any merged rowSpan starting inside row 0 / header rows).
 */
export function getEffectiveHeaderRowCount(table: TableBlock): number {
  if (!table.hasHeaderRow || table.rows.length === 0) return 0;
  let end = Math.max(1, Math.min(table.rows.length, table.headerRowCount ?? 1));
  for (let r = 0; r < end && r < table.rows.length; r++) {
    for (const cell of table.rows[r]) {
      if (cell.rowSpan && cell.rowSpan > 1) {
        end = Math.min(table.rows.length, Math.max(end, r + cell.rowSpan));
      }
    }
  }
  return end;
}

/**
 * Splits a multi-row TableBlock at a merge-safe row boundary into two independent TableBlocks
 * preserving colSpan, rowSpan, mergedInto references, colWidths, and multi-row merged headings.
 */
export function splitTableBlockIntoTwo(
  table: TableBlock,
  splitAtRowIndex: number,
  options?: { repeatHeader?: boolean }
): [TableBlock, TableBlock] | null {
  const hdrCount = getEffectiveHeaderRowCount(table);
  const repeatHeader = options?.repeatHeader ?? table.repeatHeaderOnSplit !== false;
  const minDataRow = hdrCount + 1;
  if (table.rows.length <= minDataRow) return null;

  // Snap split point cleanly past any rowSpan crossing it
  let safeSplit = Math.max(minDataRow, Math.min(table.rows.length - 1, splitAtRowIndex));
  let expanded = true;
  while (expanded && safeSplit < table.rows.length) {
    expanded = false;
    for (let r = 0; r < safeSplit; r++) {
      for (const cell of table.rows[r]) {
        const rs = cell.rowSpan ?? 1;
        if (rs > 1 && r + rs > safeSplit) {
          safeSplit = Math.min(table.rows.length, r + rs);
          expanded = true;
        }
      }
    }
  }
  if (safeSplit >= table.rows.length) return null;

  const cloneSliceRows = (sliceRows: TableCell[][], rowOffsetInSource: number, rowShiftInDest: number): TableCell[][] =>
    sliceRows.map((row) =>
      row.map((cell) => {
        if (cell.mergedInto) {
          const newR = cell.mergedInto.r - rowOffsetInSource + rowShiftInDest;
          if (newR >= 0) {
            return { ...cell, id: nextId('cell'), mergedInto: { r: newR, c: cell.mergedInto.c } };
          }
          return { ...cell, id: nextId('cell'), mergedInto: undefined };
        }
        return { ...cell, id: nextId('cell') };
      })
    );

  const topRows = cloneSliceRows(table.rows.slice(0, safeSplit), 0, 0);
  const headerSlice = repeatHeader && hdrCount > 0 ? cloneSliceRows(table.rows.slice(0, hdrCount), 0, 0) : [];
  const tailBodyRows = cloneSliceRows(table.rows.slice(safeSplit), safeSplit, headerSlice.length);
  const bottomRows = [...headerSlice, ...tailBodyRows];

  const part1: TableBlock = {
    ...table,
    splitPartOffsets: undefined,
    headerRowCount: hdrCount > 1 ? hdrCount : table.headerRowCount,
    rows: topRows,
  };

  const part2: TableBlock = {
    ...table,
    id: nextId('tbl'),
    caption: table.caption ? `${table.caption} (Cont.)` : '',
    hasHeaderRow: repeatHeader ? table.hasHeaderRow : false,
    headerRowCount: repeatHeader && hdrCount > 1 ? hdrCount : undefined,
    repeatHeaderOnSplit: repeatHeader,
    splitPartOffsets: undefined,
    freePosition: Boolean(table.splitPartOffsets?.[safeSplit]),
    offsetX: table.splitPartOffsets?.[safeSplit]?.x ?? 0,
    offsetY: table.splitPartOffsets?.[safeSplit]?.y ?? 0,
    rows: bottomRows,
  };

  return [part1, part2];
}

/**
 * Returns true if the given 0-based rowIndex is designated as a Heading row
 * (supports explicit arbitrary `headerRowIndices` as well as standard leading `headerRowCount`).
 */
export function isTableHeaderRow(table: TableBlock, rowIndex: number): boolean {
  if (table.headerRowIndices && table.headerRowIndices.length > 0) {
    return table.headerRowIndices.includes(rowIndex);
  }
  if (!table.hasHeaderRow) return false;
  return rowIndex < Math.max(1, getEffectiveHeaderRowCount(table));
}

/**
 * Toggles any row index as a Heading row (supports choosing any row or multiple rows as heading).
 */
export function toggleTableHeaderRow(table: TableBlock, rowIndex: number): TableBlock {
  if (rowIndex < 0 || rowIndex >= table.rows.length) return table;
  const currentSet = new Set<number>(
    table.headerRowIndices && table.headerRowIndices.length > 0
      ? table.headerRowIndices
      : table.hasHeaderRow
      ? Array.from({ length: Math.max(1, getEffectiveHeaderRowCount(table)) }, (_, i) => i)
      : []
  );
  if (currentSet.has(rowIndex)) currentSet.delete(rowIndex);
  else currentSet.add(rowIndex);
  const nextIndices = Array.from(currentSet).sort((a, b) => a - b);
  return {
    ...table,
    hasHeaderRow: nextIndices.length > 0,
    headerRowIndices: nextIndices.length > 0 ? nextIndices : undefined,
    headerRowCount: nextIndices.includes(0) ? nextIndices.filter((v, idx) => v === idx).length || 1 : undefined,
  };
}

/**
 * Moves the chosen row to row 0 (first row) and marks it as the table's Heading row,
 * keeping formula references and per-row colors consistent.
 */
export function promoteRowToFirstHeading(table: TableBlock, rowIndex: number): TableBlock {
  if (rowIndex <= 0 || rowIndex >= table.rows.length) {
    return {
      ...table,
      hasHeaderRow: true,
      headerRowIndices: table.headerRowIndices ? Array.from(new Set([0, ...table.headerRowIndices])).sort((a, b) => a - b) : [0],
    };
  }
  let working: TableBlock = { ...table };
  let cur = rowIndex;
  while (cur > 0) {
    const moved = moveTableRow(working, cur, 'up');
    working = moved.table;
    cur = moved.nextRow;
  }
  return {
    ...working,
    hasHeaderRow: true,
    headerRowCount: 1,
    headerRowIndices: [0],
  };
}

/**
 * Combines two tables into one unified TableBlock:
 * - Handles differing column counts by padding narrower rows cleanly & normalizing colWidths.
 * - Remaps Excel formulas in Table B for their new row positions.
 * - mode: 'single-heading' -> combines under Table A's heading (dropping duplicate Table B header row).
 * - mode: 'keep-both-headings' -> keeps both heading rows (and optional Table B sub-caption banner).
 */
export function combineTwoTables(
  tableA: TableBlock,
  tableB: TableBlock,
  options: {
    mode: 'single-heading' | 'keep-both-headings';
    caption?: string;
    includeSubCaptionRow?: boolean;
  }
): TableBlock {
  const colsA = tableA.rows[0]?.length ?? 1;
  const colsB = tableB.rows[0]?.length ?? 1;
  const targetCols = Math.max(colsA, colsB, 1);

  const shiftByDelta = (raw: string, delta: number): string => {
    let cur = raw;
    const step: 1 | -1 = delta > 0 ? 1 : -1;
    for (let i = 0; i < Math.abs(delta); i++) {
      cur = shiftFormulaReferences(cur, 'row', 0, step);
    }
    return cur;
  };

  const padRow = (row: TableCell[], rowShift: number, formulaRowShift: number): TableCell[] => {
    const cloned: TableCell[] = row.map((cell) => {
      const nextRaw =
        formulaRowShift !== 0 && cell.raw?.trim().startsWith('=')
          ? shiftByDelta(cell.raw, formulaRowShift)
          : cell.raw;
      return {
        ...cell,
        id: nextId('cell'),
        raw: nextRaw,
        mergedInto: cell.mergedInto
          ? { r: cell.mergedInto.r + rowShift, c: cell.mergedInto.c }
          : undefined,
      };
    });
    while (cloned.length < targetCols) {
      cloned.push(createCell());
    }
    return cloned;
  };

  const hdrA = new Set<number>(
    tableA.headerRowIndices && tableA.headerRowIndices.length > 0
      ? tableA.headerRowIndices
      : tableA.hasHeaderRow
      ? Array.from({ length: Math.max(1, getEffectiveHeaderRowCount(tableA)) }, (_, i) => i)
      : []
  );

  const rowsA = tableA.rows.map((row) => padRow(row, 0, 0));

  const hdrCountB = getEffectiveHeaderRowCount(tableB);
  const startB = options.mode === 'single-heading' && tableB.hasHeaderRow ? Math.min(tableB.rows.length, hdrCountB) : 0;

  const combinedRows: TableCell[][] = [...rowsA];
  const combinedHeaderIndices = new Set<number>(hdrA);
  const combinedRowBg: Record<number, string> = { ...(tableA.rowBgColors ?? {}) };
  const combinedRowText: Record<number, string> = { ...(tableA.rowTextColors ?? {}) };

  if (options.mode === 'keep-both-headings' && options.includeSubCaptionRow && tableB.caption.trim()) {
    const bannerIdx = combinedRows.length;
    const bannerRow: TableCell[] = [
      createCell({
        raw: tableB.caption.trim(),
        bold: true,
        align: 'left',
        colSpan: targetCols,
        bgColor: tableB.headerBgColor || tableA.headerBgColor || '#334155',
        color: tableB.headerTextColor || tableA.headerTextColor || '#ffffff',
      }),
    ];
    for (let c = 1; c < targetCols; c++) {
      bannerRow.push(createCell({ mergedInto: { r: bannerIdx, c: 0 } }));
    }
    combinedRows.push(bannerRow);
    combinedHeaderIndices.add(bannerIdx);
  }

  const destStartB = combinedRows.length;
  const formulaRowShiftB = destStartB - startB;
  const hdrBSet = new Set<number>(
    tableB.headerRowIndices && tableB.headerRowIndices.length > 0
      ? tableB.headerRowIndices
      : tableB.hasHeaderRow
      ? Array.from({ length: Math.max(1, hdrCountB) }, (_, i) => i)
      : []
  );

  for (let r = startB; r < tableB.rows.length; r++) {
    const destR = combinedRows.length;
    const rowShift = destStartB - startB;
    const clonedRow = padRow(tableB.rows[r], rowShift, formulaRowShiftB);
    combinedRows.push(clonedRow);
    if (options.mode === 'keep-both-headings' && hdrBSet.has(r)) {
      combinedHeaderIndices.add(destR);
      if (tableB.headerBgColor) combinedRowBg[destR] = tableB.headerBgColor;
      if (tableB.headerTextColor) combinedRowText[destR] = tableB.headerTextColor;
    } else if (tableB.rowBgColors?.[r]) {
      combinedRowBg[destR] = tableB.rowBgColors[r];
    }
    if (tableB.rowTextColors?.[r]) {
      combinedRowText[destR] = tableB.rowTextColors[r];
    }
  }

  const colWidths =
    colsA >= colsB && tableA.colWidths.length === targetCols
      ? [...tableA.colWidths]
      : colsB > colsA && tableB.colWidths.length === targetCols
      ? [...tableB.colWidths]
      : Array.from({ length: targetCols }, () => Number((100 / targetCols).toFixed(2)));

  const sortedHdrs = Array.from(combinedHeaderIndices).sort((a, b) => a - b);
  const nextCaption =
    options.caption !== undefined
      ? options.caption
      : options.mode === 'single-heading'
      ? tableA.caption || tableB.caption
      : [tableA.caption, tableB.caption].filter(Boolean).join(' & ');

  return {
    ...tableA,
    caption: nextCaption,
    hasHeaderRow: sortedHdrs.length > 0,
    headerRowCount: sortedHdrs.includes(0) ? sortedHdrs.filter((v, idx) => v === idx).length || 1 : undefined,
    headerRowIndices: sortedHdrs.length > 0 ? sortedHdrs : undefined,
    rowBgColors: Object.keys(combinedRowBg).length > 0 ? combinedRowBg : undefined,
    rowTextColors: Object.keys(combinedRowText).length > 0 ? combinedRowText : undefined,
    colWidths,
    rowHeights: undefined,
    splitPartOffsets: undefined,
    rows: combinedRows,
  };
}
