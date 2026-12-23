import type { CellAlign, DocBlock, EvaluatedCell, TableBlock, TableCell, TextAlign } from '../types/document';
import { parseClipboardTableData } from './spatialTableParser';
import { createCell, nextId } from './tableOps';

function normalizeColor(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const s = raw.trim().toLowerCase();
  if (!s || s === 'transparent' || s === 'inherit' || s === 'initial' || s === 'windowtext' || s === 'auto') {
    return undefined;
  }
  if (s === 'none' || s === 'rgba(0, 0, 0, 0)' || s === 'rgba(0,0,0,0)') return undefined;
  if (/^#[0-9a-f]{3,8}$/i.test(s)) return s;
  const rgbMatch = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)$/);
  if (rgbMatch) {
    if (rgbMatch[4] !== undefined && Number(rgbMatch[4]) === 0) return undefined;
    const toHex = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
    return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }
  const named: Record<string, string> = {
    white: '#ffffff',
    black: '#000000',
    red: '#dc2626',
    blue: '#1d4ed8',
    navy: '#1e3a8a',
    green: '#15803d',
    yellow: '#facc15',
    orange: '#ea580c',
    purple: '#7e22ce',
    gray: '#64748b',
    grey: '#64748b',
    lightgray: '#e2e8f0',
    lightgrey: '#e2e8f0',
    silver: '#cbd5e1',
  };
  return named[s] ?? undefined;
}

function parseStyleMap(styleAttr: string | null | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!styleAttr) return map;
  for (const part of styleAttr.split(';')) {
    const colon = part.indexOf(':');
    if (colon <= 0) continue;
    const key = part.slice(0, colon).trim().toLowerCase();
    const val = part.slice(colon + 1).replace(/!important/gi, '').trim();
    if (key && val) map[key] = val;
  }
  return map;
}

function parseFontSizePt(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const s = raw.trim().toLowerCase();
  const num = parseFloat(s);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  let pt = num;
  if (s.endsWith('px')) pt = num * 0.75;
  else if (s.endsWith('em') || s.endsWith('rem')) pt = num * 11;
  else if (s.endsWith('pt')) pt = num;
  else if (s.endsWith('%')) pt = (num / 100) * 11;
  return Math.max(6, Math.min(48, Math.round(pt * 2) / 2));
}

function cleanFontFamily(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/\bmso-[^,;]+/gi, '').trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function normalizeCellAlign(raw: string | undefined): CellAlign | undefined {
  if (!raw) return undefined;
  const s = raw.trim().toLowerCase();
  if (s === 'center' || s === 'middle') return 'center';
  if (s === 'right' || s === 'end') return 'right';
  if (s === 'left' || s === 'start' || s === 'justify') return 'left';
  return undefined;
}

function normalizeTextAlign(raw: string | undefined): TextAlign | undefined {
  if (!raw) return undefined;
  const s = raw.trim().toLowerCase();
  if (s === 'center' || s === 'right' || s === 'justify' || s === 'left') return s;
  return undefined;
}

