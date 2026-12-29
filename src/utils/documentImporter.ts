import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerCode from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?raw';
import * as XLSX from 'xlsx';
import type {
  CheckState,
  ChecklistBlock,
  ChecklistItem,
  DocBlock,
  TableBlock,
  TableCell,
} from '../types/document';
import { runOfflineOcrDetailed, type OcrProfile } from './offlineOcr';
import { reconstructBlocksFromSpatialTokens, type SpatialToken } from './spatialTableParser';
import { createCell, nextId } from './tableOps';
import { analyzeAndPrepareVisionCanvas, reconstructMixedLayoutWithVisionGrid } from './visionTableOcr';

let cachedPdfWorkerUrl: string | null = null;
function ensurePdfWorkerConfigured() {
  if (!cachedPdfWorkerUrl) {
    const blob = new Blob([pdfWorkerCode], { type: 'text/javascript' });
    cachedPdfWorkerUrl = URL.createObjectURL(blob);
  }
  pdfjsLib.GlobalWorkerOptions.workerSrc = cachedPdfWorkerUrl;
}

export interface ImportOptions {
  mode: 'auto' | 'table-preferred' | 'paragraphs-only';
  keepOriginalImage?: boolean;
  enhanceContrast?: boolean;
  ocrLanguage?: string;
  ocrProfile?: OcrProfile;
}

export type ProgressCallback = (status: string, progressPct: number) => void;

function parseCheckboxLine(line: string): { state: CheckState; text: string } | null {
  const t = line.trim();
  let m = /^[-*]?\s*\[([xX✓✔✗✘ ])\]\s+(.+)$/.exec(t);
  if (m) {
    const mark = m[1];
    const state: CheckState =
      mark === 'x' || mark === 'X' || mark === '✓' || mark === '✔'
        ? 'checked'
        : mark === '✗' || mark === '✘'
        ? 'crossed'
        : 'unchecked';
    return { state, text: m[2].trim() };
  }
  m = /^([✓✔☑✗✘✖☐])\s+(.+)$/.exec(t);
  if (m) {
    const sym = m[1];
    const state: CheckState =
      sym === '✓' || sym === '✔' || sym === '☑'
        ? 'checked'
        : sym === '✗' || sym === '✘' || sym === '✖'
        ? 'crossed'
        : 'unchecked';
    return { state, text: m[2].trim() };
  }
  return null;
}

function splitTableRowText(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  // Markdown pipe table: | a | b | c |
  if (trimmed.includes('|')) {
    const parts = trimmed.replace(/^\|/, '').replace(/\|$/, '').split('|').map((s) => s.trim());
    if (parts.length >= 2) {
      // Skip separator rows like | --- | --- |
      if (parts.every((p) => /^:?-{2,}:?$/.test(p))) return null;
      return parts;
    }
  }

  // Tab-separated
  if (trimmed.includes('\t')) {
    const parts = trimmed.split('\t').map((s) => s.trim());
    if (parts.length >= 2) return parts;
  }

  // OCR / space-aligned columns (2+ consecutive spaces separating columns)
  if (/\s{2,}/.test(trimmed)) {
    const parts = trimmed.split(/\s{2,}/).map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) return parts;
  }

  return null;
}

function buildTableFromStringMatrix(matrix: string[][], caption = ''): TableBlock {
  const colCount = Math.max(...matrix.map((r) => r.length), 1);
  const equalW = Number((100 / colCount).toFixed(2));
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
    colWidths: Array.from({ length: colCount }, () => equalW),
    rows,
  };
}

function isLikelyHeadingLine(line: string): { level: 1 | 2 | 3; text: string } | null {
  const t = line.trim();
  if (!t || t.length > 95) return null;

  // Markdown heading
  const md = /^(#{1,3})\s+(.+)$/.exec(t);
  if (md) {
    return { level: md[1].length as 1 | 2 | 3, text: md[2].trim() };
  }

  // Numbered section heading like "1. Executive Summary" or "2.1 Methodology"
  const numSec = /^(\d+(?:\.\d+){0,2})[.)]?\s+([A-Z][^\n]{2,70})$/.exec(t);
  if (numSec && !t.endsWith('.') && !t.endsWith(',')) {
    const dots = numSec[1].split('.').length;
    const lvl = Math.min(3, Math.max(1, dots)) as 1 | 2 | 3;
    return { level: lvl, text: numSec[2].trim() };
  }

  // ALL CAPS short heading line (at least 4 letters, no trailing period)
  if (
    t.length >= 4 &&
    t.length <= 65 &&
    /[A-Z]{3}/.test(t) &&
    t === t.toUpperCase() &&
    !/[|{}]/.test(t) &&
    !t.endsWith('.')
  ) {
    return { level: 2, text: t };
  }

  return null;
}

