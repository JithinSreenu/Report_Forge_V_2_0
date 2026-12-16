import type { DocBlock, TableBlock, TableCell } from '../types/document';
import { createCell, nextId } from './tableOps';

export interface SpatialToken {
  text: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  fontSize?: number;
  isBold?: boolean;
  conf?: number;
}

interface PhraseSpan {
  text: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  fontSize?: number;
  isBold?: boolean;
}

interface VisualRow {
  yMid: number;
  height: number;
  fontSize: number;
  isBold: boolean;
  spans: PhraseSpan[];
}

export function buildStyledTableFromMatrix(
  matrix: string[][],
  colWeights?: number[],
  caption = ''
): TableBlock {
  const colCount = Math.max(...matrix.map((r) => r.length), 1);
  let widths: number[];
  if (colWeights && colWeights.length === colCount) {
    const clamped = colWeights.map((w) => Math.max(7, w));
    const sum = clamped.reduce((a, b) => a + b, 0) || 100;
    widths = clamped.map((w) => Number(((w / sum) * 100).toFixed(2)));
  } else {
    const equalW = Number((100 / colCount).toFixed(2));
    widths = Array.from({ length: colCount }, () => equalW);
  }

  const rows: TableCell[][] = matrix.map((rawRow, rIdx) => {
    const isHeader = rIdx === 0 && matrix.length > 1;
    return Array.from({ length: colCount }, (_, cIdx) => {
      const val = (rawRow[cIdx] ?? '').trim();
      if (!isHeader && (val === '✓' || val === '✔' || val === '☑')) {
        return createCell({ kind: 'checkbox', checkState: 'checked', align: 'center' });
      }
      if (!isHeader && (val === '✗' || val === '✘' || val === '✖')) {
        return createCell({ kind: 'checkbox', checkState: 'crossed', align: 'center' });
      }
      if (!isHeader && val === '☐') {
        return createCell({ kind: 'checkbox', checkState: 'unchecked', align: 'center' });
      }
      const isNum = /^[-+$₹€]?\s*[\d,]+(\.\d+)?%?$/.test(val);
      return createCell({
        raw: val,
        bold: isHeader,
        align: isNum ? 'right' : 'left',
      });
    });
  });

  return {
    id: nextId('tbl'),
    type: 'table',
    caption,
    hasHeaderRow: matrix.length > 1,
    striped: true,
    showGridLines: true,
    colWidths: widths,
    rows,
  };
}

/**
 * Parses Tesseract TSV output into SpatialToken[].
 */
