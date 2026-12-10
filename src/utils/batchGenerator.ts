import * as XLSX from 'xlsx';
import type { ReportDocument } from '../types/document';
import { evaluateTable } from './formulaEngine';
import { cloneBlockWithFreshIds } from './templateLibrary';

export interface BatchRowRecord {
  [colName: string]: string;
}

export function parseBatchSpreadsheetFile(buffer: ArrayBuffer, fileName: string): {
  headers: string[];
  rows: BatchRowRecord[];
} {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return { headers: [], rows: [] };
  const sheet = wb.Sheets[sheetName];
  const aoa = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(sheet, { header: 1 });
  if (aoa.length < 2) {
    // Also check TSV/CSV fallback
    if (fileName.toLowerCase().endsWith('.csv') || fileName.toLowerCase().endsWith('.tsv')) {
      return { headers: [], rows: [] };
    }
    return { headers: [], rows: [] };
  }
  const headers = (aoa[0] ?? []).map((h, i) => String(h ?? '').trim() || `Column_${i + 1}`);
  const rows: BatchRowRecord[] = [];
  for (let r = 1; r < aoa.length; r++) {
    const rawRow = aoa[r] ?? [];
    if (rawRow.every((c) => c === null || c === undefined || String(c).trim() === '')) continue;
    const rec: BatchRowRecord = {};
    headers.forEach((h, cIdx) => {
      rec[h] = rawRow[cIdx] !== null && rawRow[cIdx] !== undefined ? String(rawRow[cIdx]).trim() : '';
    });
    rows.push(rec);
  }
  return { headers, rows };
}

export function extractTemplatePlaceholders(doc: ReportDocument): string[] {
  const found = new Set<string>();
  const scan = (s: string) => {
    const re = /\{\{\s*([A-Za-z0-9_.\- ]+?)\s*\}\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s)) !== null) {
      found.add(m[1].trim());
    }
  };
  scan(doc.title);
  scan(doc.pageSetup.headerFooter.headerLeft);
  scan(doc.pageSetup.headerFooter.headerRight);
  scan(doc.pageSetup.headerFooter.footerLeft);
  for (const b of doc.blocks) {
    if (b.type === 'cover') {
      scan(b.title);
      scan(b.subtitle);
      scan(b.docId);
      scan(b.author);
      scan(b.organization);
    } else if (b.type === 'heading' || b.type === 'paragraph' || b.type === 'textbox') {
      scan(b.html);
    } else if (b.type === 'callout') {
      scan(b.title);
      scan(b.html);
    } else if (b.type === 'table') {
      scan(b.caption);
      b.rows.forEach((r) => r.forEach((c) => scan(c.raw)));
    }
  }
  return Array.from(found);
}

function replaceTokens(text: string, rec: BatchRowRecord): string {
  return text.replace(/\{\{\s*([A-Za-z0-9_.\- ]+?)\s*\}\}/g, (full, key: string) => {
    const trimmed = key.trim();
    const matchedKey =
      Object.keys(rec).find((k) => k.toLowerCase() === trimmed.toLowerCase()) ?? '';
    return matchedKey ? rec[matchedKey] : full;
  });
}

export function instantiateBatchDocument(
  templateDoc: ReportDocument,
  row: BatchRowRecord,
  index: number
): ReportDocument {
  const doc = structuredClone(templateDoc);
  doc.id = `batch_${Date.now()}_${index}`;
  const rowTitle = row.Title || row.title || row.Name || row.name || row.Unit || row.Serial || '';
  const rowDocId = row.DocID || row.docId || row.ID || row.id || '';
  const rowAuthor = row.Author || row.author || row.Inspector || row.inspector || '';

  doc.title = replaceTokens(doc.title, row);
  if (rowTitle && !doc.title.includes(rowTitle)) {
    doc.title = `${doc.title} — ${rowTitle}`;
  }

  doc.pageSetup.headerFooter.headerLeft = replaceTokens(doc.pageSetup.headerFooter.headerLeft, row);
  doc.pageSetup.headerFooter.headerCenter = replaceTokens(doc.pageSetup.headerFooter.headerCenter, row);
  doc.pageSetup.headerFooter.headerRight = replaceTokens(doc.pageSetup.headerFooter.headerRight, row);
  doc.pageSetup.headerFooter.footerLeft = replaceTokens(doc.pageSetup.headerFooter.footerLeft, row);

  doc.blocks = doc.blocks.map((orig) => {
    const b = cloneBlockWithFreshIds(orig);
    if (b.type === 'cover') {
      b.title = replaceTokens(b.title, row);
      if (rowTitle && !b.title.includes(rowTitle)) b.title = `${b.title} (${rowTitle})`;
      b.subtitle = replaceTokens(b.subtitle, row);
      if (rowDocId) b.docId = rowDocId;
      else b.docId = `${replaceTokens(b.docId, row)}-${String(index + 1).padStart(2, '0')}`;
      if (rowAuthor) b.author = rowAuthor;
      b.organization = replaceTokens(b.organization, row);
    } else if (b.type === 'heading' || b.type === 'paragraph' || b.type === 'textbox') {
      b.html = replaceTokens(b.html, row);
    } else if (b.type === 'callout') {
      b.title = replaceTokens(b.title, row);
      b.html = replaceTokens(b.html, row);
    } else if (b.type === 'table') {
      b.caption = replaceTokens(b.caption, row);
      b.rows = b.rows.map((r) =>
        r.map((cell) => {
          if (cell.kind === 'checkbox') return cell;
          return { ...cell, raw: replaceTokens(cell.raw, row) };
        })
      );
    }
    return b;
  });

  // Also inject any matching column name into first empty cell next to matching header or label if needed
  return doc;
}

