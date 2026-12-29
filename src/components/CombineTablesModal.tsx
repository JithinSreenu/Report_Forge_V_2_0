import React, { useMemo, useState } from 'react';
import { Layers, X } from 'lucide-react';
import type { TableBlock } from '../types/document';

interface CombineTablesModalProps {
  tables: TableBlock[];
  initialTableAId?: string | null;
  onCombine: (opts: {
    tableAId: string;
    tableBId: string;
    mode: 'single-heading' | 'keep-both-headings';
    caption: string;
    includeSubCaptionRow: boolean;
    removeTableB: boolean;
  }) => void;
  onClose: () => void;
}

export const CombineTablesModal: React.FC<CombineTablesModalProps> = ({
  tables,
  initialTableAId = null,
  onCombine,
  onClose,
}) => {
  const defaultA = initialTableAId && tables.some((t) => t.id === initialTableAId)
    ? initialTableAId
    : tables[0]?.id ?? '';
  const defaultB = tables.find((t) => t.id !== defaultA)?.id ?? '';

  const [tableAId, setTableAId] = useState(defaultA);
  const [tableBId, setTableBId] = useState(defaultB);
  const [mode, setMode] = useState<'single-heading' | 'keep-both-headings'>('single-heading');
  const [includeSubCaptionRow, setIncludeSubCaptionRow] = useState(true);
  const [removeTableB, setRemoveTableB] = useState(true);

  const tableA = useMemo(() => tables.find((t) => t.id === tableAId) ?? null, [tables, tableAId]);
  const tableB = useMemo(() => tables.find((t) => t.id === tableBId) ?? null, [tables, tableBId]);

  const [customCaption, setCustomCaption] = useState(() => tableA?.caption || '');

  const labelFor = (t: TableBlock, idx: number) =>
    `Table #${idx + 1}: ${t.caption.trim() || `${t.rows.length}×${t.rows[0]?.length ?? 0} Grid`} (${t.rows.length}×${t.rows[0]?.length ?? 0})`;

  const resultCols = Math.max(tableA?.rows[0]?.length ?? 0, tableB?.rows[0]?.length ?? 0);
  const dropBHdr = mode === 'single-heading' && tableB?.hasHeaderRow ? 1 : 0;
  const bannerRow = mode === 'keep-both-headings' && includeSubCaptionRow && tableB?.caption.trim() ? 1 : 0;
  const resultRows = (tableA?.rows.length ?? 0) + Math.max(0, (tableB?.rows.length ?? 0) - dropBHdr) + bannerRow;

  const canCombine = Boolean(tableA && tableB && tableA.id !== tableB.id);

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div className="modal-card" style={{ width: 540, maxWidth: '94vw' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Layers size={16} /> Combine Two Tables
          </span>
          <button type="button" className="tool-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {tables.length < 2 ? (
            <div style={{ padding: 18, textAlign: 'center', color: '#64748b', fontSize: 13 }}>
              Add at least <strong>2 tables</strong> in your document to combine them.
            </div>
          ) : (
            <>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                  First Table (Top)
                </label>
                <select
                  className="tool-select"
                  style={{ width: '100%', height: 32 }}
                  value={tableAId}
                  onChange={(e) => {
                    const nextA = e.target.value;
                    setTableAId(nextA);
                    const foundA = tables.find((t) => t.id === nextA);
                    if (foundA && !customCaption.trim()) setCustomCaption(foundA.caption);
                    if (nextA === tableBId) {
                      setTableBId(tables.find((t) => t.id !== nextA)?.id ?? '');
                    }
                  }}
                >
                  {tables.map((t, idx) => (
                    <option key={t.id} value={t.id}>
                      {labelFor(t, idx)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                  Second Table (Appended Below)
                </label>
                <select
                  className="tool-select"
                  style={{ width: '100%', height: 32 }}
                  value={tableBId}
                  onChange={(e) => setTableBId(e.target.value)}
                >
                  {tables
                    .filter((t) => t.id !== tableAId)
                    .map((t) => {
                      const origIdx = tables.findIndex((x) => x.id === t.id);
                      return (
                        <option key={t.id} value={t.id}>
                          {labelFor(t, origIdx)}
                        </option>
                      );
                    })}
                </select>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 12, fontWeight: 700 }}>Heading Mode</div>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 7,
                    border: `1px solid ${mode === 'single-heading' ? '#2563eb' : '#cbd5e1'}`,
                    background: mode === 'single-heading' ? '#eff6ff' : '#ffffff',
                    cursor: 'pointer',
                    fontSize: 12,
                  }}
                >
                  <input
                    type="radio"
                    name="combine-mode"
                    checked={mode === 'single-heading'}
                    onChange={() => setMode('single-heading')}
                  />
                  <div>
                    <strong>Single Heading</strong>
                    <div style={{ fontSize: 11, color: '#475569' }}>
                      Combines both tables&apos; data rows under Table 1&apos;s heading row (removes duplicate header from Table 2).
                    </div>
                  </div>
                </label>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 7,
                    border: `1px solid ${mode === 'keep-both-headings' ? '#2563eb' : '#cbd5e1'}`,
                    background: mode === 'keep-both-headings' ? '#eff6ff' : '#ffffff',
                    cursor: 'pointer',
                    fontSize: 12,
                  }}
                >
                  <input
                    type="radio"
                    name="combine-mode"
                    checked={mode === 'keep-both-headings'}
                    onChange={() => setMode('keep-both-headings')}
                  />
                  <div>
                    <strong>Different Headings (Keep Both)</strong>
                    <div style={{ fontSize: 11, color: '#475569' }}>
                      Preserves both tables&apos; heading rows distinctly inside the combined table, preserving formulas and styling.
                    </div>
                  </div>
                </label>
              </div>

              {mode === 'keep-both-headings' && (
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={includeSubCaptionRow}
                    onChange={(e) => setIncludeSubCaptionRow(e.target.checked)}
                  />
                  Include Table 2&apos;s caption as a section heading banner row
                </label>
              )}

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                  Combined Table Caption (Optional)
                </label>
                <input
                  type="text"
                  className="tool-input"
                  style={{ width: '100%', height: 32 }}
                  value={customCaption}
                  onChange={(e) => setCustomCaption(e.target.value)}
                  placeholder="Leave blank to use default title"
                />
              </div>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={removeTableB}
                  onChange={(e) => setRemoveTableB(e.target.checked)}
                />
                Remove original Table 2 after combining (Ctrl+Z undoes cleanly)
              </label>

              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  padding: '8px 10px',
                  fontSize: 11.5,
                  color: '#334155',
                }}
              >
                <strong>Preview:</strong> {tableA?.rows.length ?? 0}×{tableA?.rows[0]?.length ?? 0} +{' '}
                {tableB?.rows.length ?? 0}×{tableB?.rows[0]?.length ?? 0} →{' '}
                <strong>
                  {resultRows}×{resultCols} unified table
                </strong>{' '}
                (formulas in Table 2 automatically re-indexed).
              </div>
            </>
          )}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="tool-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="top-btn primary"
            disabled={!canCombine}
            onClick={() => {
              if (!tableA || !tableB) return;
              onCombine({
                tableAId: tableA.id,
                tableBId: tableB.id,
                mode,
                caption: customCaption,
                includeSubCaptionRow,
                removeTableB,
              });
              onClose();
            }}
          >
            Combine Tables
          </button>
        </div>
      </div>
    </div>
  );
};
