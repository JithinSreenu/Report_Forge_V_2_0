import React, { useState } from 'react';
import { ChevronDown, Sigma } from 'lucide-react';
import type { CheckState, TableBlock } from '../types/document';
import { detectAutoRange, FORMULA_CATALOG } from '../utils/formulaCatalog';
import { evaluateTable, formatCellRef } from '../utils/formulaEngine';
import { normalizeCellRange, type CellRangeSelection } from '../utils/tableOps';
import type { ActiveCellSelection } from './TableBlockView';

interface FormulaBarProps {
  table: TableBlock;
  selection: ActiveCellSelection;
  selectedRange?: CellRangeSelection | null;
  formulaDraft: string;
  isFormulaFocused: boolean;
  onFocusFormula: (focused: boolean) => void;
  onChangeFormulaDraft: (val: string) => void;
  onCommitFormula: (val: string) => void;
  onUpdateCellMode: (kind: 'text' | 'checkbox', checkState?: CheckState) => void;
}

export const FormulaBar: React.FC<FormulaBarProps> = ({
  table,
  selection,
  selectedRange = null,
  formulaDraft,
  isFormulaFocused,
  onFocusFormula,
  onChangeFormulaDraft,
  onCommitFormula,
  onUpdateCellMode,
}) => {
  const [showFnMenu, setShowFnMenu] = useState(false);
  const cell = table.rows[selection.row]?.[selection.col];
  if (!cell) return null;

  const evaluatedAll = evaluateTable(table.rows);
  const evaluated = evaluatedAll[selection.row]?.[selection.col];

  const norm =
    selectedRange && selectedRange.blockId === table.id
      ? normalizeCellRange(selectedRange)
      : null;
  const isMultiRange =
    norm !== null && (norm.rMin !== norm.rMax || norm.cMin !== norm.cMax);

  const coordLabel = isMultiRange && norm
    ? `${formatCellRef(norm.cMin, norm.rMin)}:${formatCellRef(norm.cMax, norm.rMax)}`
    : formatCellRef(selection.col, selection.row);

  let rangeStats = '';
  if (isMultiRange && norm) {
    const nums: number[] = [];
    let countAll = 0;
    for (let r = norm.rMin; r <= norm.rMax; r++) {
      for (let c = norm.cMin; c <= norm.cMax; c++) {
        const ev = evaluatedAll[r]?.[c];
        countAll++;
        if (ev && typeof ev.value === 'number' && Number.isFinite(ev.value) && table.rows[r][c].kind === 'text') {
          nums.push(ev.value);
        }
      }
    }
    if (nums.length > 0) {
      const sum = nums.reduce((a, b) => a + b, 0);
      const avg = sum / nums.length;
      rangeStats = `Cells: ${countAll} · Sum: ${sum.toLocaleString('en-US', { maximumFractionDigits: 2 })} · Avg: ${avg.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
    } else {
      rangeStats = `Selected: ${countAll} cells`;
    }
  }

  const currentText = isFormulaFocused ? formulaDraft : cell.raw;

  const insertAutoFunction = (fnName: string) => {
    setShowFnMenu(false);
    const autoRange = detectAutoRange(table.rows, selection.row, selection.col);
    if (fnName === 'TODAY') {
      const f = '=TODAY()';
      onChangeFormulaDraft(f);
      onCommitFormula(f);
      return;
    }
    if (autoRange && ['SUM', 'AVERAGE', 'COUNT', 'COUNTA', 'MIN', 'MAX', 'MEDIAN', 'PRODUCT'].includes(fnName)) {
      const f = `=${fnName}(${autoRange})`;
      onChangeFormulaDraft(f);
      onCommitFormula(f);
    } else {
      const f = `=${fnName}(`;
      onFocusFormula(true);
      onChangeFormulaDraft(f);
      onCommitFormula(f);
    }
  };

  return (
    <div className="formula-bar no-print">
      <div className="cell-ref-badge" title="Selected Cell Address">
        {coordLabel}
      </div>

      <select
        className="tool-select"
        value={cell.kind}
        onChange={(e) => onUpdateCellMode(e.target.value as 'text' | 'checkbox')}
        title="Cell Mode: Text/Formula or Checkbox (✓/✗)"
        style={{ width: 120 }}
      >
        <option value="text">Text / Formula</option>
        <option value="checkbox">Checkbox (✓/✗)</option>
      </select>

      {cell.kind === 'checkbox' ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1 }}>
          <span style={{ fontSize: 12, color: '#475569' }}>Set Mark:</span>
          <button
            type="button"
            className={`tool-btn ${cell.checkState === 'checked' ? 'active' : ''}`}
            onClick={() => onUpdateCellMode('checkbox', 'checked')}
            style={{ color: '#15803d', fontWeight: 700 }}
          >
            ✓ Check (Pass)
          </button>
          <button
            type="button"
            className={`tool-btn ${cell.checkState === 'crossed' ? 'active' : ''}`}
            onClick={() => onUpdateCellMode('checkbox', 'crossed')}
            style={{ color: '#b91c1c', fontWeight: 700 }}
          >
            ✗ Cross (Fail)
          </button>
          <button
            type="button"
            className={`tool-btn ${cell.checkState === 'unchecked' ? 'active' : ''}`}
            onClick={() => onUpdateCellMode('checkbox', 'unchecked')}
          >
            ☐ Unchecked
          </button>
          <span style={{ fontSize: 11.5, color: '#64748b', marginLeft: 8 }}>
            Tip: Use <code>=CHECKED(C2:C5)</code>, <code>=CROSSED(C2:C5)</code>, or <code>=PASSRATE(C2:C5)</code> in another cell.
          </span>
        </div>
      ) : (
        <>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 2 }}>
            <button
              type="button"
              className="tool-btn"
              title="AutoSum (Σ) — automatically sums cells above or left"
              onClick={() => insertAutoFunction('SUM')}
              style={{ fontWeight: 700 }}
            >
              <Sigma size={14} /> AutoSum
            </button>
            <button
              type="button"
              className="tool-btn"
              title="All Pre-Stored Excel Formulas"
              onClick={() => setShowFnMenu((s) => !s)}
              style={{ padding: '0 4px' }}
            >
              <ChevronDown size={13} />
            </button>
            {showFnMenu && (
              <div
                className="popover-menu"
                style={{ width: 310, maxHeight: 320, overflowY: 'auto', zIndex: 130 }}
              >
                <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', padding: '2px 6px 6px' }}>
                  Pre-Stored Excel Formulas (Click to Insert)
                </div>
                {FORMULA_CATALOG.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    className="formula-ac-item"
                    onClick={() => insertAutoFunction(item.name)}
                  >
                    <span className="formula-ac-name">={item.syntax}</span>
                    <span className="formula-ac-desc">{item.description}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <span className="fx-badge">fx</span>
          <input
            type="text"
            className="formula-input"
            value={currentText}
            placeholder="Type text, or type = then click/drag cells (e.g. =SUM(B2:B5), =B2*C2)"
            onFocus={() => {
              onFocusFormula(true);
              onChangeFormulaDraft(cell.raw);
            }}
            onChange={(e) => {
              onChangeFormulaDraft(e.target.value);
              onCommitFormula(e.target.value);
            }}
            onBlur={() => {
              onFocusFormula(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onCommitFormula(formulaDraft);
                onFocusFormula(false);
                (e.target as HTMLInputElement).blur();
              } else if (e.key === 'Escape') {
                onChangeFormulaDraft(cell.raw);
                onFocusFormula(false);
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
          {currentText.trim().startsWith('=') && isFormulaFocused && (
            <span style={{ fontSize: 11, color: '#2563eb', fontWeight: 600, whiteSpace: 'nowrap' }}>
              Click/drag cells to add ref
            </span>
          )}
          {rangeStats ? (
            <div style={{ fontSize: 11.5, color: '#1d4ed8', fontWeight: 600, whiteSpace: 'nowrap' }}>
              {rangeStats}
            </div>
          ) : evaluated ? (
            <div
              style={{
                fontSize: 11.5,
                color: evaluated.error ? '#dc2626' : '#475569',
                fontWeight: 600,
                whiteSpace: 'nowrap',
              }}
            >
              = {evaluated.display || '""'}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
};