/**
 * Converts plain text or OCR output into structured, editable ReportForge blocks
 * (Headings, Paragraphs, Lists, Checklists, and Tables).
 */
export function convertRawTextToBlocks(
  rawText: string,
  options: ImportOptions = { mode: 'auto' }
): DocBlock[] {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const blocks: DocBlock[] = [];

  if (options.mode === 'paragraphs-only') {
    const chunks = rawText
      .replace(/\r\n/g, '\n')
      .split(/\n\s*\n/)
      .map((c) => c.trim())
      .filter(Boolean);
    for (const chunk of chunks) {
      blocks.push({
        id: nextId('p'),
        type: 'paragraph',
        html: escapeHtml(chunk).replace(/\n/g, '<br/>'),
        align: 'left',
        listType: 'none',
        indent: 0,
      });
    }
    return blocks;
  }

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }

    // 1. Detect multi-line tables (markdown pipe, TSV, or space-aligned columns)
    const firstRow = splitTableRowText(lines[i]);
    if (firstRow) {
      const tableRows: string[][] = [firstRow];
      let j = i + 1;
      while (j < lines.length) {
        const rawNext = lines[j].trim();
        if (!rawNext) break;
        if (rawNext.includes('|') && /^\|?[\s:|-]+\|?$/.test(rawNext)) {
          j++;
          continue;
        }
        const parsedNext = splitTableRowText(lines[j]);
        if (!parsedNext) break;
        tableRows.push(parsedNext);
        j++;
      }
      if (tableRows.length >= 2 || options.mode === 'table-preferred') {
        blocks.push(buildTableFromStringMatrix(tableRows));
        i = j;
        continue;
      }
    }

    // 2. Detect contiguous checklist items
    const chkFirst = parseCheckboxLine(line);
    if (chkFirst) {
      const items: ChecklistItem[] = [{ id: nextId('ci'), ...chkFirst }];
      let j = i + 1;
      while (j < lines.length) {
        const nextChk = parseCheckboxLine(lines[j]);
        if (!nextChk) break;
        items.push({ id: nextId('ci'), ...nextChk });
        j++;
      }
      const block: ChecklistBlock = {
        id: nextId('chk'),
        type: 'checklist',
        title: 'Extracted Checklist',
        items,
      };
      blocks.push(block);
      i = j;
      continue;
    }

    // 3. Detect Headings
    const heading = isLikelyHeadingLine(line);
    if (heading) {
      blocks.push({
        id: nextId('h'),
        type: 'heading',
        level: heading.level,
        html: escapeHtml(heading.text),
        align: 'left',
      });
      i++;
      continue;
    }

    // 4. Bullet / Numbered lists
    const bulletMatch = /^[•\-*]\s+(.+)$/.exec(line);
    if (bulletMatch) {
      blocks.push({
        id: nextId('p'),
        type: 'paragraph',
        html: escapeHtml(bulletMatch[1].trim()),
        align: 'left',
        listType: 'bullet',
        indent: 0,
      });
      i++;
      continue;
    }

    const numListMatch = /^(\d+)[.)]\s+(.+)$/.exec(line);
    if (numListMatch) {
      blocks.push({
        id: nextId('p'),
        type: 'paragraph',
        html: escapeHtml(numListMatch[2].trim()),
        align: 'left',
        listType: 'numbered',
        indent: 0,
      });
      i++;
      continue;
    }

    // 5. Group consecutive prose lines into a paragraph
    const paraLines = [line];
    let j = i + 1;
    while (j < lines.length) {
      const nextTrim = lines[j].trim();
      if (!nextTrim) break;
      if (
        isLikelyHeadingLine(nextTrim) ||
        parseCheckboxLine(nextTrim) ||
        /^[•\-*]\s+/.test(nextTrim) ||
        splitTableRowText(lines[j])
      ) {
        break;
      }
      paraLines.push(nextTrim);
      j++;
    }

    blocks.push({
      id: nextId('p'),
      type: 'paragraph',
      html: escapeHtml(paraLines.join(' ')),
      align: 'left',
      listType: 'none',
      indent: 0,
    });
    i = j;
  }

  return blocks;
}

/**
 * Converts HTML (from Mammoth DOCX or HTML files) into editable ReportForge blocks.
 */