function extractCellTextWithNewlines(el: HTMLElement): string {
  const clone = el.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  clone.querySelectorAll('p, div').forEach((blk, idx, arr) => {
    if (idx < arr.length - 1) blk.append('\n');
  });
  return (clone.textContent ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function sanitizeInlineHtml(el: HTMLElement): string {
  const allowedTags = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL', 'STRIKE', 'BR', 'SPAN', 'FONT', 'A', 'CODE', 'SUB', 'SUP']);
  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const childEl = node as HTMLElement;
    const tag = childEl.tagName.toUpperCase();
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'META' || tag === 'LINK' || tag === 'XML') return '';
    if (tag === 'BR') return '<br>';
    const inner = Array.from(childEl.childNodes).map(walk).join('');
    if (!allowedTags.has(tag)) {
      if ((tag === 'P' || tag === 'DIV') && inner.trim()) return `${inner}<br>`;
      return inner;
    }
    const styles = parseStyleMap(childEl.getAttribute('style'));
    const keptStyleParts: string[] = [];
    const fg = normalizeColor(styles['color'] || (tag === 'FONT' ? childEl.getAttribute('color') : undefined));
    const bg = normalizeColor(styles['background-color'] || styles['background']);
    const ff = cleanFontFamily(styles['font-family'] || (tag === 'FONT' ? childEl.getAttribute('face') ?? undefined : undefined));
    const fsPt = parseFontSizePt(styles['font-size']);
    const fw = styles['font-weight'];
    const fi = styles['font-style'];
    const td = styles['text-decoration'] || styles['text-decoration-line'];
    if (fg) keptStyleParts.push(`color:${fg}`);
    if (bg) keptStyleParts.push(`background-color:${bg}`);
    if (ff) keptStyleParts.push(`font-family:${ff}`);
    if (fsPt) keptStyleParts.push(`font-size:${fsPt}pt`);
    if (fw && (fw === 'bold' || Number(fw) >= 600)) keptStyleParts.push('font-weight:700');
    if (fi === 'italic') keptStyleParts.push('font-style:italic');
    if (td && td.includes('underline')) keptStyleParts.push('text-decoration:underline');
    if (td && td.includes('line-through')) keptStyleParts.push('text-decoration:line-through');

    if (tag === 'A') {
      const href = childEl.getAttribute('href') || '';
      const safeHref = /^(https?:|mailto:|#)/i.test(href) ? href : '';
      return safeHref
        ? `<a href="${safeHref.replace(/"/g, '&quot;')}"${keptStyleParts.length ? ` style="${keptStyleParts.join(';')}"` : ''}>${inner}</a>`
        : inner;
    }
    if (tag === 'FONT') {
      return keptStyleParts.length ? `<span style="${keptStyleParts.join(';')}">${inner}</span>` : inner;
    }
    const outTag = tag === 'STRONG' ? 'b' : tag === 'EM' ? 'i' : tag.toLowerCase();
    return `<${outTag}${keptStyleParts.length ? ` style="${keptStyleParts.join(';')}"` : ''}>${inner}</${outTag}>`;
  };
  return Array.from(el.childNodes).map(walk).join('').replace(/(<br>\s*)+$/i, '').trim();
}

function detectCellCheckbox(rawText: string): 'checked' | 'crossed' | 'unchecked' | null {
  const t = rawText.trim();
  if (t === '✓' || t === '✔' || t === '☑') return 'checked';
  if (t === '✗' || t === '✘' || t === '✖') return 'crossed';
  if (t === '☐') return 'unchecked';
  return null;
}

/**
 * Parses an HTML `<table>` element (from Word, Excel, Google Docs, LibreOffice, or ReportForge)
 * preserving cell background colors, text colors, fonts, sizes, bold/italic/underline, alignment,
 * column widths, checkboxes, and rowSpan/colSpan merged cells.
 */
export function parseRichTableElement(tblEl: HTMLTableElement): TableBlock | null {
  const trEls = Array.from(tblEl.querySelectorAll('tr')).filter((tr) => tr.closest('table') === tblEl);
  if (trEls.length === 0) return null;

  // Compute grid dimensions handling rowSpan/colSpan occupancy
  const occupied = new Map<string, { r: number; c: number }>();
  const rows: TableCell[][] = [];
  let maxCols = 0;

  // Optional <col> width hints
  const colEls = Array.from(tblEl.querySelectorAll(':scope > colgroup > col, :scope > col'));
  const colWidthHints: number[] = colEls.map((c) => {
    const style = parseStyleMap(c.getAttribute('style'));
    const wStr = style['width'] || c.getAttribute('width') || '';
    const v = parseFloat(wStr);
    return Number.isFinite(v) && v > 0 ? v : 0;
  });

  const cellWidthHints: number[] = [];

  trEls.forEach((tr, rIdx) => {
    if (!rows[rIdx]) rows[rIdx] = [];
    const trStyles = parseStyleMap(tr.getAttribute('style'));
    const trBg = normalizeColor(trStyles['background-color'] || trStyles['background'] || tr.getAttribute('bgcolor'));
    const domCells = Array.from(tr.children).filter(
      (ch): ch is HTMLTableCellElement => ch.tagName === 'TD' || ch.tagName === 'TH'
    );

    let cIdx = 0;
    for (const domCell of domCells) {
      while (occupied.has(`${rIdx}:${cIdx}`)) {
        const anchor = occupied.get(`${rIdx}:${cIdx}`)!;
        rows[rIdx][cIdx] = { ...createCell(), mergedInto: anchor };
        cIdx++;
      }

      const cs = Math.max(1, Number(domCell.getAttribute('colspan') || 1) || 1);
      const rs = Math.max(1, Number(domCell.getAttribute('rowspan') || 1) || 1);
      const cStyles = parseStyleMap(domCell.getAttribute('style'));
      const firstChild = domCell.querySelector<HTMLElement>('span, b, strong, i, em, u, p, font');
      const childStyles = firstChild ? parseStyleMap(firstChild.getAttribute('style')) : {};

      const bgColor = normalizeColor(
        cStyles['background-color'] ||
          cStyles['background'] ||
          cStyles['mso-shading'] ||
          domCell.getAttribute('bgcolor') ||
          trBg
      );
      const color = normalizeColor(
        cStyles['color'] ||
          childStyles['color'] ||
          domCell.querySelector('font[color]')?.getAttribute('color')
      );
      const fontFamily = cleanFontFamily(cStyles['font-family'] || childStyles['font-family']);
      const fontSize = parseFontSizePt(cStyles['font-size'] || childStyles['font-size']);

      const isTh = domCell.tagName === 'TH';
      const fw = (cStyles['font-weight'] || childStyles['font-weight'] || '').toLowerCase();
      const hasBoldTag = Boolean(domCell.querySelector('b, strong')) &&
        (domCell.querySelector('b, strong')?.textContent?.trim() === domCell.textContent?.trim());
      const bold = isTh || fw === 'bold' || Number(fw) >= 600 || hasBoldTag;

      const fi = (cStyles['font-style'] || childStyles['font-style'] || '').toLowerCase();
      const hasItalicTag = Boolean(domCell.querySelector('i, em')) &&
        (domCell.querySelector('i, em')?.textContent?.trim() === domCell.textContent?.trim());
      const italic = fi === 'italic' || hasItalicTag;

      const td = (cStyles['text-decoration'] || cStyles['text-decoration-line'] || childStyles['text-decoration'] || '').toLowerCase();
      const hasUTag = Boolean(domCell.querySelector('u')) &&
        (domCell.querySelector('u')?.textContent?.trim() === domCell.textContent?.trim());
      const underline = td.includes('underline') || hasUTag;

      const align = normalizeCellAlign(
        cStyles['text-align'] || childStyles['text-align'] || domCell.getAttribute('align') || undefined
      );

      if (rIdx === 0 && cs === 1) {
        const wRaw = cStyles['width'] || domCell.getAttribute('width') || '';
        const wNum = parseFloat(wRaw);
        if (Number.isFinite(wNum) && wNum > 0) cellWidthHints[cIdx] = wNum;
      }

      const text = extractCellTextWithNewlines(domCell);
      const chkState = detectCellCheckbox(text);

      const cell: TableCell = chkState
        ? {
            ...createCell({ kind: 'checkbox', checkState: chkState }),
            bgColor,
            align: align ?? 'center',
            colSpan: cs > 1 ? cs : undefined,
            rowSpan: rs > 1 ? rs : undefined,
          }
          : createCell({
              kind: 'text',
              raw: text,
              checkState: 'unchecked',
              checkLabel: '',
              bgColor,
              color,
              fontFamily,
              fontSize,
              bold: bold || undefined,
              italic: italic || undefined,
              underline: underline || undefined,
              align: align ?? (isTh ? 'center' : 'left'),
              wrapText: true,
              colSpan: cs > 1 ? cs : undefined,
              rowSpan: rs > 1 ? rs : undefined,
            });

      rows[rIdx][cIdx] = cell;

      for (let dr = 0; dr < rs; dr++) {
        for (let dc = 0; dc < cs; dc++) {
          if (dr === 0 && dc === 0) continue;
          occupied.set(`${rIdx + dr}:${cIdx + dc}`, { r: rIdx, c: cIdx });
        }
      }
      cIdx += cs;
    }

    while (occupied.has(`${rIdx}:${cIdx}`)) {
      const anchor = occupied.get(`${rIdx}:${cIdx}`)!;
      rows[rIdx][cIdx] = { ...createCell(), mergedInto: anchor };
      cIdx++;
    }
    maxCols = Math.max(maxCols, cIdx, rows[rIdx].length);
  });

  if (maxCols === 0 || rows.length === 0) return null;

  // Pad ragged rows to rectangular grid
  for (let r = 0; r < rows.length; r++) {
    while (rows[r].length < maxCols) {
      rows[r].push(createCell());
    }
  }

  // Normalize column widths
  const chosenHints = colWidthHints.length === maxCols && colWidthHints.some((v) => v > 0)
    ? colWidthHints
    : cellWidthHints.length === maxCols && cellWidthHints.some((v) => v > 0)
    ? cellWidthHints
    : [];
  const totalHint = chosenHints.reduce((a, b) => a + (b || 0), 0);
  const colWidths =
    totalHint > 0
      ? chosenHints.map((w) => Number((((w || totalHint / maxCols) / totalHint) * 100).toFixed(2)))
      : Array.from({ length: maxCols }, () => Number((100 / maxCols).toFixed(2)));

  const captionEl = tblEl.querySelector('caption');
  const firstRowHasHeader =
    Array.from(trEls[0].children).some((c) => c.tagName === 'TH') ||
    Boolean(rows[0].some((c) => c.bold && Boolean(c.bgColor)));

  return {
    id: nextId('tbl'),
    type: 'table',
    caption: captionEl?.textContent?.trim() ?? '',
    colWidths,
    rows,
    hasHeaderRow: firstRowHasHeader,
    striped: false,
    showGridLines: true,
    keepOnSinglePage: true,
  };
}

/**
 * Parses clipboard HTML (or TSV/CSV fallback) into a fully formatted TableBlock.
 */
export function parseRichClipboardTable(htmlData: string, plainText: string): TableBlock | null {
  if (htmlData && typeof DOMParser !== 'undefined' && /<table[\s>]/i.test(htmlData)) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlData, 'text/html');
    const tbl = doc.querySelector('table');
    if (tbl) {
      const rich = parseRichTableElement(tbl);
      if (rich) return rich;
    }
  }
  const matrix = parseClipboardTableData(htmlData, plainText);
  if (!matrix || matrix.length === 0) return null;
  const maxCols = Math.max(1, ...matrix.map((r) => r.length));
  const rows: TableCell[][] = matrix.map((r) =>
    Array.from({ length: maxCols }, (_, cIdx) => {
      const raw = (r[cIdx] ?? '').trim();
      const chk = detectCellCheckbox(raw);
      return chk ? createCell({ kind: 'checkbox', checkState: chk, align: 'center' }) : createCell({ raw });
    })
  );
  return {
    id: nextId('tbl'),
    type: 'table',
    caption: '',
    colWidths: Array.from({ length: maxCols }, () => Number((100 / maxCols).toFixed(2))),
    rows,
    hasHeaderRow: rows.length > 1,
    striped: true,
    showGridLines: true,
    keepOnSinglePage: true,
  };
}

