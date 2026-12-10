import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Layers, Printer, X } from 'lucide-react';
import type { ReportDocument } from '../types/document';
import {
  buildBatchPrintableHtml,
  extractTemplatePlaceholders,
  instantiateBatchDocument,
  parseBatchSpreadsheetFile,
  type BatchRowRecord,
} from '../utils/batchGenerator';
import { loadTemplateLibrary } from '../utils/templateLibrary';

interface BatchReportModalProps {
  currentDoc: ReportDocument;
  onLoadSingleBatchDoc: (doc: ReportDocument) => void;
  onClose: () => void;
}

export const BatchReportModal: React.FC<BatchReportModalProps> = ({
  currentDoc,
  onLoadSingleBatchDoc,
  onClose,
}) => {
  const reportTemplates = useMemo(
    () => loadTemplateLibrary().filter((item) => item.kind === 'report'),
    []
  );

  const [selectedSource, setSelectedSource] = useState<string>('CURRENT');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<BatchRowRecord[]>([]);
  const [pasteCsv, setPasteCsv] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const baseDoc: ReportDocument = useMemo(() => {
    if (selectedSource === 'CURRENT') return currentDoc;
    const found = reportTemplates.find((t) => t.id === selectedSource);
    return found ? (found.payload as ReportDocument) : currentDoc;
  }, [currentDoc, reportTemplates, selectedSource]);

  const detectedPlaceholders = useMemo(() => extractTemplatePlaceholders(baseDoc), [baseDoc]);

  const generatedDocs = useMemo(
    () => rows.map((row, idx) => instantiateBatchDocument(baseDoc, row, idx)),
    [baseDoc, rows]
  );

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await file.arrayBuffer();
    const parsed = parseBatchSpreadsheetFile(buf, file.name);
    setHeaders(parsed.headers);
    setRows(parsed.rows);
    setStatusMsg(`Loaded ${parsed.rows.length} row(s) across ${parsed.headers.length} column(s) from ${file.name}.`);
    e.target.value = '';
  };

  const handleParseCsvText = (txt: string) => {
    setPasteCsv(txt);
    const lines = txt
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      setHeaders([]);
      setRows([]);
      return;
    }
    const delim = lines[0].includes('\t') ? '\t' : ',';
    const cols = lines[0].split(delim).map((s) => s.trim());
    const dataRows: BatchRowRecord[] = lines.slice(1).map((line) => {
      const parts = line.split(delim).map((s) => s.trim());
      const rec: BatchRowRecord = {};
      cols.forEach((h, i) => {
        rec[h] = parts[i] ?? '';
      });
      return rec;
    });
    setHeaders(cols);
    setRows(dataRows);
    setStatusMsg(`Parsed ${dataRows.length} report row(s).`);
  };

  const handleDownloadSampleCsv = () => {
    const cols = Array.from(
      new Set(['DocID', 'Title', 'Author', 'Unit', ...detectedPlaceholders])
    );
    const sample1 = cols.map((c, i) => (c === 'DocID' ? 'RPT-101' : c === 'Title' ? 'Unit A Inspection' : c === 'Author' ? 'Inspector 1' : `Val_${i + 1}`));
    const sample2 = cols.map((c, i) => (c === 'DocID' ? 'RPT-102' : c === 'Title' ? 'Unit B Inspection' : c === 'Author' ? 'Inspector 2' : `Val_${i + 10}`));
    const csv = [cols.join(','), sample1.join(','), sample2.join(',')].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'batch_report_sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintAllBatch = () => {
    if (generatedDocs.length === 0) return;
    const html = buildBatchPrintableHtml(generatedDocs);
    const win = window.open('', '_blank', 'width=960,height=780');
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      setTimeout(() => win.print(), 300);
    } else {
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `batch_reports_${generatedDocs.length}.html`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleDownloadWordBatch = () => {
    if (generatedDocs.length === 0) return;
    const html = buildBatchPrintableHtml(generatedDocs);
    const blob = new Blob([`\ufeff${html}`], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `batch_reports_${generatedDocs.length}.doc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div className="modal-card" style={{ width: 740, maxHeight: '90vh' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Layers size={17} /> Batch Multi-Report Generator (Excel / CSV)
          </span>
          <button type="button" className="tool-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ fontSize: 12.5, background: '#eff6ff', border: '1px solid #bfdbfe', padding: 10, borderRadius: 6, color: '#1e3a8a' }}>
            Generate multiple numbered reports in one step from an Excel/CSV sheet. Columns map automatically to{' '}
            <code>{'{{ColumnName}}'}</code> placeholders plus <code>DocID</code>, <code>Title</code>, and <code>Author</code>.
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10, alignItems: 'end' }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                Base Report Template
              </label>
              <select
                className="tool-select"
                style={{ width: '100%', height: 32 }}
                value={selectedSource}
                onChange={(e) => setSelectedSource(e.target.value)}
              >
                <option value="CURRENT">Current Open Report: {currentDoc.title}</option>
                {reportTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    [{t.className}] {t.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="tool-btn"
              style={{ height: 32, border: '1px solid #cbd5e1' }}
              onClick={handleDownloadSampleCsv}
            >
              <Download size={13} /> Sample CSV
            </button>
          </div>

          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <label className="top-btn primary" style={{ cursor: 'pointer' }}>
              <FileSpreadsheet size={14} /> Upload Excel / CSV Sheet
              <input type="file" accept=".xlsx,.xls,.csv,.tsv" hidden onChange={handleUploadFile} />
            </label>
            {detectedPlaceholders.length > 0 && (
              <span style={{ fontSize: 11.5, color: '#475569' }}>
                Detected placeholders: <code>{detectedPlaceholders.map((p) => `{{${p}}}`).join(', ')}</code>
              </span>
            )}
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
              Or Paste CSV / Tab-Separated Rows Directly:
            </label>
            <textarea
              rows={4}
              className="tool-input"
              style={{ width: '100%', height: 'auto', padding: 8, fontFamily: 'Consolas, monospace', fontSize: 11.5 }}
              value={pasteCsv}
              onChange={(e) => handleParseCsvText(e.target.value)}
              placeholder={'DocID,Title,Author\nRPT-101,C32 Batch A,Alex\nRPT-102,C32 Batch B,Sam'}
            />
          </div>

          {statusMsg && (
            <div style={{ fontSize: 12, color: '#15803d', fontWeight: 600 }}>{statusMsg}</div>
          )}

          {generatedDocs.length > 0 && (
            <div style={{ border: '1px solid #cbd5e1', borderRadius: 6, maxHeight: 190, overflowY: 'auto' }}>
              <table className="report-table grid-lines" style={{ fontSize: 11.5 }}>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Generated Report Title</th>
                    {headers.slice(0, 3).map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                    <th>Preview</th>
                  </tr>
                </thead>
                <tbody>
                  {generatedDocs.map((gd, idx) => (
                    <tr key={gd.id}>
                      <td>{idx + 1}</td>
                      <td>{gd.title}</td>
                      {headers.slice(0, 3).map((h) => (
                        <td key={h}>{rows[idx]?.[h]}</td>
                      ))}
                      <td>
                        <button
                          type="button"
                          className="tool-btn"
                          style={{ height: 22, fontSize: 11 }}
                          onClick={() => {
                            onLoadSingleBatchDoc(gd);
                            onClose();
                          }}
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="tool-btn" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="tool-btn"
            style={{ border: '1px solid #cbd5e1' }}
            disabled={generatedDocs.length === 0}
            onClick={handleDownloadWordBatch}
          >
            <Download size={13} /> Export Combined Word (.doc)
          </button>
          <button
            type="button"
            className="top-btn primary"
            disabled={generatedDocs.length === 0}
            onClick={handlePrintAllBatch}
          >
            <Printer size={14} /> Print / PDF All ({generatedDocs.length})
          </button>
        </div>
      </div>
    </div>
  );
};