export function convertHtmlToBlocks(html: string): DocBlock[] {
  if (typeof DOMParser === 'undefined') {
    // Lightweight Node/non-DOM fallback parser
    const fallbackBlocks: DocBlock[] = [];
    const tokenRegex = /<(h[1-4]|p|table)[^>]*>([\s\S]*?)<\/\1>/gi;
    let m: RegExpExecArray | null;
    while ((m = tokenRegex.exec(html)) !== null) {
      const tag = m[1].toLowerCase();
      const inner = m[2];
      if (tag.startsWith('h')) {
        const level = Number(tag[1]) >= 3 ? 3 : (Number(tag[1]) as 1 | 2);
        fallbackBlocks.push({
          id: nextId('h'),
          type: 'heading',
          level,
          html: inner.trim(),
          align: 'left',
        });
      } else if (tag === 'p') {
        fallbackBlocks.push({
          id: nextId('p'),
          type: 'paragraph',
          html: inner.trim(),
          align: 'left',
          listType: 'none',
          indent: 0,
        });
      } else if (tag === 'table') {
        const rows: string[][] = [];
        const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
        let trM: RegExpExecArray | null;
        while ((trM = trRe.exec(inner)) !== null) {
          const cells: string[] = [];
          const tdRe = /<(?:th|td)[^>]*>([\s\S]*?)<\/(?:th|td)>/gi;
          let tdM: RegExpExecArray | null;
          while ((tdM = tdRe.exec(trM[1])) !== null) {
            cells.push(tdM[1].replace(/<[^>]+>/g, '').trim());
          }
          if (cells.length > 0) rows.push(cells);
        }
        if (rows.length > 0) fallbackBlocks.push(buildTableFromStringMatrix(rows));
      }
    }
    return fallbackBlocks.length > 0 ? fallbackBlocks : convertRawTextToBlocks(html.replace(/<[^>]+>/g, '\n'));
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const blocks: DocBlock[] = [];

  const walk = (node: Element) => {
    const tag = node.tagName.toLowerCase();

    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
      const level = tag === 'h1' ? 1 : tag === 'h2' ? 2 : 3;
      const text = node.innerHTML.trim();
      if (text) {
        blocks.push({
          id: nextId('h'),
          type: 'heading',
          level,
          html: text,
          align: 'left',
        });
      }
      return;
    }

    if (tag === 'table') {
      const trs = Array.from(node.querySelectorAll('tr'));
      if (trs.length > 0) {
        // Full HTML table parser preserving colSpan, rowSpan, mergedInto, colors, fills, bold/italic/underline, alignment & checkboxes!
        const grid: (TableCell | null)[][] = [];
        let maxCols = 0;

        trs.forEach((tr, rIdx) => {
          if (!grid[rIdx]) grid[rIdx] = [];
          const trEl = tr as HTMLElement;
          const isRowInThead = tr.parentElement?.tagName.toLowerCase() === 'thead';
          const rowBg = normalizeCssColor(trEl.style.backgroundColor || trEl.getAttribute('bgcolor'));
          let cCursor = 0;
          const domCells = Array.from(tr.children).filter(
            (el) => el.tagName.toLowerCase() === 'td' || el.tagName.toLowerCase() === 'th'
          ) as HTMLElement[];

          for (const domCell of domCells) {
            while (grid[rIdx][cCursor] !== undefined) cCursor++;
            const colSpan = Math.max(1, parseInt(domCell.getAttribute('colspan') || '1', 10) || 1);
            const rowSpan = Math.max(1, parseInt(domCell.getAttribute('rowspan') || '1', 10) || 1);
            const isTh = domCell.tagName.toLowerCase() === 'th' || isRowInThead;
            const rawText = (domCell.innerText || domCell.textContent || '').replace(/\r\n/g, '\n').trim();
            const bgColor =
              normalizeCssColor(domCell.style.backgroundColor || domCell.getAttribute('bgcolor')) || rowBg;
            const color = normalizeCssColor(domCell.style.color || domCell.getAttribute('color'));
            const alignAttr = (domCell.style.textAlign || domCell.getAttribute('align') || '').toLowerCase();
            const isNum = /^[-+$₹€]?\s*[\d,]+(\.\d+)?%?$/.test(rawText);
            const align: 'left' | 'center' | 'right' =
              alignAttr === 'center'
                ? 'center'
                : alignAttr === 'right'
                ? 'right'
                : isNum
                ? 'right'
                : 'left';
            const bold =
              isTh ||
              domCell.style.fontWeight === 'bold' ||
              Number(domCell.style.fontWeight) >= 600 ||
              Boolean(domCell.querySelector('b, strong'));
            const italic =
              domCell.style.fontStyle === 'italic' || Boolean(domCell.querySelector('i, em'));
            const underline =
              domCell.style.textDecoration.includes('underline') || Boolean(domCell.querySelector('u'));

            let cellObj: TableCell;
            if (!isTh && (rawText === '✓' || rawText === '✔' || rawText === '☑')) {
              cellObj = createCell({
                kind: 'checkbox',
                checkState: 'checked',
                align: 'center',
                bgColor,
                color,
                colSpan: colSpan > 1 ? colSpan : undefined,
                rowSpan: rowSpan > 1 ? rowSpan : undefined,
              });
            } else if (!isTh && (rawText === '✗' || rawText === '✘' || rawText === '✖')) {
              cellObj = createCell({
                kind: 'checkbox',
                checkState: 'crossed',
                align: 'center',
                bgColor,
                color,
                colSpan: colSpan > 1 ? colSpan : undefined,
                rowSpan: rowSpan > 1 ? rowSpan : undefined,
              });
            } else if (!isTh && rawText === '☐') {
              cellObj = createCell({
                kind: 'checkbox',
                checkState: 'unchecked',
                align: 'center',
                bgColor,
                color,
                colSpan: colSpan > 1 ? colSpan : undefined,
                rowSpan: rowSpan > 1 ? rowSpan : undefined,
              });
            } else {
              cellObj = createCell({
                raw: rawText,
                bold,
                italic,
                underline,
                align,
                bgColor,
                color,
                colSpan: colSpan > 1 ? colSpan : undefined,
                rowSpan: rowSpan > 1 ? rowSpan : undefined,
              });
            }

            grid[rIdx][cCursor] = cellObj;
            for (let dr = 0; dr < rowSpan; dr++) {
              for (let dc = 0; dc < colSpan; dc++) {
                if (dr === 0 && dc === 0) continue;
                const rr = rIdx + dr;
                const cc = cCursor + dc;
                if (!grid[rr]) grid[rr] = [];
                grid[rr][cc] = createCell({ mergedInto: { r: rIdx, c: cCursor } });
              }
            }
            cCursor += colSpan;
            if (cCursor > maxCols) maxCols = cCursor;
          }
        });

        if (grid.length > 0 && maxCols > 0) {
          const rows: TableCell[][] = grid.map((r) =>
            Array.from({ length: maxCols }, (_, ci) => r[ci] ?? createCell())
          );
          const equalW = Number((100 / maxCols).toFixed(2));
          blocks.push({
            id: nextId('tbl'),
            type: 'table',
            caption: '',
            hasHeaderRow: rows.length > 1,
            striped: true,
            showGridLines: true,
            keepOnSinglePage: true,
            colWidths: Array.from({ length: maxCols }, () => equalW),
            rows,
          });
        }
      }
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const listType = tag === 'ol' ? 'numbered' : 'bullet';
      Array.from(node.children).forEach((li) => {
        if (li.tagName.toLowerCase() === 'li') {
          const text = li.innerHTML.trim();
          if (text) {
            blocks.push({
              id: nextId('p'),
              type: 'paragraph',
              html: text,
              align: 'left',
              listType,
              indent: 0,
            });
          }
        }
      });
      return;
    }

    if (tag === 'p' || tag === 'blockquote' || tag === 'pre') {
      const text = node.innerHTML.trim();
      if (text) {
        blocks.push({
          id: nextId('p'),
          type: 'paragraph',
          html: text,
          align: 'left',
          listType: 'none',
          indent: 0,
        });
      }
      return;
    }

    if (tag === 'hr') {
      blocks.push({ id: nextId('div'), type: 'divider' });
      return;
    }

    // Recurse into containers (div, section, body, main, article)
    if (node.children.length > 0) {
      Array.from(node.children).forEach((child) => walk(child));
    } else {
      const txt = (node.textContent ?? '').trim();
      if (txt) {
        blocks.push({
          id: nextId('p'),
          type: 'paragraph',
          html: escapeHtml(txt),
          align: 'left',
          listType: 'none',
          indent: 0,
        });
      }
    }
  };

  Array.from(doc.body.children).forEach((el) => walk(el));
  if (blocks.length === 0 && doc.body.textContent?.trim()) {
    return convertRawTextToBlocks(doc.body.textContent);
  }
  return blocks;
}

