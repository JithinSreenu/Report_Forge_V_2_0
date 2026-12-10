import type { TableCell } from '../types/document';
import { formatCellRef, parseCellRef } from './formulaEngine';

export interface FormulaPreset {
  name: string;
  syntax: string;
  description: string;
  template: string;
}

export const FORMULA_CATALOG: FormulaPreset[] = [
  { name: 'SUM', syntax: 'SUM(range)', description: 'Add all numeric values in a range', template: '=SUM(' },
  { name: 'AVERAGE', syntax: 'AVERAGE(range)', description: 'Calculate arithmetic mean', template: '=AVERAGE(' },
  { name: 'COUNT', syntax: 'COUNT(range)', description: 'Count cells containing numbers', template: '=COUNT(' },
  { name: 'COUNTA', syntax: 'COUNTA(range)', description: 'Count non-empty cells', template: '=COUNTA(' },
  { name: 'MIN', syntax: 'MIN(range)', description: 'Return the smallest number', template: '=MIN(' },
  { name: 'MAX', syntax: 'MAX(range)', description: 'Return the largest number', template: '=MAX(' },
  { name: 'MEDIAN', syntax: 'MEDIAN(range)', description: 'Return the middle number', template: '=MEDIAN(' },
  { name: 'PRODUCT', syntax: 'PRODUCT(range)', description: 'Multiply all numbers in a range', template: '=PRODUCT(' },
  { name: 'IF', syntax: 'IF(cond, trueVal, falseVal)', description: 'Conditional result', template: '=IF(' },
  { name: 'COUNTIF', syntax: 'COUNTIF(range, criteria)', description: 'Count cells matching criteria', template: '=COUNTIF(' },
  { name: 'SUMIF', syntax: 'SUMIF(range, criteria, sum_range)', description: 'Sum cells matching criteria', template: '=SUMIF(' },
  { name: 'ROUND', syntax: 'ROUND(number, digits)', description: 'Round to specified decimals', template: '=ROUND(' },
  { name: 'ABS', syntax: 'ABS(number)', description: 'Absolute value', template: '=ABS(' },
  { name: 'SQRT', syntax: 'SQRT(number)', description: 'Square root', template: '=SQRT(' },
  { name: 'POWER', syntax: 'POWER(base, exponent)', description: 'Raise to a power', template: '=POWER(' },
  { name: 'CHECKED', syntax: 'CHECKED(range)', description: 'Count ✓ checked boxes in range', template: '=CHECKED(' },
  { name: 'CROSSED', syntax: 'CROSSED(range)', description: 'Count ✗ crossed boxes in range', template: '=CROSSED(' },
  { name: 'PASSRATE', syntax: 'PASSRATE(range)', description: 'Percentage of ✓ over ✓+✗ boxes', template: '=PASSRATE(' },
  { name: 'CONCAT', syntax: 'CONCAT(a, b, ...)', description: 'Join text or cell values', template: '=CONCAT(' },
  { name: 'TODAY', syntax: 'TODAY()', description: "Insert today's ISO date", template: '=TODAY()' },
];

export function filterFormulaCatalog(formulaDraft: string): FormulaPreset[] {
  const trimmed = formulaDraft.trim();
  if (!trimmed.startsWith('=')) return [];
  const afterEq = trimmed.slice(1);
  // Extract trailing identifier token currently being typed
  const m = /([A-Za-z]+)$/.exec(afterEq);
  if (!m) {
    // If just '=' or ends with '(' / '+' / ',' etc., show top 6 popular presets when strictly '='
    if (afterEq.trim() === '') return FORMULA_CATALOG.slice(0, 8);
    return [];
  }
  const prefix = m[1].toUpperCase();
  return FORMULA_CATALOG.filter((f) => f.name.startsWith(prefix)).slice(0, 8);
}

/**
 * Extracts all cell coordinates currently referenced inside a formula string
 * so the table can visually highlight them (just like Excel).
 */
export function extractReferencedCellKeys(formula: string): Set<string> {
  const keys = new Set<string>();
  if (!formula.trim().startsWith('=')) return keys;

  // Match ranges like A1:B5
  const rangeRegex = /(\$?[A-Za-z]+\$?\d+):(\$?[A-Za-z]+\$?\d+)/g;
  let rm: RegExpExecArray | null;
  while ((rm = rangeRegex.exec(formula)) !== null) {
    const a = parseCellRef(rm[1]);
    const b = parseCellRef(rm[2]);
    if (a && b) {
      const r0 = Math.min(a.row, b.row);
      const r1 = Math.max(a.row, b.row);
      const c0 = Math.min(a.col, b.col);
      const c1 = Math.max(a.col, b.col);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          keys.add(`${r}:${c}`);
        }
      }
    }
  }

  // Match single refs
  const singleRegex = /\$?[A-Za-z]+\$?\d+/g;
  let sm: RegExpExecArray | null;
  while ((sm = singleRegex.exec(formula)) !== null) {
    const p = parseCellRef(sm[0]);
    if (p) keys.add(`${p.row}:${p.col}`);
  }
  return keys;
}

/**
 * Automatically detects the contiguous numeric range above (or to the left of)
 * the selected cell, just like Excel's AutoSum (Σ) button.
 */
export function detectAutoRange(rows: TableCell[][], targetRow: number, targetCol: number): string | null {
  const isNumericCell = (r: number, c: number) => {
    const cell = rows[r]?.[c];
    if (!cell || cell.kind !== 'text') return false;
    const raw = cell.raw.trim();
    if (!raw) return false;
    if (raw.startsWith('=')) return true;
    return /^[-+$₹€]?\s*[\d,]+(\.\d+)?%?$/.test(raw);
  };

  // Look upward first
  let rEnd = targetRow - 1;
  while (rEnd >= 0 && !isNumericCell(rEnd, targetCol)) {
    // stop if we hit header or non-empty text
    if (rows[rEnd]?.[targetCol]?.raw.trim()) break;
    rEnd--;
  }
  if (rEnd >= 0 && isNumericCell(rEnd, targetCol)) {
    let rStart = rEnd;
    while (rStart - 1 >= 0 && isNumericCell(rStart - 1, targetCol)) {
      rStart--;
    }
    return `${formatCellRef(targetCol, rStart)}:${formatCellRef(targetCol, rEnd)}`;
  }

  // Fallback: look leftward
  let cEnd = targetCol - 1;
  if (cEnd >= 0 && isNumericCell(targetRow, cEnd)) {
    let cStart = cEnd;
    while (cStart - 1 >= 0 && isNumericCell(targetRow, cStart - 1)) {
      cStart--;
    }
    return `${formatCellRef(cStart, targetRow)}:${formatCellRef(cEnd, targetRow)}`;
  }

  return null;
}
