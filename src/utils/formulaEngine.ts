import type { CellValidationRule, EvaluatedCell, NumberFormatKind, TableBlock, TableCell } from '../types/document';

export function colIndexToLabel(index: number): string {
  let n = index;
  let label = '';
  while (n >= 0) {
    label = String.fromCharCode((n % 26) + 65) + label;
    n = Math.floor(n / 26) - 1;
  }
  return label;
}

export function labelToColIndex(label: string): number {
  const upper = label.toUpperCase();
  let result = 0;
  for (let i = 0; i < upper.length; i++) {
    const code = upper.charCodeAt(i);
    if (code < 65 || code > 90) return -1;
    result = result * 26 + (code - 64);
  }
  return result - 1;
}

export interface CellCoord {
  col: number;
  row: number;
  absCol?: boolean;
  absRow?: boolean;
}

export function parseCellRef(ref: string): CellCoord | null {
  const m = /^\$?([A-Za-z]+)\$?(\d+)$/.exec(ref.trim());
  if (!m) return null;
  const col = labelToColIndex(m[1]);
  const row = parseInt(m[2], 10) - 1;
  if (col < 0 || row < 0) return null;
  return {
    col,
    row,
    absCol: ref.trim().startsWith('$'),
    absRow: /\$(\d+)$/.test(ref.trim()),
  };
}

export function formatCellRef(col: number, row: number): string {
  return `${colIndexToLabel(col)}${row + 1}`;
}

type Scalar = number | string | boolean | null;

type Token =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'ident'; value: string }
  | { type: 'cell'; value: string; tableNum?: number }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' }
  | { type: 'colon' }
  | { type: 'percent' };

class FormulaError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'colon' });
      i++;
      continue;
    }
    if (ch === '%') {
      tokens.push({ type: 'percent' });
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let str = '';
      while (i < expr.length && expr[i] !== quote) {
        str += expr[i];
        i++;
      }
      if (i >= expr.length) throw new FormulaError('#ERROR!');
      i++; // closing quote
      tokens.push({ type: 'string', value: str });
      continue;
    }
    // Multi-char operators
    const two = expr.slice(i, i + 2);
    if (two === '<=' || two === '>=' || two === '<>' || two === '!=') {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if ('+-*/^=<>'.includes(ch) || ch === '&') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    // Number
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(expr[i + 1] ?? ''))) {
      let numStr = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        numStr += expr[i];
        i++;
      }
      const val = Number(numStr);
      if (Number.isNaN(val)) throw new FormulaError('#VALUE!');
      tokens.push({ type: 'number', value: val });
      continue;
    }
    // Cell ref, cross-table ref (T1.D6 / Table1!D6), or identifier ($A$1, A1, SUM, TRUE, FALSE)
    if (/[A-Za-z_$]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[A-Za-z0-9_$]/.test(expr[i])) {
        ident += expr[i];
        i++;
      }
      const tblPrefixMatch = /^T(?:ABLE)?(\d+)$/i.exec(ident);
      if (tblPrefixMatch && (expr[i] === '.' || expr[i] === '!') && /[A-Za-z$]/.test(expr[i + 1] ?? '')) {
        i++;
        let cellPart = '';
        while (i < expr.length && /[A-Za-z0-9_$]/.test(expr[i])) {
          cellPart += expr[i];
          i++;
        }
        if (/^\$?[A-Za-z]+\$?\d+$/.test(cellPart)) {
          tokens.push({ type: 'cell', value: cellPart, tableNum: parseInt(tblPrefixMatch[1], 10) });
          continue;
        }
        throw new FormulaError('#REF!');
      }
      if (/^\$?[A-Za-z]+\$?\d+$/.test(ident)) {
        tokens.push({ type: 'cell', value: ident });
      } else {
        tokens.push({ type: 'ident', value: ident.toUpperCase() });
      }
      continue;
    }
    throw new FormulaError('#ERROR!');
  }
  return tokens;
}