export async function importExcelFile(file: File): Promise<DocBlock[]> {
  const buf = await file.arrayBuffer();
  const workbook = XLSX.read(buf, { type: 'array' });
  const blocks: DocBlock[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) continue;
    const range = XLSX.utils.decode_range(sheet['!ref']);
    const rows: TableCell[][] = [];
    const colCount = Math.max(1, range.e.c - range.s.c + 1);

    for (let r = range.s.r; r <= range.e.r; r++) {
      const rowCells: TableCell[] = [];
      const isHeader = r === range.s.r;
      for (let c = range.s.c; c <= range.e.c; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = sheet[addr];
        let raw = '';
        let kind: 'text' | 'checkbox' = 'text';
        let checkState: CheckState = 'unchecked';

        if (cell) {
          if (cell.f) {
            raw = `=${cell.f}`;
          } else if (cell.v !== undefined && cell.v !== null) {
            const s = String(cell.v).trim();
            if (!isHeader && (s === '✓' || s === '✔' || s === '☑')) {
              kind = 'checkbox';
              checkState = 'checked';
            } else if (!isHeader && (s === '✗' || s === '✘' || s === '✖')) {
              kind = 'checkbox';
              checkState = 'crossed';
            } else if (!isHeader && s === '☐') {
              kind = 'checkbox';
              checkState = 'unchecked';
            } else {
              raw = s;
            }
          }
        }
        const isNumeric = cell?.t === 'n' || Boolean(cell?.f);
        rowCells.push(
          createCell({
            kind,
            raw,
            checkState,
            bold: isHeader,
            align: kind === 'checkbox' ? 'center' : isNumeric ? 'right' : 'left',
          })
        );
      }
      rows.push(rowCells);
    }

    if (rows.length > 0) {
      // Preserve Excel merged cells (!merges -> colSpan, rowSpan, mergedInto)
      const merges = sheet['!merges'] ?? [];
      for (const mg of merges) {
        const sr = mg.s.r - range.s.r;
        const sc = mg.s.c - range.s.c;
        const er = mg.e.r - range.s.r;
        const ec = mg.e.c - range.s.c;
        if (sr < 0 || sc < 0 || sr >= rows.length || sc >= colCount) continue;
        const rowSpan = Math.min(rows.length - sr, er - sr + 1);
        const colSpan = Math.min(colCount - sc, ec - sc + 1);
        if (rowSpan <= 1 && colSpan <= 1) continue;
        rows[sr][sc] = {
          ...rows[sr][sc],
          colSpan: colSpan > 1 ? colSpan : undefined,
          rowSpan: rowSpan > 1 ? rowSpan : undefined,
        };
        for (let rr = sr; rr < sr + rowSpan; rr++) {
          for (let cc = sc; cc < sc + colSpan; cc++) {
            if (rr === sr && cc === sc) continue;
            rows[rr][cc] = createCell({ mergedInto: { r: sr, c: sc } });
          }
        }
      }

      // Preserve Excel number formats (currency / percent / integer / decimal)
      for (let r = range.s.r; r <= range.e.r; r++) {
        for (let c = range.s.c; c <= range.e.c; c++) {
          const addr = XLSX.utils.encode_cell({ r, c });
          const xlCell = sheet[addr];
          const targetCell = rows[r - range.s.r]?.[c - range.s.c];
          if (!xlCell || !targetCell || targetCell.mergedInto || typeof xlCell.z !== 'string') continue;
          const fmt = xlCell.z;
          if (fmt.includes('%')) targetCell.numberFormat = 'percent';
          else if (fmt.includes('$')) targetCell.numberFormat = 'currency-usd';
          else if (fmt.includes('₹')) targetCell.numberFormat = 'currency-inr';
          else if (fmt.includes('€')) targetCell.numberFormat = 'currency-eur';
          else if (/^#?,##0(\.0+)?$/.test(fmt.trim())) {
            targetCell.numberFormat = fmt.includes('.') ? 'number' : 'integer';
          }
        }
      }

      // Preserve proportional Excel column widths (!cols)
      const xlCols = sheet['!cols'] ?? [];
      const rawWeights = Array.from({ length: colCount }, (_, cIdx) => {
        const info = xlCols[range.s.c + cIdx];
        if (info?.wpx && info.wpx > 0) return info.wpx;
        if (info?.wch && info.wch > 0) return info.wch * 7;
        return 100;
      });
      const weightSum = rawWeights.reduce((a, b) => a + b, 0) || 100;
      const colWidths = rawWeights.map((w) => Number(((w / weightSum) * 100).toFixed(2)));

      // Preserve explicit Excel row heights (!rows)
      const xlRows = sheet['!rows'] ?? [];
      const hasAnyHeight = xlRows.some((r) => r?.hpx || r?.hpt);
      const rowHeights = hasAnyHeight
        ? Array.from({ length: rows.length }, (_, rIdx) => {
            const ri = xlRows[range.s.r + rIdx];
            if (ri?.hpx && ri.hpx > 0) return Math.round(ri.hpx);
            if (ri?.hpt && ri.hpt > 0) return Math.round((ri.hpt * 96) / 72);
            return null;
          })
        : undefined;

      blocks.push({
        id: nextId('tbl'),
        type: 'table',
        caption: `${file.name.replace(/\.[^.]+$/, '')} — ${sheetName}`,
        hasHeaderRow: rows.length > 1,
        striped: true,
        showGridLines: true,
        keepOnSinglePage: rows.length <= 28,
        colWidths,
        rowHeights,
        rows,
      });
    }
  }

  return blocks;
}