export function parseTesseractTsvToTokens(tsv: string): SpatialToken[] {
  const tokens: SpatialToken[] = [];
  const lines = tsv.split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split('\t');
    if (parts.length < 12) continue;
    const level = Number(parts[0]);
    if (level !== 5) continue; // word level
    const left = Number(parts[6]);
    const top = Number(parts[7]);
    const width = Number(parts[8]);
    const height = Number(parts[9]);
    const conf = Number(parts[10]);
    const text = parts.slice(11).join('\t').trim();
    if (!text) continue;
    // Ignore spurious isolated pipe/underscore gridline artifacts from table borders
    if (/^[|_—\-~`]+$/.test(text) && width < 6) continue;
    tokens.push({
      text: text.replace(/^[|]+|[|]+$/g, '').trim(),
      x0: left,
      x1: left + Math.max(1, width),
      y0: top,
      y1: top + Math.max(1, height),
      fontSize: height,
      conf: Number.isFinite(conf) ? conf : undefined,
    });
  }
  return tokens.filter((t) => t.text.length > 0);
}

/**
 * Groups positioned tokens into visual rows and merges adjacent words within the same cell
 * while splitting separated column phrases based on horizontal whitespace gaps.
 */
function clusterTokensIntoRows(tokens: SpatialToken[]): VisualRow[] {
  if (tokens.length === 0) return [];
  const heights = tokens.map((t) => Math.max(6, t.y1 - t.y0)).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 14;
  const charWidths = tokens
    .filter((t) => t.text.length > 0)
    .map((t) => (t.x1 - t.x0) / Math.max(1, t.text.length))
    .sort((a, b) => a - b);
  const medianCharW = charWidths[Math.floor(charWidths.length / 2)] || medianH * 0.55;
  const colGapThreshold = Math.max(14, medianCharW * 2.5, medianH * 1.15);

  const sorted = [...tokens].sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2);
  const rowGroups: { ySum: number; count: number; yMid: number; items: SpatialToken[] }[] = [];

  for (const tok of sorted) {
    const yMid = (tok.y0 + tok.y1) / 2;
    const match = rowGroups.find((g) => Math.abs(g.yMid - yMid) <= Math.max(6, medianH * 0.58));
    if (match) {
      match.items.push(tok);
      match.ySum += yMid;
      match.count += 1;
      match.yMid = match.ySum / match.count;
    } else {
      rowGroups.push({ ySum: yMid, count: 1, yMid, items: [tok] });
    }
  }

  return rowGroups
    .sort((a, b) => a.yMid - b.yMid)
    .map((g) => {
      const items = [...g.items].sort((a, b) => a.x0 - b.x0);
      const spans: PhraseSpan[] = [];
      for (const item of items) {
        const prev = spans[spans.length - 1];
        if (prev && item.x0 - prev.x1 <= colGapThreshold) {
          prev.text = `${prev.text} ${item.text}`.trim();
          prev.x1 = Math.max(prev.x1, item.x1);
          prev.y0 = Math.min(prev.y0, item.y0);
          prev.y1 = Math.max(prev.y1, item.y1);
          prev.fontSize = Math.max(prev.fontSize ?? 0, item.fontSize ?? 0);
          prev.isBold = Boolean(prev.isBold && item.isBold);
        } else {
          spans.push({ ...item });
        }
      }
      const maxH = Math.max(...items.map((it) => it.y1 - it.y0), medianH);
      const maxFont = Math.max(...items.map((it) => it.fontSize ?? it.y1 - it.y0), medianH);
      const rowBold = items.length > 0 && items.every((it) => Boolean(it.isBold));
      return { yMid: g.yMid, height: maxH, fontSize: maxFont, isBold: rowBold, spans };
    });
}

interface ColumnBand {
  minX: number;
  maxX: number;
}

function buildTableFromRows(rows: VisualRow[]): TableBlock {
  // Discover column X-intervals by merging overlapping X spans across all rows
  const allSpans = rows.flatMap((r) => r.spans).sort((a, b) => a.x0 - b.x0);
  const bands: ColumnBand[] = [];

  for (const sp of allSpans) {
    // Check overlap or close proximity with existing column band
    const existing = bands.find((b) => {
      const overlap = Math.min(b.maxX, sp.x1) - Math.max(b.minX, sp.x0);
      if (overlap >= 4) return true;
      // Same left-aligned column edge within small tolerance
      if (Math.abs(b.minX - sp.x0) <= 18 && sp.x0 <= b.maxX + 12) return true;
      return false;
    });

    if (existing) {
      existing.minX = Math.min(existing.minX, sp.x0);
      existing.maxX = Math.max(existing.maxX, sp.x1);
    } else {
      bands.push({ minX: sp.x0, maxX: sp.x1 });
    }
  }

  bands.sort((a, b) => a.minX - b.minX);
  const colCount = Math.max(1, bands.length);

  // Align each row's spans cleanly into column slots (preserving empty cells!)
  const matrix: string[][] = rows.map((row) => {
    const cells = Array.from({ length: colCount }, () => '');
    for (const sp of row.spans) {
      let bestCol = 0;
      let bestScore = -Infinity;
      const spMid = (sp.x0 + sp.x1) / 2;

      for (let c = 0; c < bands.length; c++) {
        const b = bands[c];
        const overlap = Math.min(b.maxX, sp.x1) - Math.max(b.minX, sp.x0);
        const bMid = (b.minX + b.maxX) / 2;
        const score = overlap > 0 ? overlap + 1000 : -Math.abs(bMid - spMid);
        if (score > bestScore) {
          bestScore = score;
          bestCol = c;
        }
      }
      cells[bestCol] = cells[bestCol] ? `${cells[bestCol]} ${sp.text}` : sp.text;
    }
    return cells;
  });

  const colWeights = bands.map((b) => Math.max(24, b.maxX - b.minX + 16));
  return buildStyledTableFromMatrix(matrix, colWeights);
}

/**
 * Reconstructs editable DocBlocks (preserving multi-column TableBlocks with empty cells and proportional column widths!)
 * from spatially positioned OCR or PDF tokens.
 */
export function reconstructBlocksFromSpatialTokens(
  tokens: SpatialToken[],
  options: { forceTable?: boolean; caption?: string } = {}
): DocBlock[] {
  const visualRows = clusterTokensIntoRows(tokens);
  if (visualRows.length === 0) return [];

  if (options.forceTable) {
    const tbl = buildTableFromRows(visualRows);
    if (options.caption) tbl.caption = options.caption;
    return [tbl];
  }

  const sortedSizes = visualRows.map((r) => r.fontSize).sort((a, b) => a - b);
  const medianFontSize = sortedSizes[Math.floor(sortedSizes.length / 2)] || 12;

  const blocks: DocBlock[] = [];
  let i = 0;

  while (i < visualRows.length) {
    const row = visualRows[i];

    // Check if consecutive rows form a tabular multi-column block (>=2 rows with >=2 columns)
    if (row.spans.length >= 2) {
      const tableGroup: VisualRow[] = [row];
      let j = i + 1;
      while (j < visualRows.length) {
        const nextRow = visualRows[j];
        const gapY = nextRow.yMid - visualRows[j - 1].yMid;
        const avgH = Math.max(12, visualRows[j - 1].height);
        if (gapY > avgH * 3.4) break;
        if (nextRow.spans.length >= 2) {
          tableGroup.push(nextRow);
          j++;
        } else if (nextRow.spans.length === 1 && j + 1 < visualRows.length && visualRows[j + 1].spans.length >= 2) {
          // Sparse single-cell row inside a table
          tableGroup.push(nextRow);
          j++;
        } else {
          break;
        }
      }

      if (tableGroup.length >= 2) {
        const tbl = buildTableFromRows(tableGroup);
        tbl.keepOnSinglePage = true;
        blocks.push(tbl);
        i = j;
        continue;
      }
    }

    const lineText = row.spans.map((s) => s.text).join('   ').trim();
    if (!lineText) {
      i++;
      continue;
    }

    // Check likely heading line using font size, bold styling, numbering, or ALL CAPS
    const isShortTitle = lineText.length <= 95 && !lineText.endsWith('.') && !lineText.endsWith(',');
    const isNumbered = /^(\d+(?:\.\d+){0,2})[.)]?\s+[A-Z]/.test(lineText);
    const isAllCaps = lineText.length >= 4 && /[A-Z]{3}/.test(lineText) && lineText === lineText.toUpperCase();
    const isLargerFont = row.fontSize >= medianFontSize * 1.18;
    const isStandaloneBoldTitle = row.isBold && lineText.length <= 75;

    if (isShortTitle && (isLargerFont || isNumbered || isAllCaps || isStandaloneBoldTitle)) {
      let level: 1 | 2 | 3 = 2;
      if (row.fontSize >= medianFontSize * 1.45 || (isNumbered && !lineText.includes('.'))) {
        level = 1;
      } else if (isNumbered && lineText.split('.').length >= 3) {
        level = 3;
      } else if (isAllCaps && !isNumbered) {
        level = 1;
      }
      blocks.push({
        id: nextId('h'),
        type: 'heading',
        level,
        html: escapeHtmlBasic(lineText),
        align: 'left',
      });
      i++;
      continue;
    }

    // Group adjacent prose lines into a paragraph
    const paraLines = [lineText];
    let j = i + 1;
    while (j < visualRows.length) {
      const nxt = visualRows[j];
      const gapY = nxt.yMid - visualRows[j - 1].yMid;
      if (gapY > Math.max(12, visualRows[j - 1].height) * 2.1) break;
      if (nxt.spans.length >= 2) break;
      const txt = nxt.spans.map((s) => s.text).join(' ').trim();
      if (!txt) break;
      paraLines.push(txt);
      j++;
    }

    blocks.push({
      id: nextId('p'),
      type: 'paragraph',
      html: escapeHtmlBasic(paraLines.join(' ')),
      align: 'left',
      listType: 'none',
      indent: 0,
    });
    i = j;
  }

  return blocks;
}

/**
 * Parses HTML <table> (e.g., from clipboard or Excel/Word copy) or TSV/CSV text into a 2D cell matrix
 * for perfectly cell-aligned table paste.
 */
export function parseClipboardTableData(htmlData: string, plainText: string): string[][] | null {
  if (htmlData && /<table[\s>]/i.test(htmlData) && typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlData, 'text/html');
    const trs = Array.from(doc.querySelectorAll('table tr'));
    if (trs.length > 0) {
      const matrix = trs.map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).map((cell) =>
          (cell.textContent ?? '').replace(/\s+/g, ' ').trim()
        )
      );
      if (matrix.some((r) => r.length > 0)) return matrix;
    }
  }

  if (!plainText) return null;
  const cleaned = plainText.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  if (!cleaned) return null;
  const lines = cleaned.split('\n');

  // Tab-separated (Excel, Google Sheets, ReportForge)
  if (lines.some((l) => l.includes('\t'))) {
    return lines.map((l) => l.split('\t'));
  }

  // Comma-separated (CSV lines with multiple lines and consistent commas)
  if (lines.length >= 2 && lines.every((l) => l.includes(','))) {
    return lines.map((l) =>
      l.split(',').map((s) => s.trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"'))
    );
  }

  return lines.map((l) => [l]);
}

function escapeHtmlBasic(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
