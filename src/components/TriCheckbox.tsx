import React from 'react';
import type { CheckState } from '../types/document';

interface TriCheckboxProps {
  state: CheckState;
  onChange: (next: CheckState) => void;
  title?: string;
}

function cycleCheckState(state: CheckState): CheckState {
  if (state === 'unchecked') return 'checked';
  if (state === 'checked') return 'crossed';
  return 'unchecked';
}

export const TriCheckbox: React.FC<TriCheckboxProps> = ({ state, onChange, title }) => {
  const symbol = state === 'checked' ? '✓' : state === 'crossed' ? '✗' : '';
  const tooltip =
    title ??
    `Status: ${state.toUpperCase()} — Click to cycle (☐ → ✓ → ✗), or press 1 (✓), 2 (✗), 0 (☐)`;

  return (
    <button
      type="button"
      className={`tri-checkbox-btn state-${state}`}
      title={tooltip}
      aria-label={tooltip}
      onClick={(e) => {
        e.stopPropagation();
        onChange(cycleCheckState(state));
      }}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          onChange(cycleCheckState(state));
        } else if (e.key === '1' || e.key.toLowerCase() === 'y') {
          e.preventDefault();
          onChange('checked');
        } else if (e.key === '2' || e.key.toLowerCase() === 'n' || e.key.toLowerCase() === 'x') {
          e.preventDefault();
          onChange('crossed');
        } else if (e.key === '0' || e.key === 'Backspace') {
          e.preventDefault();
          onChange('unchecked');
        }
      }}
    >
      {symbol}
    </button>
  );
};