/**
 * Parses rich multi-block clipboard HTML from Word, Excel, Google Docs, Webpages, or ReportForge
 * into native formatted DocBlocks (tables with styles & merges, headings, styled paragraphs, lists, callouts, images).
 */
export function parseRichClipboardBlocks(htmlData: string, plainText: string): DocBlock[] {
  if (!htmlData || typeof DOMParser === 'undefined' || !/<[a-z][\s\S]*>/i.test(htmlData)) {
    const trimmed = plainText.trim();
    if (!trimmed) return [];
    const tsvTable = parseClipboardTableData('', trimmed);
    if (tsvTable && tsvTable.length >= 2 && tsvTable[0].length >= 2 && trimmed.includes('\t')) {
      const tbl = parseRichClipboardTable('', trimmed);
      if (tbl) return [tbl];
    }
    return trimmed
      .split(/\r?\n\s*\r?\n/)
      .filter((p) => p.trim().length > 0)
      .map((para) => ({
        id: nextId('p'),
        type: 'paragraph' as const,
        html: para
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/\r?\n/g, '<br>'),
        align: 'left' as const,
        listType: 'none' as const,
        indent: 0,
      }));
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlData, 'text/html');
  const blocks: DocBlock[] = [];

  const pushElement = (el: HTMLElement) => {
    const tag = el.tagName.toUpperCase();
    if (['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'XML'].includes(tag)) return;

    if (tag === 'TABLE') {
      const tbl = parseRichTableElement(el as HTMLTableElement);
      if (tbl) blocks.push(tbl);
      return;
    }

    if (tag === 'H1' || tag === 'H2' || tag === 'H3') {
      const html = sanitizeInlineHtml(el);
      if (!html) return;
      const styles = parseStyleMap(el.getAttribute('style'));
      blocks.push({
        id: nextId('h'),
        type: 'heading',
        level: tag === 'H1' ? 1 : tag === 'H2' ? 2 : 3,
        html,
        align: normalizeTextAlign(styles['text-align']) ?? 'left',
        fontFamily: cleanFontFamily(styles['font-family']),
        fontSize: parseFontSizePt(styles['font-size']),
        color: normalizeColor(styles['color']),
      });
      return;
    }

    if (tag === 'UL' || tag === 'OL') {
      const listType = tag === 'UL' ? 'bullet' : 'numbered';
      Array.from(el.querySelectorAll(':scope > li')).forEach((li) => {
        const html = sanitizeInlineHtml(li as HTMLElement);
        if (!html) return;
        const styles = parseStyleMap(li.getAttribute('style'));
        blocks.push({
          id: nextId('p'),
          type: 'paragraph',
          html,
          align: normalizeTextAlign(styles['text-align']) ?? 'left',
          fontFamily: cleanFontFamily(styles['font-family']),
          fontSize: parseFontSizePt(styles['font-size']),
          color: normalizeColor(styles['color']),
          listType,
          indent: 0,
        });
      });
      return;
    }

    if (tag === 'BLOCKQUOTE') {
      const html = sanitizeInlineHtml(el);
      if (html) {
        blocks.push({
          id: nextId('cal'),
          type: 'callout',
          variant: 'info',
          title: 'Note',
          html,
        });
      }
      return;
    }

    if (tag === 'IMG') {
      const src = el.getAttribute('src') || '';
      if (src.startsWith('data:image/') || src.startsWith('https://') || src.startsWith('http://')) {
        blocks.push({
          id: nextId('img'),
          type: 'image',
          src,
          alt: el.getAttribute('alt') || 'Pasted Image',
          caption: el.getAttribute('alt') || '',
          widthPercent: 75,
          align: 'center',
        });
      }
      return;
    }

    if (tag === 'P' || tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE' || tag === 'MAIN') {
      const hasBlockChildren = Array.from(el.children).some((c) =>
        ['TABLE', 'H1', 'H2', 'H3', 'P', 'DIV', 'UL', 'OL', 'BLOCKQUOTE', 'SECTION', 'ARTICLE', 'IMG'].includes(
          c.tagName.toUpperCase()
        )
      );
      if (hasBlockChildren) {
        Array.from(el.childNodes).forEach((n) => {
          if (n.nodeType === Node.ELEMENT_NODE) {
            pushElement(n as HTMLElement);
          } else if (n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) {
            blocks.push({
              id: nextId('p'),
              type: 'paragraph',
              html: n.textContent.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;'),
              align: 'left',
              listType: 'none',
              indent: 0,
            });
          }
        });
        return;
      }
      const html = sanitizeInlineHtml(el);
      if (!html) return;
      const styles = parseStyleMap(el.getAttribute('style'));
      blocks.push({
        id: nextId('p'),
        type: 'paragraph',
        html,
        align: normalizeTextAlign(styles['text-align']) ?? 'left',
        fontFamily: cleanFontFamily(styles['font-family']),
        fontSize: parseFontSizePt(styles['font-size']),
        color: normalizeColor(styles['color']),
        listType: 'none',
        indent: 0,
      });
    }
  };

  Array.from(doc.body.childNodes).forEach((n) => {
    if (n.nodeType === Node.ELEMENT_NODE) {
      pushElement(n as HTMLElement);
    } else if (n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) {
      blocks.push({
        id: nextId('p'),
        type: 'paragraph',
        html: n.textContent.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;'),
        align: 'left',
        listType: 'none',
        indent: 0,
      });
    }
  });

  return blocks;
}

/**
 * Serializes a ReportForge table range into rich inline-styled HTML so copying preserves
 * colors, fills, fonts, sizes, bold/italic/underline, alignment, and merged cells in Word, Excel, and ReportForge.
 */
export function serializeTableSelectionToRichHtml(
  block: TableBlock,
  evaluated: EvaluatedCell[][],
  rMin: number,
  rMax: number,
  cMin: number,
  cMax: number
): string {
  const htmlRows: string[] = [];
  for (let r = rMin; r <= rMax; r++) {
    const rowSlice = block.rows[r];
    if (!rowSlice) continue;
    const isHdr = block.hasHeaderRow && r === 0;
    const cellsHtml: string[] = [];
    for (let c = cMin; c <= cMax; c++) {
      const cell = rowSlice[c];
      if (!cell || cell.mergedInto) continue;
      const styles: string[] = ['border:1px solid #94a3b8', 'padding:5px 7px'];
      if (cell.bgColor) styles.push(`background-color:${cell.bgColor}`);
      else if (isHdr) styles.push('background-color:#1e3a5f');
      if (cell.color) styles.push(`color:${cell.color}`);
      else if (isHdr) styles.push('color:#ffffff');
      if (cell.fontFamily) styles.push(`font-family:${cell.fontFamily}`);
      if (cell.fontSize) styles.push(`font-size:${cell.fontSize}pt`);
      if (cell.bold || isHdr) styles.push('font-weight:700');
      if (cell.italic) styles.push('font-style:italic');
      if (cell.underline) styles.push('text-decoration:underline');
      if (cell.align) styles.push(`text-align:${cell.align}`);

      const spans = [
        cell.colSpan && cell.colSpan > 1 ? ` colspan="${Math.min(cell.colSpan, cMax - c + 1)}"` : '',
        cell.rowSpan && cell.rowSpan > 1 ? ` rowspan="${Math.min(cell.rowSpan, rMax - r + 1)}"` : '',
      ].join('');
      const val =
        cell.kind === 'checkbox'
          ? cell.checkState === 'checked'
            ? '✓'
            : cell.checkState === 'crossed'
            ? '✗'
            : '☐'
          : (evaluated[r]?.[c]?.display ?? cell.raw);
      const escaped = String(val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br>');
      const tag = isHdr ? 'th' : 'td';
      cellsHtml.push(`<${tag}${spans} style="${styles.join(';')}">${escaped}</${tag}>`);
    }
    htmlRows.push(`<tr>${cellsHtml.join('')}</tr>`);
  }
  return `<table style="border-collapse:collapse;width:100%;"><tbody>${htmlRows.join('')}</tbody></table>`;
}