export function buildBatchPrintableHtml(docs: ReportDocument[]): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const sections = docs.map((d, dIdx) => {
    const allTables = d.blocks.filter((b): b is Extract<typeof b, { type: 'table' }> => b.type === 'table');
    const bodyHtml = d.blocks
      .map((b) => {
        if (b.type === 'cover') {
          return `<div style="border:1px solid #cbd5e1;padding:24px;border-radius:6px;margin-bottom:18px;">
            <div style="font-size:10pt;font-weight:700;color:#1e40af">${esc(b.badge)}</div>
            <h1 style="margin:8px 0">${esc(b.title)}</h1>
            <p style="color:#475569">${esc(b.subtitle)}</p>
            <div style="font-size:10pt;color:#334155">ID: <b>${esc(b.docId)}</b> | Author: <b>${esc(b.author)}</b> | Version: <b>${esc(b.version)}</b> | Date: ${esc(b.date)}</div>
          </div>`;
        }
        if (b.type === 'heading') {
          return `<h${b.level}>${b.html}</h${b.level}>`;
        }
        if (b.type === 'paragraph' || b.type === 'textbox') {
          return `<p>${b.html}</p>`;
        }
        if (b.type === 'table') {
          const ev = evaluateTable(b.rows, allTables);
          const trs = b.rows
            .map(
              (r, ri) =>
                `<tr>${r
                  .map((cell, ci) => {
                    if (cell.mergedInto) return '';
                    const tag = b.hasHeaderRow && ri === 0 ? 'th' : 'td';
                    const txt = cell.kind === 'checkbox'
                      ? (cell.checkState === 'checked' ? '✓' : cell.checkState === 'crossed' ? '✗' : '☐')
                      : esc(ev[ri]?.[ci]?.display ?? cell.raw);
                    return `<${tag} style="border:1px solid #cbd5e1;padding:6px 8px;text-align:${cell.align}">${txt}</${tag}>`;
                  })
                  .join('')}</tr>`
            )
            .join('');
          return `${b.caption ? `<div style="font-weight:700;margin:8px 0 4px">${esc(b.caption)}</div>` : ''}
            <table style="width:100%;border-collapse:collapse;margin-bottom:14px">${trs}</table>`;
        }
        if (b.type === 'revision') {
          const trs = b.entries
            .map(
              (e) =>
                `<tr><td style="border:1px solid #cbd5e1;padding:5px">${esc(e.version)}</td><td style="border:1px solid #cbd5e1;padding:5px">${esc(e.date)}</td><td style="border:1px solid #cbd5e1;padding:5px">${esc(e.author)}</td><td style="border:1px solid #cbd5e1;padding:5px">${esc(e.summary)}</td><td style="border:1px solid #cbd5e1;padding:5px">${esc(e.approvedBy)}</td></tr>`
            )
            .join('');
          return `<h4>${esc(b.title)}</h4><table style="width:100%;border-collapse:collapse;font-size:10pt"><tr><th style="border:1px solid #cbd5e1;padding:5px">Version</th><th style="border:1px solid #cbd5e1;padding:5px">Date</th><th style="border:1px solid #cbd5e1;padding:5px">Author</th><th style="border:1px solid #cbd5e1;padding:5px">Summary</th><th style="border:1px solid #cbd5e1;padding:5px">Approved By</th></tr>${trs}</table>`;
        }
        return '';
      })
      .join('\n');

    return `<section style="${dIdx < docs.length - 1 ? 'page-break-after:always;' : ''}font-family:${d.defaults.fontFamily};padding:18mm;color:${d.defaults.textColor};">
      ${bodyHtml}
    </section>`;
  });

  return `<!doctype html><html><head><meta charset="utf-8"><title>Batch Reports (${docs.length})</title>
  <style>@page{size:A4;margin:0}body{margin:0;background:#fff;color:#0f172a;font-family:Calibri,Arial,sans-serif;}</style>
  </head><body>${sections.join('\n')}</body></html>`;
}
