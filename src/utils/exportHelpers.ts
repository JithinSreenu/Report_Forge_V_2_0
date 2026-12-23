import type { ReportDocument, TableBlock } from '../types/document';
import { evaluateTable } from './formulaEngine';
import { getPageDimensionsMm, stripHtmlToText } from './paginationEngine';
import { sanitizeElementForOutput } from './printHelpers';

function safeBaseName(title: string): string {
  return (title || 'report').replace(/[^a-z0-9-_]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'report';
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Unique ReportForge native file format (.rfg)
 * Preserves 100% of document blocks, Excel formulas, checkboxes, page numbering, and watermarks.
 */
export function exportNativeRfg(doc: ReportDocument) {
  const payload = {
    format: 'ReportForge-Document',
    formatVersion: '2.0',
    exportedAt: new Date().toISOString(),
    document: doc,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/vnd.reportforge+json' });
  triggerDownload(blob, `${safeBaseName(doc.title)}.rfg`);
}

export function exportProjectJson(doc: ReportDocument) {
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
  triggerDownload(blob, `${safeBaseName(doc.title)}.rgen.json`);
}

/**
 * Converts a header/footer flex/grid band into a 3-column borderless Word-friendly table.
 * Returns empty string if all 3 slots are empty.
 */
function convertHfBandToWordTable(bandEl: Element | null, fontSize: string, color: string): string {
  if (!bandEl) return '';
  const left = (bandEl.querySelector('.hf-left')?.textContent || '').trim();
  const center = (bandEl.querySelector('.hf-center')?.textContent || '').trim();
  const right = (bandEl.querySelector('.hf-right')?.textContent || '').trim();
  if (!left && !center && !right) return '';
  return `<table style="width:100%;border-collapse:collapse;border:none;margin-bottom:6pt;font-size:${fontSize};color:${color};">
    <tr>
      <td style="border:none;border-bottom:0.5pt solid #cbd5e1;padding:2pt 0;text-align:left;width:33%;">${escapeXml(left)}</td>
      <td style="border:none;border-bottom:0.5pt solid #cbd5e1;padding:2pt 0;text-align:center;width:34%;">${escapeXml(center)}</td>
      <td style="border:none;border-bottom:0.5pt solid #cbd5e1;padding:2pt 0;text-align:right;width:33%;">${escapeXml(right)}</td>
    </tr>
  </table>`;
}

/**
 * Builds a clean, Microsoft Word–native (.doc) HTML document with:
 * - Separate Word sections for Portrait & Landscape pages (`@page WordSectionN`, `mso-page-orientation`)
 * - Print Layout view metadata (`<w:View>Print</w:View>`)
 * - Zero raw `<input>`, `<textarea>`, `<select>`, `<button>`, or placeholder leaks
 * - Bordered tables, TOC dot-leader tables, styled checklists, text boxes, and side-by-side signatures
 */
export function buildWordDocHtmlString(doc: ReportDocument, containerEl: HTMLElement): string {
  const m = doc.pageSetup.margins;
  const clone = sanitizeElementForOutput(containerEl, { forWord: true });

  // Convert TOC flex rows into Word-friendly 2-column tables
  clone.querySelectorAll('.toc-block').forEach((tocEl) => {
    const titleEl = tocEl.querySelector('.toc-title');
    const titleTxt = (titleEl?.textContent || 'Table of Contents (Index)').trim();
    const rows = Array.from(tocEl.querySelectorAll('.toc-row'));
    const tbl = document.createElement('table');
    tbl.setAttribute('style', 'width:100%;border-collapse:collapse;border:none;margin-top:6pt;');
    const tbody = document.createElement('tbody');
    rows.forEach((r) => {
      const spans = r.querySelectorAll(':scope > span');
      const label = (spans[0]?.textContent || '').trim();
      const pg = (spans[spans.length - 1]?.textContent || '').trim();
      const padLeft = (r as HTMLElement).style.paddingLeft || '0px';
      const tr = document.createElement('tr');
      const td1 = document.createElement('td');
      td1.textContent = label;
      td1.setAttribute(
        'style',
        `border:none;border-bottom:1pt dotted #cbd5e1;padding:3pt 4pt 3pt ${padLeft};font-size:10.5pt;color:#1e293b;`
      );
      const td2 = document.createElement('td');
      td2.textContent = pg;
      td2.setAttribute(
        'style',
        'border:none;border-bottom:1pt dotted #cbd5e1;padding:3pt 4pt;text-align:right;font-weight:700;color:#1e40af;width:36pt;font-size:10.5pt;'
      );
      tr.append(td1, td2);
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    const wrap = document.createElement('div');
    wrap.setAttribute(
      'style',
      'border:1pt solid #cbd5e1;padding:12pt 14pt;margin:8pt 0;background:#ffffff;'
    );
    const hdr = document.createElement('div');
    hdr.textContent = titleTxt;
    hdr.setAttribute(
      'style',
      'font-size:13pt;font-weight:700;color:#0f172a;border-bottom:1.5pt solid #1e40af;padding-bottom:4pt;margin-bottom:6pt;'
    );
    wrap.append(hdr, tbl);
    tocEl.replaceWith(wrap);
  });

  // Convert Checklist cards into clean Word bordered boxes
  clone.querySelectorAll('.checklist-box').forEach((chkEl) => {
    const items = Array.from(chkEl.querySelectorAll('.checklist-item-row'));
    const titleSpan = chkEl.querySelector('span, div');
    const titleTxt = (titleSpan?.textContent || 'Checklist').trim();
    const box = document.createElement('div');
    box.setAttribute(
      'style',
      'border:1pt solid #cbd5e1;padding:8pt 10pt;margin:6pt 0;background:#f8fafc;'
    );
    const hdr = document.createElement('div');
    hdr.textContent = titleTxt;
    hdr.setAttribute('style', 'font-weight:700;font-size:10.5pt;color:#0f172a;margin-bottom:4pt;');
    box.appendChild(hdr);
    items.forEach((it) => {
      const row = document.createElement('div');
      row.innerHTML = it.innerHTML;
      row.setAttribute('style', 'padding:2pt 0;font-size:10.5pt;color:#1e293b;');
      box.appendChild(row);
    });
    chkEl.replaceWith(box);
  });

  // Convert Signature grids into horizontal Word tables
  clone.querySelectorAll('.signature-grid').forEach((grid) => {
    const cards = Array.from(grid.querySelectorAll('.signature-card'));
    if (cards.length === 0) return;
    const tbl = document.createElement('table');
    tbl.setAttribute('style', 'width:100%;border-collapse:collapse;border:none;margin-top:10pt;');
    const tr = document.createElement('tr');
    const pct = Math.floor(100 / cards.length);
    cards.forEach((card) => {
      const td = document.createElement('td');
      td.innerHTML = card.innerHTML;
      td.setAttribute(
        'style',
        `width:${pct}%;border:0.75pt solid #cbd5e1;padding:8pt;vertical-align:bottom;text-align:center;font-size:9.5pt;`
      );
      tr.appendChild(td);
    });
    tbl.appendChild(tr);
    grid.replaceWith(tbl);
  });

  // Ensure report tables have explicit borders & solid headers for Microsoft Word
  clone.querySelectorAll('table.report-table').forEach((tbl) => {
    tbl.setAttribute('border', '1');
    tbl.setAttribute('cellspacing', '0');
    tbl.setAttribute('cellpadding', '5');
    (tbl as HTMLElement).style.borderCollapse = 'collapse';
    if (!(tbl as HTMLElement).style.width) {
      (tbl as HTMLElement).style.width = '100%';
    }
    tbl.querySelectorAll('th, td').forEach((cell) => {
      const el = cell as HTMLElement;
      if (!el.style.border) {
        el.style.border = '0.75pt solid #94a3b8';
      }
      if (!el.style.padding) {
        el.style.padding = '4pt 6pt';
      }
    });
  });

  const pageEls = Array.from(clone.querySelectorAll<HTMLElement>('.report-page'));
  const sectionCssParts: string[] = [];
  const bodyParts: string[] = [];

  if (pageEls.length === 0) {
    const dims = getPageDimensionsMm(doc.pageSetup.size, doc.pageSetup.orientation, doc.pageSetup.customSizeMm);
    sectionCssParts.push(`@page WordSection1 {
      size: ${dims.widthMm}mm ${dims.heightMm}mm;
      mso-page-orientation: ${doc.pageSetup.orientation};
      margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;
    }
    div.WordSection1 { page: WordSection1; }`);
    bodyParts.push(`<div class="WordSection1">${clone.innerHTML}</div>`);
  } else {
    pageEls.forEach((pg, idx) => {
      const orientAttr = pg.getAttribute('data-page-orientation');
      const orient: 'portrait' | 'landscape' =
        orientAttr === 'landscape'
          ? 'landscape'
          : orientAttr === 'portrait'
          ? 'portrait'
          : doc.pageSetup.orientation;
      const dims = getPageDimensionsMm(doc.pageSetup.size, orient, doc.pageSetup.customSizeMm);
      const secName = `WordSection${idx + 1}`;
      sectionCssParts.push(`@page ${secName} {
        size: ${dims.widthMm}mm ${dims.heightMm}mm;
        mso-page-orientation: ${orient};
        margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;
      }
      div.${secName} { page: ${secName}; }`);

      const hdrHtml = convertHfBandToWordTable(
        pg.querySelector('.page-header-band'),
        `${doc.pageSetup.headerFooter.fontSize}pt`,
        doc.pageSetup.headerFooter.color
      );
      const ftrHtml = convertHfBandToWordTable(
        pg.querySelector('.page-footer-band'),
        `${doc.pageSetup.headerFooter.fontSize}pt`,
        doc.pageSetup.headerFooter.color
      );
      const pnText = (pg.querySelector('.pn-text-pill')?.textContent || '').trim();
      const pnHtml = pnText
        ? `<div style="text-align:right;font-size:${doc.pageSetup.headerFooter.fontSize}pt;color:${doc.pageSetup.headerFooter.color};margin-top:6pt;">${escapeXml(pnText)}</div>`
        : '';
      const contentHtml = pg.querySelector('.report-page-content')?.innerHTML ?? '';

      if (idx > 0) {
        bodyParts.push(
          `<br clear="all" style="page-break-before:always;mso-break-type:section-break" />`
        );
      }
      bodyParts.push(
        `<div class="${secName}">${hdrHtml}${contentHtml}${ftrHtml}${pnHtml}</div>`
      );
    });
  }

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns:v="urn:schemas-microsoft-com:vml"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<meta name="ProgId" content="Word.Document" />
<title>${escapeXml(doc.title)}</title>
<!--[if gte mso 9]><xml>
 <w:WordDocument>
  <w:View>Print</w:View>
  <w:Zoom>100</w:Zoom>
  <w:DoNotOptimizeForBrowser/>
 </w:WordDocument>
</xml><![endif]-->
<style>
  ${sectionCssParts.join('\n  ')}
  body {
    font-family: ${doc.defaults.fontFamily};
    font-size: ${doc.defaults.baseFontSize}pt;
    color: ${doc.defaults.textColor};
    line-height: ${doc.defaults.lineHeight};
    background: #ffffff;
    margin: 0;
    padding: 0;
  }
  p, div { margin-top: 0; margin-bottom: 4pt; }
  h1 { font-size: 18pt; color: #0f172a; margin: 8pt 0 4pt 0; }
  h2 { font-size: 14pt; color: #1e3a8a; margin: 6pt 0 3pt 0; }
  h3 { font-size: 12pt; color: #1e40af; margin: 5pt 0 2pt 0; }
  table { border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
  th, td { vertical-align: top; }
  .textbox-frame { border: 1.5pt solid #1e40af; background: #f8fafc; padding: 8pt 10pt; margin: 6pt 0; }
  .callout-box { border-left: 3pt solid #1e40af; background: #eff6ff; padding: 6pt 10pt; margin: 6pt 0; }
  .stamp-frame { display: inline-block; border: 2pt solid #b91c1c; padding: 4pt 10pt; color: #b91c1c; font-weight: 700; text-align: center; }
  .report-table-caption { font-size: 9.5pt; font-weight: 700; color: #334155; margin-bottom: 3pt; }
</style>
</head>
<body>
${bodyParts.join('\n')}
</body>
</html>`;
}

export function exportWordDocHtml(doc: ReportDocument, containerEl: HTMLElement | null) {
  if (!containerEl) return;
  const html = buildWordDocHtmlString(doc, containerEl);
  const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
  triggerDownload(blob, `${safeBaseName(doc.title)}.doc`);
}

function sanitizeSheetName(name: string, fallback: string, used: Set<string>): string {
  const cleaned = (name || fallback).replace(/[\\/*?:[\]]/g, '').trim().slice(0, 28) || fallback;
  let candidate = cleaned;
  let n = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${cleaned.slice(0, 25)}_${n++}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Exports all tables in the report to Microsoft Excel (.xls SpreadsheetML XML)
 * preserving numeric values, text, checkboxes (✓/✗), merged cells, borders, column widths, and table captions.
 */
export function buildExcelWorkbookXml(doc: ReportDocument): string | null {
  const tables = doc.blocks.filter((b): b is TableBlock => b.type === 'table');
  if (tables.length === 0) return null;

  const usedNames = new Set<string>();
  const worksheetsXml = tables
    .map((tbl, idx) => {
      const sheetName = sanitizeSheetName(tbl.caption, `Table_${idx + 1}`, usedNames);
      const evaluated = evaluateTable(tbl.rows, tables);
      const colCount = Math.max(1, tbl.rows[0]?.length ?? 1);
      const colsXml = Array.from({ length: colCount }, (_, cIdx) => {
        const pct = tbl.colWidths[cIdx] ?? 100 / colCount;
        const ptWidth = Math.max(60, Math.round(pct * 5.2));
        return `<Column ss:Width="${ptWidth}"/>`;
      }).join('');

      const rowsXml = tbl.rows
        .map((row, rIdx) => {
          const isHdr = tbl.hasHeaderRow && rIdx === 0;
          const cellsXml: string[] = [];
          row.forEach((cell, cIdx) => {
            if (cell.mergedInto) return;
            const ev = evaluated[rIdx]?.[cIdx];
            const styleId = isHdr ? ' s:StyleID="Header"' : rIdx % 2 === 0 ? ' ss:StyleID="AltRow"' : ' ss:StyleID="Cell"';
            const fixedStyle = styleId.replace('s:StyleID=', 'ss:StyleID=');
            const mergeAttrs = [
              cell.colSpan && cell.colSpan > 1 ? ` ss:MergeAcross="${cell.colSpan - 1}"` : '',
              cell.rowSpan && cell.rowSpan > 1 ? ` ss:MergeDown="${cell.rowSpan - 1}"` : '',
              ` ss:Index="${cIdx + 1}"`,
            ].join('');

            if (cell.kind === 'checkbox') {
              const sym =
                cell.checkState === 'checked' ? '✓' : cell.checkState === 'crossed' ? '✗' : '☐';
              cellsXml.push(`<Cell${mergeAttrs}${fixedStyle}><Data ss:Type="String">${escapeXml(sym)}</Data></Cell>`);
            } else if (ev && typeof ev.value === 'number' && Number.isFinite(ev.value) && !ev.error) {
              cellsXml.push(`<Cell${mergeAttrs}${fixedStyle}><Data ss:Type="Number">${ev.value}</Data></Cell>`);
            } else {
              const txt = ev?.display ?? cell.raw;
              cellsXml.push(`<Cell${mergeAttrs}${fixedStyle}><Data ss:Type="String">${escapeXml(txt)}</Data></Cell>`);
            }
          });
          return `<Row>${cellsXml.join('')}</Row>`;
        })
        .join('\n');

      return `<Worksheet ss:Name="${escapeXml(sheetName)}">
  <Table>
    ${colsXml}
    ${rowsXml}
  </Table>
</Worksheet>`;
    })
    .join('\n');

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Font ss:FontName="Calibri" ss:Size="11"/>
  </Style>
  <Style ss:ID="Header">
   <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#1E3A5F" ss:Pattern="Solid"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#94A3B8"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#94A3B8"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#94A3B8"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#94A3B8"/>
   </Borders>
  </Style>
  <Style ss:ID="Cell">
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
   </Borders>
  </Style>
  <Style ss:ID="AltRow">
   <Interior ss:Color="#F8FAFC" ss:Pattern="Solid"/>
   <Borders>
    <Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
    <Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/>
   </Borders>
  </Style>
 </Styles>
 ${worksheetsXml}
</Workbook>`;
}

export function exportExcelWorkbook(doc: ReportDocument) {
  const xml = buildExcelWorkbookXml(doc);
  if (!xml) {
    window.alert('No tables found in this report to export to Excel.');
    return;
  }
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel' });
  triggerDownload(blob, `${safeBaseName(doc.title)}.xls`);
}

export function exportCsvTables(doc: ReportDocument) {
  const tables = doc.blocks.filter((b): b is TableBlock => b.type === 'table');
  if (tables.length === 0) {
    window.alert('No tables found in this report to export as CSV.');
    return;
  }

  const csvParts = tables.map((tbl, idx) => {
    const evaluated = evaluateTable(tbl.rows, tables);
    const title = tbl.caption || `Table ${idx + 1}`;
    const lines = tbl.rows.map((row, rIdx) =>
      row
        .map((_, cIdx) => {
          const val = evaluated[rIdx]?.[cIdx]?.display ?? '';
          return `"${String(val).replace(/"/g, '""')}"`;
        })
        .join(',')
    );
    return `"${title.replace(/"/g, '""')}"\n${lines.join('\n')}`;
  });

  const blob = new Blob(['\ufeff', csvParts.join('\n\n')], { type: 'text/csv;charset=utf-8' });
  triggerDownload(blob, `${safeBaseName(doc.title)}.csv`);
}

export function exportStandaloneReportHtml(doc: ReportDocument, containerEl: HTMLElement | null) {
  if (!containerEl) return;
  const port = getPageDimensionsMm(doc.pageSetup.size, 'portrait', doc.pageSetup.customSizeMm);
  const land = getPageDimensionsMm(doc.pageSetup.size, 'landscape', doc.pageSetup.customSizeMm);
  const clone = sanitizeElementForOutput(containerEl);

  const styles = Array.from(document.querySelectorAll('style'))
    .map((s) => s.textContent ?? '')
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeXml(doc.title)}</title>
<style>
${styles}
html, body { background: #e2e8f0; overflow: auto !important; padding: 24px 0; margin: 0; }
.page-zoom-wrapper { transform: none !important; display: flex; flex-direction: column; align-items: center; gap: 24px; }
@media print {
  @page { margin: 0; }
  @page rfg_portrait { size: ${port.widthMm}mm ${port.heightMm}mm; margin: 0; }
  @page rfg_landscape { size: ${land.widthMm}mm ${land.heightMm}mm; margin: 0; }
  html, body { background: #ffffff !important; padding: 0 !important; margin: 0 !important; }
  .page-zoom-wrapper { display: block !important; gap: 0 !important; }
}
</style>
</head>
<body>
  <div class="page-zoom-wrapper">
    ${clone.innerHTML}
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerDownload(blob, `${safeBaseName(doc.title)}_report.html`);
}

export function exportMarkdownReport(doc: ReportDocument) {
  const lines: string[] = [`# ${doc.title}`, ''];
  const allTables = doc.blocks.filter((b): b is TableBlock => b.type === 'table');

  for (const b of doc.blocks) {
    switch (b.type) {
      case 'cover':
        lines.push(`**${b.badge}**  `);
        lines.push(`# ${b.title}`);
        lines.push(`_${b.subtitle}_`);
        lines.push(`- Organization: ${b.organization}`);
        lines.push(`- Author: ${b.author}`);
        lines.push(`- Date: ${b.date} | ID: ${b.docId} | Version: ${b.version}`);
        lines.push('');
        break;
      case 'heading':
        lines.push(`${'#'.repeat(b.level)} ${stripHtmlToText(b.html)}`, '');
        break;
      case 'paragraph': {
        const txt = stripHtmlToText(b.html);
        if (b.listType === 'bullet') lines.push(`- ${txt}`);
        else if (b.listType === 'numbered') lines.push(`1. ${txt}`);
        else lines.push(txt, '');
        break;
      }
      case 'checklist':
        lines.push(`**${b.title}**`);
        for (const it of b.items) {
          const mark = it.state === 'checked' ? '[x]' : it.state === 'crossed' ? '[✗]' : '[ ]';
          lines.push(`- ${mark} ${it.text}`);
        }
        lines.push('');
        break;
      case 'table': {
        if (b.caption) lines.push(`*${b.caption}*`);
        const ev = evaluateTable(b.rows, allTables);
        b.rows.forEach((row, rIdx) => {
          const cols = row.map((_, cIdx) => (ev[rIdx]?.[cIdx]?.display ?? '').replace(/\|/g, '\\|'));
          lines.push(`| ${cols.join(' | ')} |`);
          if (rIdx === 0) {
            lines.push(`| ${cols.map(() => '---').join(' | ')} |`);
          }
        });
        lines.push('');
        break;
      }
      case 'callout':
        lines.push(`> **${b.title}**: ${stripHtmlToText(b.html)}`, '');
        break;
      case 'textbox':
        lines.push(`> ${stripHtmlToText(b.html)}`, '');
        break;
      case 'stamp':
        lines.push(`**[STAMP: ${b.text}]** _${b.subtext}_`, '');
        break;
      case 'revision':
        lines.push(`### ${b.title}`);
        lines.push('| Rev | Date | Author | Summary | Approved By |');
        lines.push('| --- | --- | --- | --- | --- |');
        for (const e of b.entries) {
          lines.push(`| ${e.version} | ${e.date} | ${e.author} | ${e.summary} | ${e.approvedBy} |`);
        }
        lines.push('');
        break;
      case 'chart':
        lines.push(`**[CHART: ${b.title || 'Chart'} (${b.chartKind.toUpperCase()})]**`, '');
        break;
      case 'qr':
        lines.push(`**[${b.mode === 'barcode' ? 'BARCODE' : 'QR CODE'}: ${b.value || doc.title}]** ${b.caption || ''}`, '');
        break;
      case 'list-items':
        lines.push(`### ${b.title}`, '');
        break;
      case 'divider':
        lines.push('---', '');
        break;
      case 'pagebreak':
        lines.push('\n---\n');
        break;
    }
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  triggerDownload(blob, `${safeBaseName(doc.title)}.md`);
}

function escapeXml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