function toNumber(v: Scalar): number {
  if (v === null || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const cleaned = v.replace(/[$,₹€%\s,]/g, '');
  if (cleaned === '') return 0;
  const n = Number(cleaned);
  if (Number.isNaN(n)) throw new FormulaError('#VALUE!');
  return n;
}

function toNumericIfPossible(v: Scalar): number | null {
  if (v === null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return null;
  const cleaned = v.replace(/[$,₹€\s,]/g, '');
  if (cleaned === '') return null;
  if (cleaned.endsWith('%')) {
    const n = Number(cleaned.slice(0, -1));
    return Number.isFinite(n) ? n / 100 : null;
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function toBool(v: Scalar): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (v === null || v === '') return false;
  const upper = v.trim().toUpperCase();
  if (upper === 'TRUE') return true;
  if (upper === 'FALSE') return false;
  return Boolean(v);
}

function compareScalars(a: Scalar, b: Scalar): number {
  const na = toNumericIfPossible(a);
  const nb = toNumericIfPossible(b);
  if (na !== null && nb !== null) {
    return na < nb ? -1 : na > nb ? 1 : 0;
  }
  const sa = String(a ?? '').toLowerCase();
  const sb = String(b ?? '').toLowerCase();
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function matchesCriteria(val: Scalar, cellMeta: TableCell | undefined, criteria: Scalar): boolean {
  if (cellMeta?.kind === 'checkbox') {
    const sym =
      cellMeta.checkState === 'checked'
        ? '✓'
        : cellMeta.checkState === 'crossed'
        ? '✗'
        : '';
    const cStr = String(criteria ?? '').trim().toLowerCase();
    if (cStr === '✓' || cStr === 'check' || cStr === 'checked' || cStr === 'true' || cStr === 'pass') {
      return cellMeta.checkState === 'checked';
    }
    if (cStr === '✗' || cStr === 'cross' || cStr === 'crossed' || cStr === 'false' || cStr === 'fail') {
      return cellMeta.checkState === 'crossed';
    }
    if (cStr === '' || cStr === 'unchecked') {
      return cellMeta.checkState === 'unchecked';
    }
    return sym === String(criteria ?? '');
  }

  const cStr = String(criteria ?? '').trim();
  const opMatch = /^(<=|>=|<>|!=|<|>|=)(.*)$/.exec(cStr);
  if (opMatch) {
    const op = opMatch[1];
    const rhsRaw = opMatch[2].trim();
    const rhsNum = Number(rhsRaw);
    const rhs: Scalar = rhsRaw !== '' && !Number.isNaN(rhsNum) ? rhsNum : rhsRaw;
    const cmp = compareScalars(val, rhs);
    switch (op) {
      case '<': return cmp < 0;
      case '>': return cmp > 0;
      case '<=': return cmp <= 0;
      case '>=': return cmp >= 0;
      case '<>':
      case '!=': return cmp !== 0;
      case '=': return cmp === 0;
    }
  }
  return compareScalars(val, criteria) === 0;
}

export function formatNumberOutput(val: Scalar, format: NumberFormatKind = 'auto'): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'string') return val;
  if (!Number.isFinite(val)) return '#NUM!';

  switch (format) {
    case 'integer':
      return Math.round(val).toLocaleString('en-US');
    case 'number':
      return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case 'currency-usd':
      return val.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case 'currency-inr':
      return val.toLocaleString('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case 'currency-eur':
      return val.toLocaleString('en-IE', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case 'percent':
      return `${(val * 100).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`;
    case 'auto':
    default: {
      if (Number.isInteger(val)) return val.toString();
      const rounded = Math.round(val * 1e6) / 1e6;
      return rounded.toString();
    }
  }
}

export function evaluateCellValidation(
  ev: EvaluatedCell | undefined,
  rule: CellValidationRule | undefined
): 'pass' | 'fail' | null {
  if (!rule || !ev || ev.error) return null;
  if (rule.mode === 'range') {
    const n = toNumericIfPossible(ev.value);
    if (n === null) return null;
    if (rule.min !== undefined && Number.isFinite(rule.min) && n < rule.min) return 'fail';
    if (rule.max !== undefined && Number.isFinite(rule.max) && n > rule.max) return 'fail';
    if (rule.min !== undefined || rule.max !== undefined) return 'pass';
    return null;
  }
  const txt = String(ev.display || ev.value || '').trim().toLowerCase();
  if (!txt) return null;
  const passList = (rule.passText ?? 'pass,ok,yes,✓')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const failList = (rule.failText ?? 'fail,no,error,✗')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (failList.includes(txt)) return 'fail';
  if (passList.includes(txt)) return 'pass';
  return null;
}

export function evaluateTable(
  rows: TableCell[][],
  externalTables: TableBlock[] = [],
  _tableStack: Set<number> = new Set()
): EvaluatedCell[][] {
  const rowCount = rows.length;
  const colCount = rows[0]?.length ?? 0;

  const memo = new Map<string, { value: Scalar; error?: string }>();
  const visiting = new Set<string>();
  const extCache = new Map<number, EvaluatedCell[][]>();

  function getExternalEvaluated(tableNum: number): EvaluatedCell[][] {
    if (_tableStack.has(tableNum)) throw new FormulaError('#CYCLE!');
    const cached = extCache.get(tableNum);
    if (cached) return cached;
    const tbl = externalTables[tableNum - 1];
    if (!tbl) throw new FormulaError('#REF!');
    const nextStack = new Set(_tableStack);
    nextStack.add(tableNum);
    const res = evaluateTable(tbl.rows, externalTables, nextStack);
    extCache.set(tableNum, res);
    return res;
  }

  function getCellMeta(r: number, c: number, tableNum?: number): TableCell | undefined {
    const targetRows = tableNum ? externalTables[tableNum - 1]?.rows : rows;
    return targetRows?.[r]?.[c];
  }

  function getCellScalar(r: number, c: number, tableNum?: number): Scalar {
    if (tableNum !== undefined) {
      const extEv = getExternalEvaluated(tableNum);
      const cellEv = extEv[r]?.[c];
      if (!cellEv) throw new FormulaError('#REF!');
      if (cellEv.error) throw new FormulaError(cellEv.error);
      return cellEv.value;
    }
    const res = evalCell(r, c);
    if (res.error) throw new FormulaError(res.error);
    return res.value;
  }

  function getRangeCoords(
    startRef: string,
    endRef: string,
    startTableNum?: number,
    endTableNum?: number
  ): { r: number; c: number; tableNum?: number }[] {
    const tableNum = startTableNum ?? endTableNum;
    const targetRows = tableNum ? externalTables[tableNum - 1]?.rows : rows;
    if (!targetRows) throw new FormulaError('#REF!');
    const tRowCount = targetRows.length;
    const tColCount = targetRows[0]?.length ?? 0;

    const a = parseCellRef(startRef);
    const b = parseCellRef(endRef);
    if (!a || !b) throw new FormulaError('#REF!');
    const rMin = Math.min(a.row, b.row);
    const rMax = Math.max(a.row, b.row);
    const cMin = Math.min(a.col, b.col);
    const cMax = Math.max(a.col, b.col);
    if (rMax >= tRowCount || cMax >= tColCount) throw new FormulaError('#REF!');
    const coords: { r: number; c: number; tableNum?: number }[] = [];
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        coords.push({ r, c, tableNum });
      }
    }
    return coords;
  }

  function evalCell(r: number, c: number): { value: Scalar; error?: string } {
    if (r < 0 || r >= rowCount || c < 0 || c >= colCount) {
      return { value: null, error: '#REF!' };
    }
    const key = `${r}:${c}`;
    const cached = memo.get(key);
    if (cached) return cached;
    if (visiting.has(key)) return { value: null, error: '#CYCLE!' };

    visiting.add(key);
    const cell = rows[r][c];
    let result: { value: Scalar; error?: string };

    if (cell.mergedInto) {
      result = { value: null };
    } else if (cell.kind === 'checkbox') {
      const val = cell.checkState === 'checked' ? 1 : cell.checkState === 'crossed' ? 0 : null;
      result = { value: val };
    } else {
      const raw = cell.raw.trim();
      if (!raw.startsWith('=')) {
        const num = toNumericIfPossible(raw);
        result = { value: num !== null && !raw.startsWith('0') || raw === '0' || /^[-+]?\d+(\.\d+)?$/.test(raw) ? (num ?? raw) : raw };
        // Keep phone/ID strings starting with 0 like "007" as text unless decimal "0.5"
        if (/^0\d+$/.test(raw)) {
          result = { value: raw };
        } else if (num !== null && /^[-+$₹€]?\s*[\d,]+(\.\d+)?%?$/.test(raw)) {
          result = { value: num };
        } else {
          result = { value: raw };
        }
      } else {
        const expr = raw.slice(1).trim();
        if (!expr) {
          result = { value: '' };
        } else if (expr.toUpperCase() === '#REF!') {
          result = { value: null, error: '#REF!' };
        } else {
          try {
            const tokens = tokenize(expr);
            const val = evaluateTokens(tokens);
            result = { value: val };
          } catch (err) {
            const code = err instanceof FormulaError ? err.code : '#ERROR!';
            result = { value: null, error: code };
          }
        }
      }
    }

    visiting.delete(key);
    memo.set(key, result);
    return result;
  }

  function evaluateTokens(tokens: Token[]): Scalar {
    let pos = 0;

    function peek(): Token | undefined {
      return tokens[pos];
    }

    function consume(): Token {
      return tokens[pos++];
    }

    type ArgItem =
      | { kind: 'scalar'; value: Scalar }
      | { kind: 'range'; coords: { r: number; c: number; tableNum?: number }[] };

    function parseComparison(): Scalar {
      let left = parseConcat();
      while (true) {
        const t = peek();
        if (t?.type === 'op' && ['=', '<>', '!=', '<', '>', '<=', '>='].includes(t.value)) {
          consume();
          const right = parseConcat();
          const cmp = compareScalars(left, right);
          switch (t.value) {
            case '=': left = cmp === 0; break;
            case '<>':
            case '!=': left = cmp !== 0; break;
            case '<': left = cmp < 0; break;
            case '>': left = cmp > 0; break;
            case '<=': left = cmp <= 0; break;
            case '>=': left = cmp >= 0; break;
          }
        } else {
          break;
        }
      }
      return left;
    }

    function parseConcat(): Scalar {
      let left = parseAddSub();
      while (peek()?.type === 'op' && (peek() as { type: 'op'; value: string }).value === '&') {
        consume();
        const right = parseAddSub();
        left = `${left ?? ''}${right ?? ''}`;
      }
      return left;
    }

    function parseAddSub(): Scalar {
      let left = parseMulDiv();
      while (true) {
        const t = peek();
        if (t?.type === 'op' && (t.value === '+' || t.value === '-')) {
          consume();
          const right = parseMulDiv();
          left = t.value === '+' ? toNumber(left) + toNumber(right) : toNumber(left) - toNumber(right);
        } else {
          break;
        }
      }
      return left;
    }

    function parseMulDiv(): Scalar {
      let left = parsePower();
      while (true) {
        const t = peek();
        if (t?.type === 'op' && (t.value === '*' || t.value === '/')) {
          consume();
          const right = parsePower();
          if (t.value === '*') {
            left = toNumber(left) * toNumber(right);
          } else {
            const denom = toNumber(right);
            if (denom === 0) throw new FormulaError('#DIV/0!');
            left = toNumber(left) / denom;
          }
        } else {
          break;
        }
      }
      return left;
    }

    function parsePower(): Scalar {
      const base = parseUnary();
      const t = peek();
      if (t?.type === 'op' && t.value === '^') {
        consume();
        const exp = parsePower();
        return Math.pow(toNumber(base), toNumber(exp));
      }
      return base;
    }

    function parseUnary(): Scalar {
      const t = peek();
      if (t?.type === 'op' && t.value === '-') {
        consume();
        return -toNumber(parseUnary());
      }
      if (t?.type === 'op' && t.value === '+') {
        consume();
        return toNumber(parseUnary());
      }
      return parsePostfix();
    }

    function parsePostfix(): Scalar {
      let val = parsePrimary();
      while (peek()?.type === 'percent') {
        consume();
        val = toNumber(val) / 100;
      }
      return val;
    }

    function parseArgItem(): ArgItem {
      const t = peek();
      const next = tokens[pos + 1];
      if (t?.type === 'cell' && next?.type === 'colon') {
        const startToken = consume() as { type: 'cell'; value: string; tableNum?: number };
        consume(); // colon
        const endToken = peek();
        if (endToken?.type !== 'cell') throw new FormulaError('#REF!');
        consume();
        return {
          kind: 'range',
          coords: getRangeCoords(startToken.value, endToken.value, startToken.tableNum, endToken.tableNum),
        };
      }
      return { kind: 'scalar', value: parseComparison() };
    }

    function flattenNumericArgs(args: ArgItem[]): number[] {
      const nums: number[] = [];
      for (const arg of args) {
        if (arg.kind === 'range') {
          for (const coord of arg.coords) {
            const cell = getCellMeta(coord.r, coord.c, coord.tableNum);
            if (cell?.kind === 'checkbox' || cell?.mergedInto) continue;
            const v = getCellScalar(coord.r, coord.c, coord.tableNum);
            if (typeof v === 'number' && Number.isFinite(v)) {
              nums.push(v);
            } else if (typeof v === 'string' && v.trim() !== '') {
              const parsed = toNumericIfPossible(v);
              if (parsed !== null) nums.push(parsed);
            }
          }
        } else {
          if (typeof arg.value === 'number' && Number.isFinite(arg.value)) {
            nums.push(arg.value);
          } else if (typeof arg.value === 'boolean') {
            nums.push(arg.value ? 1 : 0);
          } else if (typeof arg.value === 'string' && arg.value.trim() !== '') {
            nums.push(toNumber(arg.value));
          }
        }
      }
      return nums;
    }

    function callFunction(name: string, args: ArgItem[]): Scalar {
      switch (name) {
        case 'SUM': {
          return flattenNumericArgs(args).reduce((a, b) => a + b, 0);
        }
        case 'AVERAGE':
        case 'AVG': {
          const nums = flattenNumericArgs(args);
          if (nums.length === 0) throw new FormulaError('#DIV/0!');
          return nums.reduce((a, b) => a + b, 0) / nums.length;
        }
        case 'MIN': {
          const nums = flattenNumericArgs(args);
          return nums.length ? Math.min(...nums) : 0;
        }
        case 'MAX': {
          const nums = flattenNumericArgs(args);
          return nums.length ? Math.max(...nums) : 0;
        }
        case 'MEDIAN': {
          const nums = flattenNumericArgs(args).sort((a, b) => a - b);
          if (nums.length === 0) throw new FormulaError('#NUM!');
          const mid = Math.floor(nums.length / 2);
          return nums.length % 2 !== 0 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
        }
        case 'PRODUCT': {
          const nums = flattenNumericArgs(args);
          return nums.length ? nums.reduce((a, b) => a * b, 1) : 0;
        }
        case 'COUNT': {
          return flattenNumericArgs(args).length;
        }
        case 'COUNTA': {
          let count = 0;
          for (const arg of args) {
            if (arg.kind === 'range') {
              for (const coord of arg.coords) {
                const cell = getCellMeta(coord.r, coord.c, coord.tableNum);
                if (!cell) continue;
                if (cell.kind === 'checkbox') {
                  if (cell.checkState !== 'unchecked') count++;
                } else {
                  const v = getCellScalar(coord.r, coord.c, coord.tableNum);
                  if (v !== null && v !== '') count++;
                }
              }
            } else if (arg.value !== null && arg.value !== '') {
              count++;
            }
          }
          return count;
        }
        case 'CHECKED': {
          let count = 0;
          for (const arg of args) {
            if (arg.kind === 'range') {
              for (const coord of arg.coords) {
                const cell = getCellMeta(coord.r, coord.c, coord.tableNum);
                if (cell?.kind === 'checkbox' && cell.checkState === 'checked') count++;
                else if (cell?.kind === 'text' && String(getCellScalar(coord.r, coord.c, coord.tableNum) ?? '').trim() === '✓') count++;
              }
            }
          }
          return count;
        }
        case 'CROSSED': {
          let count = 0;
          for (const arg of args) {
            if (arg.kind === 'range') {
              for (const coord of arg.coords) {
                const cell = getCellMeta(coord.r, coord.c, coord.tableNum);
                if (cell?.kind === 'checkbox' && cell.checkState === 'crossed') count++;
                else if (cell?.kind === 'text' && String(getCellScalar(coord.r, coord.c, coord.tableNum) ?? '').trim() === '✗') count++;
              }
            }
          }
          return count;
        }
        case 'PASSRATE': {
          let checked = 0;
          let total = 0;
          for (const arg of args) {
            if (arg.kind === 'range') {
              for (const coord of arg.coords) {
                const cell = getCellMeta(coord.r, coord.c, coord.tableNum);
                if (cell?.kind === 'checkbox') {
                  if (cell.checkState === 'checked') {
                    checked++;
                    total++;
                  } else if (cell.checkState === 'crossed') {
                    total++;
                  }
                }
              }
            }
          }
          if (total === 0) return 0;
          return checked / total;
        }
        case 'COUNTIF': {
          if (args.length < 2 || args[0].kind !== 'range' || args[1].kind !== 'scalar') {
            throw new FormulaError('#VALUE!');
          }
          const criteria = args[1].value;
          let count = 0;
          for (const coord of args[0].coords) {
            const cell = getCellMeta(coord.r, coord.c, coord.tableNum);
            if (!cell) continue;
            const val = cell.kind === 'checkbox' ? null : getCellScalar(coord.r, coord.c, coord.tableNum);
            if (matchesCriteria(val, cell, criteria)) count++;
          }
          return count;
        }
        case 'SUMIF': {
          if (args.length < 2 || args[0].kind !== 'range' || args[1].kind !== 'scalar') {
            throw new FormulaError('#VALUE!');
          }
          const criteriaCoords = args[0].coords;
          const criteria = args[1].value;
          const sumCoords = args[2]?.kind === 'range' ? args[2].coords : criteriaCoords;
          let total = 0;
          for (let idx = 0; idx < criteriaCoords.length; idx++) {
            const coord = criteriaCoords[idx];
            const cell = getCellMeta(coord.r, coord.c, coord.tableNum);
            if (!cell) continue;
            const val = cell.kind === 'checkbox' ? null : getCellScalar(coord.r, coord.c, coord.tableNum);
            if (matchesCriteria(val, cell, criteria)) {
              const target = sumCoords[idx];
              if (target) {
                const sv = getCellScalar(target.r, target.c, target.tableNum);
                const sn = toNumericIfPossible(sv);
                if (sn !== null) total += sn;
              }
            }
          }
          return total;
        }
        case 'ROUND': {
          if (args.length < 1 || args[0].kind !== 'scalar') throw new FormulaError('#VALUE!');
          const n = toNumber(args[0].value);
          const digits = args[1]?.kind === 'scalar' ? Math.trunc(toNumber(args[1].value)) : 0;
          const factor = Math.pow(10, digits);
          return Math.round(n * factor) / factor;
        }
        case 'ROUNDUP': {
          if (args.length < 1 || args[0].kind !== 'scalar') throw new FormulaError('#VALUE!');
          const n = toNumber(args[0].value);
          const digits = args[1]?.kind === 'scalar' ? Math.trunc(toNumber(args[1].value)) : 0;
          const factor = Math.pow(10, digits);
          return (n >= 0 ? Math.ceil(n * factor) : Math.floor(n * factor)) / factor;
        }
        case 'ROUNDDOWN': {
          if (args.length < 1 || args[0].kind !== 'scalar') throw new FormulaError('#VALUE!');
          const n = toNumber(args[0].value);
          const digits = args[1]?.kind === 'scalar' ? Math.trunc(toNumber(args[1].value)) : 0;
          const factor = Math.pow(10, digits);
          return Math.trunc(n * factor) / factor;
        }
        case 'ABS': {
          if (args.length !== 1 || args[0].kind !== 'scalar') throw new FormulaError('#VALUE!');
          return Math.abs(toNumber(args[0].value));
        }
        case 'SQRT': {
          if (args.length !== 1 || args[0].kind !== 'scalar') throw new FormulaError('#VALUE!');
          const n = toNumber(args[0].value);
          if (n < 0) throw new FormulaError('#NUM!');
          return Math.sqrt(n);
        }
        case 'POWER': {
          if (args.length !== 2 || args[0].kind !== 'scalar' || args[1].kind !== 'scalar') {
            throw new FormulaError('#VALUE!');
          }
          return Math.pow(toNumber(args[0].value), toNumber(args[1].value));
        }
        case 'MOD': {
          if (args.length !== 2 || args[0].kind !== 'scalar' || args[1].kind !== 'scalar') {
            throw new FormulaError('#VALUE!');
          }
          const d = toNumber(args[1].value);
          if (d === 0) throw new FormulaError('#DIV/0!');
          return toNumber(args[0].value) % d;
        }
        case 'INT':
        case 'FLOOR': {
          if (args.length < 1 || args[0].kind !== 'scalar') throw new FormulaError('#VALUE!');
          return Math.floor(toNumber(args[0].value));
        }
        case 'CEIL':
        case 'CEILING': {
          if (args.length < 1 || args[0].kind !== 'scalar') throw new FormulaError('#VALUE!');
          return Math.ceil(toNumber(args[0].value));
        }
        case 'IF': {
          if (args.length < 2 || args[0].kind !== 'scalar') throw new FormulaError('#VALUE!');
          const cond = toBool(args[0].value);
          if (cond) {
            return args[1].kind === 'scalar' ? args[1].value : '';
          }
          return args[2]?.kind === 'scalar' ? args[2].value : false;
        }
        case 'AND': {
          for (const arg of args) {
            if (arg.kind === 'scalar' && !toBool(arg.value)) return false;
            if (arg.kind === 'range') {
              for (const coord of arg.coords) {
                if (!toBool(getCellScalar(coord.r, coord.c))) return false;
              }
            }
          }
          return true;
        }
        case 'OR': {
          for (const arg of args) {
            if (arg.kind === 'scalar' && toBool(arg.value)) return true;
            if (arg.kind === 'range') {
              for (const coord of arg.coords) {
                if (toBool(getCellScalar(coord.r, coord.c))) return true;
              }
            }
          }
          return false;
        }
        case 'NOT': {
          if (args.length !== 1 || args[0].kind !== 'scalar') throw new FormulaError('#VALUE!');
          return !toBool(args[0].value);
        }
        case 'CONCAT':
        case 'CONCATENATE': {
          return args
            .map((a) =>
              a.kind === 'scalar'
                ? String(a.value ?? '')
                : a.coords.map((coord) => String(getCellScalar(coord.r, coord.c) ?? '')).join('')
            )
            .join('');
        }
        case 'LEN': {
          if (args.length !== 1 || args[0].kind !== 'scalar') throw new FormulaError('#VALUE!');
          return String(args[0].value ?? '').length;
        }
        case 'UPPER': {
          if (args.length !== 1 || args[0].kind !== 'scalar') throw new FormulaError('#VALUE!');
          return String(args[0].value ?? '').toUpperCase();
        }
        case 'LOWER': {
          if (args.length !== 1 || args[0].kind !== 'scalar') throw new FormulaError('#VALUE!');
          return String(args[0].value ?? '').toLowerCase();
        }
        case 'TODAY': {
          return new Date().toISOString().slice(0, 10);
        }
        default:
          throw new FormulaError('#NAME?');
      }
    }

    function parsePrimary(): Scalar {
      const t = peek();
      if (!t) throw new FormulaError('#ERROR!');

      if (t.type === 'number') {
        consume();
        return t.value;
      }
      if (t.type === 'string') {
        consume();
        return t.value;
      }
      if (t.type === 'cell') {
        consume();
        const coord = parseCellRef(t.value);
        if (!coord) throw new FormulaError('#REF!');
        return getCellScalar(coord.row, coord.col, t.tableNum);
      }
      if (t.type === 'ident') {
        consume();
        if (peek()?.type === 'lparen') {
          consume(); // '('
          const args: ArgItem[] = [];
          if (peek()?.type !== 'rparen') {
            args.push(parseArgItem());
            while (peek()?.type === 'comma') {
              consume();
              args.push(parseArgItem());
            }
          }
          if (peek()?.type !== 'rparen') throw new FormulaError('#ERROR!');
          consume(); // ')'
          return callFunction(t.value, args);
        }
        if (t.value === 'TRUE') return true;
        if (t.value === 'FALSE') return false;
        throw new FormulaError('#NAME?');
      }
      if (t.type === 'lparen') {
        consume();
        const val = parseComparison();
        if (peek()?.type !== 'rparen') throw new FormulaError('#ERROR!');
        consume();
        return val;
      }
      throw new FormulaError('#ERROR!');
    }

    const res = parseComparison();
    if (pos < tokens.length) throw new FormulaError('#ERROR!');
    return res;
  }

  return rows.map((row, r) =>
    row.map((cell, c) => {
      const isFormula = cell.kind === 'text' && cell.raw.trim().startsWith('=');
      if (cell.kind === 'checkbox') {
        const display =
          cell.checkState === 'checked' ? '✓' : cell.checkState === 'crossed' ? '✗' : '☐';
        return { display, value: cell.checkState, isFormula: false };
      }
      if (!isFormula) {
        const ev = evalCell(r, c);
        const display =
          cell.numberFormat && cell.numberFormat !== 'auto' && typeof ev.value === 'number'
            ? formatNumberOutput(ev.value, cell.numberFormat)
            : cell.raw;
        return { display, value: ev.value, error: ev.error, isFormula: false };
      }
      const ev = evalCell(r, c);
      if (ev.error) {
        return { display: ev.error, value: null, error: ev.error, isFormula: true };
      }
      return {
        display: formatNumberOutput(ev.value, cell.numberFormat ?? 'auto'),
        value: ev.value,
        isFormula: true,
      };
    })
  );
}

/**
 * Automatically updates cell references (e.g. A1, B2:D5) inside a formula
 * when a row or column is inserted (delta = +1) or deleted (delta = -1).
 */
export function shiftFormulaReferences(
  raw: string,
  axis: 'row' | 'col',
  atIndex: number,
  delta: 1 | -1
): string {
  if (!raw.trim().startsWith('=')) return raw;

  // Replace cell references outside quoted strings
  const parts = raw.split(/(".*?"|'.*?')/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part; // inside quotes
      return part.replace(/(\$?)([A-Za-z]+)(\$?)(\d+)/g, (full, absC, colStr, absR, rowStr) => {
        const col = labelToColIndex(colStr);
        const row = parseInt(rowStr, 10) - 1;
        if (col < 0 || row < 0) return full;

        let newCol = col;
        let newRow = row;

        if (axis === 'row') {
          if (delta === -1 && row === atIndex) return '#REF!';
          if (row >= atIndex) newRow = row + delta;
        } else {
          if (delta === -1 && col === atIndex) return '#REF!';
          if (col >= atIndex) newCol = col + delta;
        }

        if (newCol < 0 || newRow < 0) return '#REF!';
        return `${absC}${colIndexToLabel(newCol)}${absR}${newRow + 1}`;
      });
    })
    .join('');
}

/**
 * Swaps two row indices or two column indices inside all formula references.
 * Ranges (e.g. D2:D5) remain intact when both swapped indices lie inside (or outside) the range.
 */
export function swapFormulaReferences(
  raw: string,
  axis: 'row' | 'col',
  indexA: number,
  indexB: number
): string {
  if (!raw.trim().startsWith('=') || indexA === indexB) return raw;

  const swapSingleRef = (absC: string, colStr: string, absR: string, rowStr: string, full: string) => {
    const col = labelToColIndex(colStr);
    const row = parseInt(rowStr, 10) - 1;
    if (col < 0 || row < 0) return full;
    let newCol = col;
    let newRow = row;
    if (axis === 'row') {
      if (row === indexA) newRow = indexB;
      else if (row === indexB) newRow = indexA;
    } else {
      if (col === indexA) newCol = indexB;
      else if (col === indexB) newCol = indexA;
    }
    return `${absC}${colIndexToLabel(newCol)}${absR}${newRow + 1}`;
  };

  const parts = raw.split(/(".*?"|'.*?')/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      // Match either a range A1:B5 OR a single cell ref A1
      return part.replace(
        /((\$?)([A-Za-z]+)(\$?)(\d+)):((\$?)([A-Za-z]+)(\$?)(\d+))|(\$?)([A-Za-z]+)(\$?)(\d+)/g,
        (
          full,
          _r1, absC1, colStr1, absR1, rowStr1,
          _r2, absC2, colStr2, absR2, rowStr2,
          absCs, colStrS, absRs, rowStrS
        ) => {
          if (colStr1 && colStr2) {
            const c1 = labelToColIndex(colStr1);
            const r1 = parseInt(rowStr1, 10) - 1;
            const c2 = labelToColIndex(colStr2);
            const r2 = parseInt(rowStr2, 10) - 1;
            if (c1 < 0 || r1 < 0 || c2 < 0 || r2 < 0) return full;

            if (axis === 'row') {
              const minR = Math.min(r1, r2);
              const maxR = Math.max(r1, r2);
              const inA = indexA >= minR && indexA <= maxR;
              const inB = indexB >= minR && indexB <= maxR;
              if (inA === inB) return full; // Both inside or both outside -> range bounds unchanged!
            } else {
              const minC = Math.min(c1, c2);
              const maxC = Math.max(c1, c2);
              const inA = indexA >= minC && indexA <= maxC;
              const inB = indexB >= minC && indexB <= maxC;
              if (inA === inB) return full;
            }
            const left = swapSingleRef(absC1, colStr1, absR1, rowStr1, full);
            const right = swapSingleRef(absC2, colStr2, absR2, rowStr2, full);
            return `${left}:${right}`;
          }
          return swapSingleRef(absCs, colStrS, absRs, rowStrS, full);
        }
      );
    })
    .join('');
}
