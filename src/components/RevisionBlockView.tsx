import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { ReportDefaults, RevisionHistoryBlock } from '../types/document';
import { nextId } from '../utils/tableOps';

interface RevisionBlockViewProps {
  block: RevisionHistoryBlock;
  defaults: ReportDefaults;
  isSelected: boolean;
  isMeasurement?: boolean;
  onFocus: () => void;
  onUpdate: (next: RevisionHistoryBlock) => void;
}

export const RevisionBlockView: React.FC<RevisionBlockViewProps> = ({
  block,
  defaults,
  isSelected,
  isMeasurement = false,
  onFocus,
  onUpdate,
}) => {
  const addRow = () => {
    const last = block.entries[block.entries.length - 1];
    const nextVerNum = block.entries.length + 1;
    onUpdate({
      ...block,
      entries: [
        ...block.entries,
        {
          id: nextId('re'),
          version: `v${nextVerNum}.0`,
          date: new Date().toISOString().slice(0, 10),
          author: last?.author || 'Author',
          summary: 'Updated data / review findings',
          approvedBy: last?.approvedBy || '',
        },
      ],
    });
  };

  return (
    <div style={{ fontFamily: defaults.fontFamily }} onClick={onFocus}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        {isMeasurement ? (
          <div style={{ fontWeight: 700, fontSize: '10pt', color: defaults.headingColor }}>{block.title}</div>
        ) : (
          <input
            type="text"
            className="cover-editable-input"
            value={block.title}
            onChange={(e) => onUpdate({ ...block, title: e.target.value })}
            style={{ fontWeight: 700, fontSize: '10pt', color: defaults.headingColor, flex: 1 }}
          />
        )}
        {!isMeasurement && isSelected && (
          <button
            type="button"
            className="tool-btn no-print"
            style={{ height: 22, fontSize: 10.5, border: '1px solid #cbd5e1' }}
            onClick={(e) => {
              e.stopPropagation();
              addRow();
            }}
          >
            <Plus size={11} /> + Revision Row
          </button>
        )}
      </div>

      <table className="report-table grid-lines" style={{ fontSize: `${defaults.tableBodyFontSize}pt` }}>
        <thead>
          <tr>
            <th style={{ width: '11%', backgroundColor: defaults.tableHeaderBg, color: defaults.tableHeaderColor }}>Rev</th>
            <th style={{ width: '16%', backgroundColor: defaults.tableHeaderBg, color: defaults.tableHeaderColor }}>Date</th>
            <th style={{ width: '19%', backgroundColor: defaults.tableHeaderBg, color: defaults.tableHeaderColor }}>Author</th>
            <th style={{ width: '36%', backgroundColor: defaults.tableHeaderBg, color: defaults.tableHeaderColor }}>Change Summary</th>
            <th style={{ width: '18%', backgroundColor: defaults.tableHeaderBg, color: defaults.tableHeaderColor }}>Approved By</th>
          </tr>
        </thead>
        <tbody>
          {block.entries.map((entry, idx) => (
            <tr key={entry.id} style={{ backgroundColor: idx % 2 === 1 ? '#f8fafc' : '#ffffff' }}>
              {(['version', 'date', 'author', 'summary', 'approvedBy'] as const).map((field) => (
                <td key={field}>
                  {isMeasurement ? (
                    <span>{entry[field]}</span>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
                      <input
                        type="text"
                        className="cell-input-inline"
                        value={entry[field]}
                        onChange={(e) =>
                          onUpdate({
                            ...block,
                            entries: block.entries.map((it, i) =>
                              i === idx ? { ...it, [field]: e.target.value } : it
                            ),
                          })
                        }
                      />
                      {field === 'approvedBy' && block.entries.length > 1 && isSelected && (
                        <button
                          type="button"
                          className="tool-btn danger no-print"
                          title="Delete revision row"
                          style={{ width: 18, height: 18, minWidth: 18, padding: 0 }}
                          onClick={() =>
                            onUpdate({
                              ...block,
                              entries: block.entries.filter((_, i) => i !== idx),
                            })
                          }
                        >
                          <Trash2 size={10} />
                        </button>
                      )}
                    </div>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
