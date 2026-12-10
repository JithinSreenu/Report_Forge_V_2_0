import React, { useState } from 'react';
import { Upload, X } from 'lucide-react';
import logoSvg from '../assets/reportforge-logo.svg';
import type { ReportDocument, WatermarkConfig } from '../types/document';
import { FORMULA_CATALOG } from '../utils/formulaCatalog';
import {
  createBlankStandardReport,
  createInspectionTemplate,
  createStandardReportDocument,
} from '../data/defaultReport';

export const ShortcutsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const sections = [
    {
      title: 'Universal & MS Office Editing Shortcuts',
      items: [
        ['Ctrl + B', 'Bold selected text'],
        ['Ctrl + I', 'Italic selected text'],
        ['Ctrl + U', 'Underline selected text'],
        ['Ctrl + Shift + X', 'Strikethrough text'],
        ['Ctrl + Z', 'Undo last change (unlimited across tables, text boxes & pages)'],
        ['Ctrl + Y / Ctrl + Shift + Z', 'Redo change (unlimited history)'],
        ['Ctrl + C / Ctrl + X / Ctrl + V', 'Copy / Cut / Paste text or selected object/block'],
        ['Ctrl + Alt + C / X / V', 'Copy / Cut / Paste entire active block anywhere'],
        ['Delete / Ctrl + Delete', 'Delete selected object/block (or clear selected table cell)'],
        ['Ctrl + A', 'Select all text in active block'],
        ['Ctrl + K', 'Insert Hyperlink on selected text'],
        ['Ctrl + F / Ctrl + H', 'Find & Replace in document'],
        ['Ctrl + S', 'Save Report (Auto-saved + Download .rgen.json)'],
        ['Ctrl + P', 'Print / Save as PDF (1:1 Page Alignment)'],
      ],
    },
    {
      title: 'Paragraph, Alignment & Headings',
      items: [
        ['Ctrl + L / E / R / J', 'Align Left / Center / Right / Justify (Text, Text Box, Cells)'],
        ['Ctrl + ] / Ctrl + [', 'Increase / Decrease Font Size (Text, Text Box, Table Cells)'],
        ['Ctrl + 1 / Ctrl + 5 / Ctrl + 2', 'Line Spacing 1.0× / 1.5× / 2.0×'],
        ['Ctrl + Alt + 1 / 2 / 3', 'Convert block to Heading 1 / 2 / 3'],
        ['Ctrl + Alt + 0 / Ctrl + Shift + N', 'Convert block to Normal Paragraph'],
        ['Ctrl + Shift + L', 'Toggle Bullet List'],
        ['Ctrl + Enter', 'Insert Manual Page Break'],
      ],
    },
    {
      title: 'Tables, Excel Formulas & Checkboxes',
      items: [
        ['F2 / Enter / Type', 'Edit cell (Enter commits & moves down one cell)'],
        ['Shift + Enter (in cell)', 'Insert a line break (newline) inside the current cell'],
        ['Tab / Shift + Tab', 'Move right / left across table cells (Tab at end adds row)'],
        ['Arrow Keys / Drag', 'Navigate cells or drag-select rectangular range for merge/styling'],
        ['Click cell while typing =', 'Insert clicked cell coordinate (e.g. B2) into formula'],
        ['Double-Click Table Border', 'Auto-fit column width or row height to content size'],
        ['Ctrl + D (Table Column)', 'Fill Down top value/formula with auto-shifted row refs'],
        ['Ctrl + V (On Page Canvas)', 'Paste screenshot image directly as Figure (then click OCR Scan Table)'],
        ['Space (on Checkbox cell)', 'Cycle Unchecked (☐) → Check (✓) → Cross (✗)'],
        ['1 / 2 / 0 (on Checkbox)', 'Set Check (✓) / Cross (✗) / Unchecked (☐)'],
        ['Right-Click Table Cell', 'Insert Row/Col, Merge/Split Cells, Wrap Text, Swap, Lock Fixed'],
      ],
    },
  ];

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div className="modal-card" style={{ width: 640 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>MS Office &amp; Universal Keyboard Shortcuts</span>
          <button type="button" className="tool-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          {sections.map((sec) => (
            <div key={sec.title}>
              <div style={{ fontWeight: 700, fontSize: 13, color: '#1e40af', marginBottom: 6 }}>
                {sec.title}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '210px 1fr', gap: '5px 12px', fontSize: 12.5 }}>
                {sec.items.map(([key, desc]) => (
                  <React.Fragment key={key}>
                    <code
                      style={{
                        background: '#f1f5f9',
                        padding: '2px 6px',
                        borderRadius: 4,
                        fontWeight: 600,
                        color: '#0f172a',
                      }}
                    >
                      {key}
                    </code>
                    <span style={{ color: '#334155' }}>{desc}</span>
                  </React.Fragment>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="modal-footer">
          <button type="button" className="top-btn primary" onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};

export const TemplatesModal: React.FC<{
  onSelect: (doc: ReportDocument) => void;
  onClose: () => void;
}> = ({ onSelect, onClose }) => {
  const templates = [
    {
      name: 'Standard Formal Report',
      desc: 'Cover Page + Automatic Index + Financial Table with live Excel formulas + Compliance Matrix with ✓/✗ marks + Signature Block. Page numbering starts on Page 2.',
      create: createStandardReportDocument,
    },
    {
      name: 'Technical Inspection & QA Report',
      desc: 'Focused audit & inspection template with scoring table, pass/fail check & cross marks, PASSRATE() formula, and corrective actions.',
      create: createInspectionTemplate,
    },
    {
      name: 'Blank Standard Report',
      desc: 'Clean standard A4 report setup (Calibri 11pt, 1" margins, Automatic Index, Page 1 of N numbering) ready for writing from scratch.',
      create: createBlankStandardReport,
    },
  ];

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Choose a Standard Report Template</span>
          <button type="button" className="tool-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          {templates.map((t) => (
            <div
              key={t.name}
              style={{
                border: '1px solid #cbd5e1',
                borderRadius: 8,
                padding: 14,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                background: '#f8fafc',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 14, color: '#0f172a' }}>{t.name}</div>
              <div style={{ fontSize: 12.5, color: '#475569', lineHeight: 1.4 }}>{t.desc}</div>
              <div style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="top-btn primary"
                  onClick={() => {
                    onSelect(t.create());
                    onClose();
                  }}
                >
                  Load Template
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const FindReplaceModal: React.FC<{
  onFindReplace: (findText: string, replaceText: string, replaceAll: boolean) => number;
  onClose: () => void;
}> = ({ onFindReplace, onClose }) => {
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div className="modal-card" style={{ width: 420 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Find &amp; Replace</span>
          <button type="button" className="tool-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Find:</label>
            <input
              autoFocus
              type="text"
              className="tool-input"
              style={{ width: '100%', height: 32 }}
              value={findText}
              onChange={(e) => setFindText(e.target.value)}
              placeholder="Text to find..."
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Replace with:</label>
            <input
              type="text"
              className="tool-input"
              style={{ width: '100%', height: 32 }}
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              placeholder="Replacement text..."
            />
          </div>
          {statusMsg && <div style={{ fontSize: 12, color: '#1e40af', fontWeight: 600 }}>{statusMsg}</div>}
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="tool-btn"
            onClick={() => {
              if (!findText) return;
              const count = onFindReplace(findText, replaceText, false);
              setStatusMsg(count > 0 ? 'Replaced 1 occurrence.' : 'No match found.');
            }}
          >
            Replace First
          </button>
          <button
            type="button"
            className="top-btn primary"
            onClick={() => {
              if (!findText) return;
              const count = onFindReplace(findText, replaceText, true);
              setStatusMsg(`Replaced ${count} occurrence(s).`);
            }}
          >
            Replace All
          </button>
        </div>
      </div>
    </div>
  );
};

export const WatermarkModal: React.FC<{
  watermark: WatermarkConfig;
  totalPages: number;
  onChange: (next: WatermarkConfig) => void;
  onClose: () => void;
}> = ({ watermark, totalPages, onChange, onClose }) => {
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({ ...watermark, enabled: true, kind: 'image', imageUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div className="modal-card" style={{ width: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span>Page Watermark (Text or Image)</span>
          <button type="button" className="tool-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={watermark.enabled}
              onChange={(e) => onChange({ ...watermark, enabled: e.target.checked })}
            />
            Enable Page Watermark
          </label>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={`tool-btn ${watermark.kind === 'text' ? 'active' : ''}`}
              onClick={() => onChange({ ...watermark, enabled: true, kind: 'text' })}
              style={{ flex: 1, border: '1px solid #cbd5e1' }}
            >
              Text Watermark
            </button>
            <button
              type="button"
              className={`tool-btn ${watermark.kind === 'image' ? 'active' : ''}`}
              onClick={() => onChange({ ...watermark, enabled: true, kind: 'image' })}
              style={{ flex: 1, border: '1px solid #cbd5e1' }}
            >
              Image / Logo Watermark
            </button>
          </div>

          {watermark.kind === 'text' ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px 90px', gap: 10 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Watermark Text</label>
                <input
                  type="text"
                  className="tool-input"
                  style={{ width: '100%' }}
                  value={watermark.text}
                  onChange={(e) => onChange({ ...watermark, enabled: true, text: e.target.value })}
                  placeholder="CONFIDENTIAL"
                />
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 6 }}>
                  {['CONFIDENTIAL', 'DRAFT', 'INTERNAL', 'APPROVED', 'COPY'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className="tool-btn"
                      style={{ fontSize: 10.5, height: 22, border: '1px solid #cbd5e1' }}
                      onClick={() => onChange({ ...watermark, enabled: true, text: preset })}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Size (pt)</label>
                <input
                  type="number"
                  min={18}
                  max={150}
                  className="tool-input"
                  style={{ width: '100%' }}
                  value={watermark.fontSize}
                  onChange={(e) => onChange({ ...watermark, fontSize: Math.max(18, Number(e.target.value) || 48) })}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Color</label>
                <input
                  type="color"
                  className="tool-input"
                  style={{ width: '100%', padding: 2 }}
                  value={watermark.color}
                  onChange={(e) => onChange({ ...watermark, color: e.target.value })}
                />
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <label className="tool-btn active" style={{ cursor: 'pointer', border: '1px solid #93c5fd' }}>
                  <Upload size={14} /> {watermark.imageUrl ? 'Change Watermark Image' : 'Upload Watermark Image'}
                  <input type="file" accept="image/*" hidden onChange={handleImageUpload} />
                </label>
                {watermark.imageUrl && (
                  <button
                    type="button"
                    className="tool-btn danger"
                    onClick={() => onChange({ ...watermark, imageUrl: '' })}
                  >
                    Remove Image
                  </button>
                )}
              </div>
              {watermark.imageUrl && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <img
                    src={watermark.imageUrl}
                    alt="Watermark preview"
                    style={{ maxHeight: 60, maxWidth: 120, objectFit: 'contain', opacity: watermark.opacity, border: '1px solid #e2e8f0', borderRadius: 4, padding: 4 }}
                  />
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 600 }}>
                      Image Width: {watermark.imageScale}% of page
                    </label>
                    <input
                      type="range"
                      min={15}
                      max={95}
                      value={watermark.imageScale}
                      onChange={(e) => onChange({ ...watermark, imageScale: Number(e.target.value) })}
                      style={{ width: '100%' }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                Opacity / Transparency: <strong>{Math.round(watermark.opacity * 100)}%</strong>
              </label>
              <input
                type="range"
                min={3}
                max={80}
                value={Math.round(watermark.opacity * 100)}
                onChange={(e) => onChange({ ...watermark, opacity: Number(e.target.value) / 100 })}
                style={{ width: '100%' }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                Rotation Angle: <strong>{watermark.rotation}°</strong>
              </label>
              <input
                type="range"
                min={-90}
                max={90}
                value={watermark.rotation}
                onChange={(e) => onChange({ ...watermark, rotation: Number(e.target.value) })}
                style={{ width: '100%' }}
              />
            </div>
          </div>

          <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 10 }}>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Apply Watermark To:</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <select
                className="tool-select"
                value={watermark.applyScope}
                onChange={(e) =>
                  onChange({ ...watermark, applyScope: e.target.value as WatermarkConfig['applyScope'] })
                }
              >
                <option value="all">All Pages (1 – {totalPages})</option>
                <option value="skip-first">Skip Cover / Page 1</option>
                <option value="range">Custom Page Range</option>
              </select>
              {watermark.applyScope === 'range' && (
                <>
                  <span style={{ fontSize: 12 }}>From Pg:</span>
                  <input
                    type="number"
                    min={1}
                    className="tool-input"
                    style={{ width: 54 }}
                    value={watermark.startPage}
                    onChange={(e) => onChange({ ...watermark, startPage: Math.max(1, Number(e.target.value) || 1) })}
                  />
                  <span style={{ fontSize: 12 }}>To Pg:</span>
                  <input
                    type="number"
                    min={1}
                    placeholder="End"
                    className="tool-input"
                    style={{ width: 60 }}
                    value={watermark.endPage ?? ''}
                    onChange={(e) =>
                      onChange({
                        ...watermark,
                        endPage: e.target.value.trim() === '' ? null : Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                  />
                </>
              )}
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="top-btn primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export const FormulaHelpModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="modal-backdrop no-print" onClick={onClose}>
    <div className="modal-card" style={{ width: 620 }} onClick={(e) => e.stopPropagation()}>
      <div className="modal-header">
        <span>Excel Formula Reference &amp; Cell Selection Guide</span>
        <button type="button" className="tool-btn" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className="modal-body">
        <div style={{ fontSize: 12.5, background: '#eff6ff', border: '1px solid #bfdbfe', padding: 10, borderRadius: 6, color: '#1e3a8a' }}>
          <strong>How to enter formulas:</strong> Type <code>=</code> in any table cell (or in the top <code>fx</code> Formula Bar), then <strong>click any cell</strong> or <strong>click-and-drag across cells</strong> to insert <code>B2</code> or <code>B2:B5</code> automatically! Cross-table formulas also work: <code>=T1.D6</code>, <code>=SUM(T1.D2:D5)</code>, or <code>=Table2!C4</code>.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '210px 1fr', gap: '6px 12px', fontSize: 12.5 }}>
          {FORMULA_CATALOG.map((f) => (
            <React.Fragment key={f.name}>
              <code style={{ background: '#f1f5f9', padding: '2px 6px', borderRadius: 4, fontWeight: 700, color: '#0f172a' }}>
                ={f.syntax}
              </code>
              <span style={{ color: '#334155' }}>{f.description}</span>
            </React.Fragment>
          ))}
        </div>
      </div>
      <div className="modal-footer">
        <button type="button" className="top-btn primary" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  </div>
);

export const AboutModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="modal-backdrop no-print" onClick={onClose}>
    <div className="modal-card" style={{ width: 460 }} onClick={(e) => e.stopPropagation()}>
      <div className="modal-header">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <img src={logoSvg} alt="ReportForge" style={{ width: 22, height: 22, borderRadius: 5 }} />
          About ReportForge Studio
        </span>
        <button type="button" className="tool-btn" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className="modal-body" style={{ fontSize: 13, lineHeight: 1.5, color: '#334155' }}>
        <p style={{ margin: 0 }}>
          <strong>ReportForge Studio v2.0</strong> — Standard paginated report builder with live Automatic Index, Page &amp; Header/Footer Numbering Ranges, Excel formulas, Merge/Split cells, Draggable/Resizable Text Boxes &amp; Figures, Drawable Signatures, Classified Template Library, and <strong>100% Offline Intelligent OCR &amp; Live Snipping</strong>.
        </p>
        <p style={{ margin: 0 }}>
          <strong>Native File Extension:</strong> <code>.rfg</code> (ReportForge Document) preserves 100% of blocks, formulas, checkboxes, watermarks, and page settings.
        </p>
        <p style={{ margin: 0 }}>
          <strong>Export Formats:</strong> PDF (1:1 Print), Microsoft Word (<code>.doc</code>), Microsoft Excel (<code>.xls</code>), CSV (<code>.csv</code>), Standalone HTML (<code>.html</code>), and Markdown (<code>.md</code>).
        </p>
      </div>
      <div className="modal-footer">
        <button type="button" className="top-btn primary" onClick={onClose}>
          OK
        </button>
      </div>
    </div>
  </div>
);