export async function importDocxFile(file: File): Promise<DocBlock[]> {
  const buf = await file.arrayBuffer();
  const res = await mammoth.convertToHtml({ arrayBuffer: buf });
  return convertHtmlToBlocks(res.value);
}

export async function importImageWithOcr(
  file: Blob,
  options: ImportOptions,
  onProgress?: ProgressCallback
): Promise<{ blocks: DocBlock[]; rawText: string; confidence?: number }> {
  const ocrRes = await runOfflineOcrDetailed(file, {
    enhanceContrast: options.enhanceContrast ?? true,
    forceTable: options.mode === 'table-preferred',
    profile: options.ocrProfile ?? 'auto',
    onProgress,
  });
  onProgress?.('Converting layout to editable blocks...', 98);

  const blocks: DocBlock[] = [];
  if (options.keepOriginalImage) {
    const dataUrl = await blobToDataUrl(file);
    blocks.push({
      id: nextId('img'),
      type: 'image',
      src: dataUrl,
      alt: 'Scanned source image',
      caption: 'Source Scanned Document',
      widthPercent: 65,
      align: 'center',
    });
  }

  let parsed: DocBlock[];
  if (options.mode === 'paragraphs-only') {
    parsed = convertRawTextToBlocks(ocrRes.text, options);
  } else if (ocrRes.blocks.length > 0 && (options.mode === 'table-preferred' || ocrRes.blocks.some((b) => b.type === 'table'))) {
    parsed = ocrRes.blocks;
  } else {
    parsed = convertRawTextToBlocks(ocrRes.text, options);
  }

  blocks.push(...parsed);
  onProgress?.('Done', 100);
  return { blocks, rawText: ocrRes.text, confidence: ocrRes.confidence };
}

