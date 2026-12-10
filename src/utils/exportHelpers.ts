import type { ReportDocument, TableBlock } from '../types/document';
import { evaluateTable } from './formulaEngine';
import { getPageDimensionsMm, stripHtmlToText } from './paginationEngine';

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
    formatVersion: '1.0',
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

export function exportWordDocHtml(doc: ReportDocument, containerEl: HTMLElement | null) {
  if (!containerEl) return;
  const { widthMm, heightMm } = getPageDimensionsMm(
    doc.pageSetup.size,
    doc.pageSetup.orientation,
    doc.pageSetup.customSizeMm
  );
  const m = doc.pageSetup.margins;
  const clone = containerEl.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.no-print, .no-export').forEach((el) => el.remove());

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
<meta charset="utf-8" />
<title>${escapeXml(doc.title)}</title>
<style>
  @page {
    size: ${widthMm}mm ${heightMm}mm;
    margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;
  }
  body {
    font-family: ${doc.defaults.fontFamily};
    font-size: ${doc.defaults.baseFontSize}pt;
    color: ${doc.defaults.textColor};
    line-height: ${doc.defaults.lineHeight};
  }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; }
</style>
</head>
<body>
${clone.innerHTML}
</body>
</html>`;

  const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
  triggerDownload(blob, `${safeBaseName(doc.title)}.doc`);
}

/**
 * Exports all tables in the report to Microsoft Excel (.xls SpreadsheetML XML)
 * preserving numeric values, text, checkboxes (✓/✗), and standard table headings.
 */
export function exportExcelWorkbook(doc: ReportDocument) {
  const tables = doc.blocks.filter((b): b is TableBlock => b.type === 'table');
  if (tables.length === 0) {
    window.alert('No tables found in this report to export to Excel.');
    return;
  }

  const worksheetsXml = tables
    .map((tbl, idx) => {
      const sheetName = `Table_${idx + 1}`;
      const evaluated = evaluateTable(tbl.rows, tables);
      const rowsXml = tbl.rows
        .map((row, rIdx) => {
          const isHdr = tbl.hasHeaderRow && rIdx === 0;
          const cellsXml = row
            .map((cell, cIdx) => {
              const ev = evaluated[rIdx]?.[cIdx];
              const styleId = isHdr ? ' s:StyleID="Header"' : '';
              if (cell.kind === 'checkbox') {
                const sym =
                  cell.checkState === 'checked' ? '✓' : cell.checkState === 'crossed' ? '✗' : '☐';
                return `<Cell${styleId}><Data ss:Type="String">${escapeXml(sym)}</Data></Cell>`;
              }
              if (ev && typeof ev.value === 'number' && Number.isFinite(ev.value) && !ev.error) {
                return `<Cell${styleId}><Data ss:Type="Number">${ev.value}</Data></Cell>`;
              }
              const txt = ev?.display ?? cell.raw;
              return `<Cell${styleId}><Data ss:Type="String">${escapeXml(txt)}</Data></Cell>`;
            })
            .join('');
          return `<Row>${cellsXml}</Row>`;
        })
        .join('\n');

      return `<Worksheet ss:Name="${escapeXml(sheetName)}">
  <Table>
    ${rowsXml}
  </Table>
</Worksheet>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0"?>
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
  </Style>
 </Styles>
 ${worksheetsXml}
</Workbook>`;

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
  const { widthMm, heightMm } = getPageDimensionsMm(
    doc.pageSetup.size,
    doc.pageSetup.orientation,
    doc.pageSetup.customSizeMm
  );
  const clone = containerEl.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.no-print, .no-export').forEach((el) => el.remove());
  clone.querySelectorAll('[contenteditable]').forEach((el) => el.removeAttribute('contenteditable'));
  clone.querySelectorAll('input, textarea').forEach((el) => {
    const input = el as HTMLInputElement | HTMLTextAreaElement;
    const span = document.createElement('span');
    span.textContent = input.value;
    span.style.cssText = input.style.cssText;
    input.replaceWith(span);
  });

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
body { background: #e2e8f0; overflow: auto !important; padding: 24px 0; }
.page-zoom-wrapper { transform: none !important; display: flex; flex-direction: column; align-items: center; gap: 24px; }
@media print {
  @page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }
  body { background: #ffffff; padding: 0; }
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
