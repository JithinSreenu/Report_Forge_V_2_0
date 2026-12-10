import React from 'react';
import { Move, RotateCcw } from 'lucide-react';
import type { CellAlign, StampBlock, StampPreset } from '../types/document';

interface StampBlockViewProps {
  block: StampBlock;
  isSelected: boolean;
  isMeasurement?: boolean;
  onFocus: () => void;
  onUpdate: (next: StampBlock) => void;
  onTransferToPageAtPoint?: (blockId: string, clientX: number, clientY: number) => boolean;
}

const PRESET_LIST: StampPreset[] = [
  'VERIFIED',
  'APPROVED',
  'CALIBRATED',
  'QA PASSED',
  'CONFIDENTIAL',
  'DRAFT',
];

export const StampBlockView: React.FC<StampBlockViewProps> = ({
  block,
  isSelected,
  isMeasurement = false,
  onFocus,
  onUpdate,
  onTransferToPageAtPoint,
}) => {
  const startDragMove = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = block.offsetX ?? 0;
    const origY = block.offsetY ?? 0;

    const onMove = (ev: MouseEvent) => {
      onUpdate({
        ...block,
        freePosition: true,
        offsetX: Math.round(origX + (ev.clientX - startX)),
        offsetY: Math.round(origY + (ev.clientY - startY)),
      });
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (onTransferToPageAtPoint) {
        onTransferToPageAtPoint(block.id, ev.clientX, ev.clientY);
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const alignJustify =
    block.align === 'center' ? 'center' : block.align === 'right' ? 'flex-end' : 'flex-start';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: alignJustify,
        position: 'relative',
      }}
      onClick={onFocus}
    >
      {!isMeasurement && isSelected && (
        <div className="inline-object-bar no-print" onClick={(e) => e.stopPropagation()}>
          <span className="ribbon-label">Stamp / Seal:</span>
          <select
            className="tool-select"
            style={{ height: 22, fontSize: 11 }}
            value={PRESET_LIST.includes(block.text as StampPreset) ? block.text : ''}
            onChange={(e) => {
              if (!e.target.value) return;
              onUpdate({ ...block, text: e.target.value });
            }}
          >
            <option value="">Preset...</option>
            {PRESET_LIST.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <input
            type="text"
            className="tool-input"
            style={{ width: 98, height: 22, fontSize: 11 }}
            value={block.text}
            placeholder="Stamp text"
            onChange={(e) => onUpdate({ ...block, text: e.target.value })}
          />
          <input
            type="text"
            className="tool-input"
            style={{ width: 120, height: 22, fontSize: 11 }}
            value={block.subtext}
            placeholder="Subtext / Date"
            onChange={(e) => onUpdate({ ...block, subtext: e.target.value })}
          />
          <select
            className="tool-select"
            style={{ height: 22, fontSize: 11 }}
            value={block.shape}
            onChange={(e) => onUpdate({ ...block, shape: e.target.value as StampBlock['shape'] })}
          >
            <option value="box">Double Box</option>
            <option value="seal">Circular Seal</option>
            <option value="pill">Pill Badge</option>
          </select>
          <select
            className="tool-select"
            style={{ height: 22, fontSize: 11 }}
            value={block.align}
            onChange={(e) => onUpdate({ ...block, align: e.target.value as CellAlign })}
          >
            <option value="left">Left</option>
            <option value="center">Center</option>
            <option value="right">Right</option>
          </select>
          <input
            type="color"
            title="Stamp Ink Color"
            value={block.color}
            onChange={(e) => onUpdate({ ...block, color: e.target.value })}
            style={{ width: 20, height: 20, padding: 0, border: 'none', cursor: 'pointer' }}
          />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5 }}>
            Angle
            <input
              type="range"
              min={-30}
              max={30}
              value={block.rotation}
              onChange={(e) => onUpdate({ ...block, rotation: Number(e.target.value) })}
              style={{ width: 52 }}
            />
          </label>
          {(block.offsetX || block.offsetY) ? (
            <button
              type="button"
              className="tool-btn"
              style={{ height: 22, fontSize: 10.5 }}
              onClick={() => onUpdate({ ...block, freePosition: false, offsetX: 0, offsetY: 0 })}
            >
              <RotateCcw size={11} /> Reset Pos
            </button>
          ) : null}
        </div>
      )}

      <div
        className={`stamp-frame ${isSelected && !isMeasurement ? 'selected-frame' : ''}`}
        style={{
          position: 'relative',
          display: 'inline-flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          width: block.shape === 'seal' ? 118 : block.widthPx,
          height: block.shape === 'seal' ? 118 : undefined,
          padding: block.shape === 'seal' ? 10 : '8px 14px',
          borderRadius: block.shape === 'seal' ? '50%' : block.shape === 'pill' ? 999 : 6,
          border:
            block.shape === 'box'
              ? `3px double ${block.color}`
              : `2.5px solid ${block.color}`,
          outline: block.shape === 'seal' ? `1.5px dashed ${block.color}` : undefined,
          outlineOffset: block.shape === 'seal' ? -6 : undefined,
          color: block.color,
          opacity: block.opacity,
          transform: `translate(${block.freePosition ? block.offsetX ?? 0 : 0}px, ${
            block.freePosition ? block.offsetY ?? 0 : 0
          }px) rotate(${block.rotation}deg)`,
          zIndex: block.freePosition ? 10 : 3,
          userSelect: 'none',
          background: 'rgba(255,255,255,0.85)',
        }}
      >
        {!isMeasurement && isSelected && (
          <div
            className="free-drag-pill no-print"
            title="Drag Stamp freely anywhere over page or signatures"
            onMouseDown={startDragMove}
            style={{ top: -14, left: 4 }}
          >
            <Move size={10} /> Move Stamp
          </div>
        )}
        <div
          style={{
            fontWeight: 900,
            fontSize: block.shape === 'seal' ? 11.5 : 14,
            letterSpacing: '0.1em',
            textAlign: 'center',
            lineHeight: 1.15,
          }}
        >
          {block.text}
        </div>
        {block.subtext && (
          <div
            style={{
              fontSize: 7.8,
              fontWeight: 700,
              letterSpacing: '0.05em',
              marginTop: 2,
              textAlign: 'center',
            }}
          >
            {block.subtext}
          </div>
        )}
      </div>
    </div>
  );
};