interface PdfTextLineItem {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
  isBold?: boolean;
}

function reconstructPdfPageLines(items: PdfTextLineItem[]): string {
  // Group text items by Y coordinate (tolerance 4px), sort top-to-bottom then left-to-right
  const rows: { y: number; items: PdfTextLineItem[] }[] = [];
  for (const it of items) {
    if (!it.str.trim()) continue;
    let group = rows.find((r) => Math.abs(r.y - it.y) <= 4);
    if (!group) {
      group = { y: it.y, items: [] };
      rows.push(group);
    }
    group.items.push(it);
  }
  rows.sort((a, b) => b.y - a.y); // PDF origin is bottom-left

  return rows
    .map((r) => {
      r.items.sort((a, b) => a.x - b.x);
      let line = '';
      let prevEndX = -1;
      for (const item of r.items) {
        if (prevEndX >= 0) {
          const gap = item.x - prevEndX;
          line += gap > 16 ? '   ' : ' ';
        }
        line += item.str.trim();
        prevEndX = item.x + Math.max(item.w, item.str.length * 4.5);
      }
      return line;
    })
    .join('\n');
}

export async function renderPdfToPreviewPages(
  file: File
): Promise<{ numPages: number; getPageCanvas: (pageNum: number) => Promise<HTMLCanvasElement> }> {
  ensurePdfWorkerConfigured();
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
  return {
    numPages: pdf.numPages,
    getPageCanvas: async (pageNum: number) => {
      const page = await pdf.getPage(Math.min(pdf.numPages, Math.max(1, pageNum)));
      const viewport = page.getViewport({ scale: 2.0 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      }
      return canvas;
    },
  };
}

export async function importPdfFile(
  file: File,
  options: ImportOptions,
  onProgress?: ProgressCallback
): Promise<{ blocks: DocBlock[]; rawText: string; usedOcr: boolean }> {
  ensurePdfWorkerConfigured();
  onProgress?.('Reading PDF document...', 8);
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;

  const pageTexts: string[] = [];
  const allBlocks: DocBlock[] = [];
  let usedOcr = false;

  for (let p = 1; p <= pdf.numPages; p++) {
    onProgress?.(`Extracting PDF page ${p} of ${pdf.numPages}...`, Math.round((p / pdf.numPages) * 45));
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const stylesMap = (content.styles ?? {}) as Record<string, { fontFamily?: string }>;
    const lineItems: PdfTextLineItem[] = [];
    for (const item of content.items) {
      if ('str' in item && 'transform' in item) {
        const w = 'width' in item && typeof item.width === 'number' ? item.width : item.str.length * 4.5;
        const h = 'height' in item && typeof item.height === 'number' && item.height > 0 ? item.height : 12;
        const fName = 'fontName' in item && typeof item.fontName === 'string' ? item.fontName : '';
        const fam = stylesMap[fName]?.fontFamily ?? '';
        const isBold = /bold|black|heavy|demi|semibold/i.test(`${fName} ${fam}`);
        lineItems.push({
          str: item.str,
          x: item.transform[4],
          y: item.transform[5],
          w,
          h,
          isBold,
        });
      }
    }
    const text = reconstructPdfPageLines(lineItems).trim();

    if (text.length >= 25) {
      pageTexts.push(text);
      if (options.mode === 'paragraphs-only') {
        allBlocks.push(...convertRawTextToBlocks(text, options));
      } else {
        const pdfScale = 2.0;
        const hiViewport = page.getViewport({ scale: pdfScale });
        const spatialTokens: SpatialToken[] = lineItems
          .filter((it) => it.str.trim())
          .map((it) => {
            const pt = hiViewport.convertToViewportPoint(it.x, it.y);
            const scaledH = it.h * pdfScale;
            const scaledW = Math.max(4, it.w) * pdfScale;
            const bottomY = pt[1];
            const topY = bottomY - scaledH;
            return {
              text: it.str.trim(),
              x0: pt[0],
              x1: pt[0] + scaledW,
              y0: topY,
              y1: bottomY,
              fontSize: scaledH,
              isBold: it.isBold,
            };
          });

        // Render vector PDF page at 2.2x to detect ALL bordered tables & header fill colors visually
        let pageVisionGrids: ReturnType<typeof analyzeAndPrepareVisionCanvas>['grids'] = [];
        if (typeof document !== 'undefined') {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = Math.ceil(hiViewport.width);
            canvas.height = Math.ceil(hiViewport.height);
            const ctx = canvas.getContext('2d');
            if (ctx) {
              await page.render({ canvasContext: ctx, viewport: hiViewport, canvas }).promise;
              const vis = analyzeAndPrepareVisionCanvas(canvas, false);
              pageVisionGrids = vis.grids;
            }
          } catch {
            pageVisionGrids = [];
          }
        }

        if (pageVisionGrids.length > 0 && spatialTokens.length > 0) {
          const mixed = reconstructMixedLayoutWithVisionGrid(spatialTokens, pageVisionGrids);
          allBlocks.push(...mixed);
        } else {
          const spatialBlocks = reconstructBlocksFromSpatialTokens(spatialTokens, {
            forceTable: options.mode === 'table-preferred',
          });
          if (spatialBlocks.length > 0) {
            allBlocks.push(...spatialBlocks);
          } else {
            allBlocks.push(...convertRawTextToBlocks(text, options));
          }
        }
      }
    } else {
      // Scanned PDF page -> render at 2.4x DPI to canvas & run hybrid Vision offline OCR
      usedOcr = true;
      onProgress?.(`Scanned PDF page ${p} detected — running Vision OCR...`, 50);
      const hiViewport = page.getViewport({ scale: 2.4 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(hiViewport.width);
      canvas.height = Math.ceil(hiViewport.height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport: hiViewport, canvas }).promise;
        const ocrRes = await runOfflineOcrDetailed(canvas, {
          enhanceContrast: options.enhanceContrast ?? true,
          forceTable: options.mode === 'table-preferred',
          profile: options.ocrProfile ?? 'auto',
          onProgress: (msg, pct) => onProgress?.(`Page ${p}/${pdf.numPages}: ${msg}`, pct),
        });
        if (ocrRes.text.trim()) pageTexts.push(ocrRes.text.trim());
        if (ocrRes.blocks.length > 0 && options.mode !== 'paragraphs-only') {
          allBlocks.push(...ocrRes.blocks);
        } else if (ocrRes.text.trim()) {
          allBlocks.push(...convertRawTextToBlocks(ocrRes.text, options));
        }
      }
    }
  }

  const combined = pageTexts.join('\n\n');
  onProgress?.('Done', 100);
  return { blocks: allBlocks, rawText: combined, usedOcr };
}

export async function importAnyDocument(
  file: File,
  options: ImportOptions,
  onProgress?: ProgressCallback
): Promise<{ blocks: DocBlock[]; summary: string; rawText?: string }> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv') || lower.endsWith('.tsv')) {
    onProgress?.('Parsing spreadsheet...', 40);
    const blocks = await importExcelFile(file);
    onProgress?.('Done', 100);
    return { blocks, summary: `Imported ${blocks.length} editable table(s) from ${file.name}.` };
  }

  if (lower.endsWith('.docx')) {
    onProgress?.('Parsing Word document (.docx)...', 40);
    const blocks = await importDocxFile(file);
    onProgress?.('Done', 100);
    return { blocks, summary: `Converted ${file.name} into ${blocks.length} editable block(s).` };
  }

  if (lower.endsWith('.rtf')) {
    onProgress?.('Parsing Rich Text document (.rtf)...', 45);
    const rawRtf = await file.text();
    const cleaned = rawRtf
      .replace(/\{\\[^{}]*\}/g, ' ')
      .replace(/\\par[d]?/g, '\n')
      .replace(/\\tab/g, '\t')
      .replace(/\\'([0-9a-fA-F]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\[a-z]+-?\d* ?/gi, '')
      .replace(/[{}]/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    const blocks = convertRawTextToBlocks(cleaned, options);
    onProgress?.('Done', 100);
    return { blocks, rawText: cleaned, summary: `Converted RTF ${file.name} into ${blocks.length} editable block(s).` };
  }

  if (lower.endsWith('.json')) {
    onProgress?.('Parsing structured JSON data...', 45);
    const rawJson = await file.text();
    try {
      const parsed = JSON.parse(rawJson) as unknown;
      let blocks: DocBlock[] = [];
      if (Array.isArray(parsed) && parsed.length > 0 && typeof parsed[0] === 'object' && parsed[0] !== null) {
        const keys = Array.from(new Set(parsed.flatMap((row) => Object.keys(row as Record<string, unknown>))));
        const matrix = [
          keys,
          ...parsed.map((row) =>
            keys.map((k) => {
              const v = (row as Record<string, unknown>)[k];
              return v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
            })
          ),
        ];
        blocks = [buildTableFromStringMatrix(matrix, file.name.replace(/\.[^.]+$/, ''))];
      } else if (parsed && typeof parsed === 'object') {
        const entries = Object.entries(parsed as Record<string, unknown>).map(([k, v]) => [
          k,
          v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v),
        ]);
        blocks = [buildTableFromStringMatrix([['Field / Key', 'Value'], ...entries], file.name.replace(/\.[^.]+$/, ''))];
      } else {
        blocks = convertRawTextToBlocks(rawJson, options);
      }
      onProgress?.('Done', 100);
      return { blocks, rawText: rawJson, summary: `Converted JSON ${file.name} into ${blocks.length} editable table(s).` };
    } catch {
      const blocks = convertRawTextToBlocks(rawJson, options);
      onProgress?.('Done', 100);
      return { blocks, rawText: rawJson, summary: `Converted ${file.name} as text (${blocks.length} block(s)).` };
    }
  }

  if (lower.endsWith('.xml')) {
    onProgress?.('Parsing XML data...', 45);
    const rawXml = await file.text();
    const cleaned = rawXml.replace(/<[^>]+>/g, '\t').replace(/[ \t]{2,}/g, '\t').replace(/\n\s*\n/g, '\n').trim();
    const blocks = convertRawTextToBlocks(cleaned, options);
    onProgress?.('Done', 100);
    return { blocks, rawText: cleaned, summary: `Converted XML ${file.name} into ${blocks.length} editable block(s).` };
  }

  if (lower.endsWith('.doc')) {
    onProgress?.('Extracting text from legacy Word (.doc)...', 45);
    const buf = await file.arrayBuffer();
    const text = new TextDecoder('latin1')
      .decode(new Uint8Array(buf))
      .replace(/[^\x20-\x7E\r\n\t]/g, ' ')
      .replace(/ {3,}/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length >= 4 && /[A-Za-z]{2}/.test(l))
      .join('\n');
    const blocks = convertRawTextToBlocks(text, options);
    onProgress?.('Done', 100);
    return { blocks, rawText: text, summary: `Extracted ${blocks.length} editable block(s) from legacy ${file.name}.` };
  }

  if (lower.endsWith('.pdf')) {
    const res = await importPdfFile(file, options, onProgress);
    return {
      blocks: res.blocks,
      rawText: res.rawText,
      summary: `Converted ${file.name} (${res.usedOcr ? 'OCR + ' : ''}PDF) into ${res.blocks.length} editable block(s).`,
    };
  }

  if (/\.(png|jpe?g|webp|bmp|gif|tiff?)$/i.test(lower)) {
    const res = await importImageWithOcr(file, options, onProgress);
    return {
      blocks: res.blocks,
      rawText: res.rawText,
      summary: `OCR extracted ${res.blocks.length} editable block(s) from ${file.name}.`,
    };
  }

  if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    onProgress?.('Parsing HTML document...', 50);
    const html = await file.text();
    const blocks = convertHtmlToBlocks(html);
    onProgress?.('Done', 100);
    return { blocks, summary: `Imported ${blocks.length} editable block(s) from ${file.name}.` };
  }

  // Plain text / Markdown
  onProgress?.('Converting text/markdown...', 50);
  const text = await file.text();
  const blocks = convertRawTextToBlocks(text, options);
  onProgress?.('Done', 100);
  return { blocks, rawText: text, summary: `Converted ${file.name} into ${blocks.length} editable block(s).` };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function normalizeCssColor(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const s = raw.trim().toLowerCase();
  if (!s || s === 'transparent' || s === 'inherit' || s === 'initial' || s === 'rgba(0, 0, 0, 0)') return undefined;
  if (/^#[0-9a-f]{3,6}$/i.test(s)) return s;
  const rgb = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/.exec(s);
  if (rgb) {
    return (
      '#' +
      [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
        .map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0'))
        .join('')
    );
  }
  return s;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
