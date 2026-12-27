import React from 'react';
import { Move, RotateCcw } from 'lucide-react';
import type { BoxBorderStyle, ReportDefaults, TextBoxBlock } from '../types/document';
import { RichEditable } from './RichEditable';

interface TextBoxBlockViewProps {
  block: TextBoxBlock;
  defaults: ReportDefaults;
  isSelected: boolean;
  isMeasurement?: boolean;
  onFocus: () => void;
  onUpdate: (next: TextBoxBlock) => void;
  onTransferToPageAtPoint?: (blockId: string, clientX: number, clientY: number) => boolean;
}

export const TextBoxBlockView: React.FC<TextBoxBlockViewProps> = ({
  block,
  defaults,
  isSelected,
  isMeasurement = false,
  onFocus,
  onUpdate,
  onTransferToPageAtPoint,
}) => {
  const startResize = (
    e: React.MouseEvent,
    dir: 'se' | 'e' | 's' | 'sw' | 'ne' | 'nw'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const el = (e.currentTarget as HTMLElement).closest('.textbox-frame') as HTMLElement | null;
    const rect = el?.getBoundingClientRect();
    const baseW = block.widthPx || rect?.width || 320;
    const baseH = block.heightPx ?? (rect?.height || 100);
    const baseFontPt = block.fontSize ?? defaults.baseFontSize;

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      let nextW = baseW;
      let nextH: number | null = block.heightPx;

      if (dir.includes('e')) nextW = Math.max(120, Math.min(720, Math.round(baseW + dx)));
      if (dir.includes('w')) nextW = Math.max(120, Math.min(720, Math.round(baseW - dx)));
      if (dir.includes('s')) nextH = Math.max(48, Math.min(800, Math.round(baseH + dy)));
      if (dir.includes('n')) nextH = Math.max(48, Math.min(800, Math.round(baseH - dy)));

      const nextFontSize =
        block.scaleFontOnResize && baseW > 0
          ? Math.max(7, Math.min(48, Number((baseFontPt * (nextW / baseW)).toFixed(1))))
          : block.fontSize;

      onUpdate({ ...block, widthPx: nextW, heightPx: nextH, fontSize: nextFontSize });
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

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
      {/* Inline TextBox Style Ribbon Strip when Selected */}
      {!isMeasurement && isSelected && (
        <div
          className="inline-object-bar no-print"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="ribbon-label">Text Box:</span>
          <select
            className="tool-select"
            style={{ height: 22, fontSize: 11 }}
            title="Border Line Style"
            value={block.borderStyle}
            onChange={(e) =>
              onUpdate({ ...block, borderStyle: e.target.value as BoxBorderStyle })
            }
          >
            <option value="solid">Solid Line</option>
            <option value="dashed">Dashed Line</option>
            <option value="dotted">Dotted Line</option>
            <option value="double">Double Line</option>
            <option value="none">No Border</option>
          </select>
          <input
            type="number"
            min={0}
            max={10}
            step={0.5}
            title="Border Width (px)"
            className="tool-input"
            style={{ width: 44, height: 22, fontSize: 11 }}
            value={block.borderWidth}
            onChange={(e) => onUpdate({ ...block, borderWidth: Math.max(0, Number(e.target.value) || 0) })}
          />
          <label title="Border Color" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 10.5 }}>
            Bdr
            <input
              type="color"
              value={block.borderColor}
              onChange={(e) => onUpdate({ ...block, borderColor: e.target.value })}
              style={{ width: 20, height: 20, padding: 0, border: 'none', cursor: 'pointer' }}
            />
          </label>
          <label title="Fill Color" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 10.5 }}>
            Fill
            <input
              type="color"
              value={block.bgColor === 'transparent' ? '#ffffff' : block.bgColor}
              onChange={(e) => onUpdate({ ...block, bgColor: e.target.value })}
              style={{ width: 20, height: 20, padding: 0, border: 'none', cursor: 'pointer' }}
            />
          </label>
          <label title="Text Color" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 10.5 }}>
            Txt
            <input
              type="color"
              value={block.textColor}
              onChange={(e) => onUpdate({ ...block, textColor: e.target.value })}
              style={{ width: 20, height: 20, padding: 0, border: 'none', cursor: 'pointer' }}
            />
          </label>
          <select
            className="tool-select"
            style={{ height: 22, fontSize: 11 }}
            title="Corner Radius"
            value={block.borderRadius}
            onChange={(e) => onUpdate({ ...block, borderRadius: Number(e.target.value) })}
          >
            <option value={0}>Square (0px)</option>
            <option value={6}>Rounded (6px)</option>
            <option value={14}>Pill (14px)</option>
          </select>
          <button
            type="button"
            className={`tool-btn ${block.shadow ? 'active' : ''}`}
            style={{ height: 22, fontSize: 10.5 }}
            onClick={() => onUpdate({ ...block, shadow: !block.shadow })}
          >
            Shadow
          </button>
          <label
            style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5, cursor: 'pointer' }}
            title="Scale text size automatically when dragging box corners"
          >
            <input
              type="checkbox"
              checked={Boolean(block.scaleFontOnResize)}
              onChange={(e) => onUpdate({ ...block, scaleFontOnResize: e.target.checked })}
            />
            Auto-Text Size
          </label>
          <button
            type="button"
            className="tool-btn"
            style={{ height: 22, fontSize: 10.5 }}
            title="Auto Height"
            onClick={() => onUpdate({ ...block, heightPx: null })}
          >
            Auto-H
          </button>
          {(block.offsetX || block.offsetY) ? (
            <button
              type="button"
              className="tool-btn"
              style={{ height: 22, fontSize: 10.5 }}
              title="Reset Free Position"
              onClick={() => onUpdate({ ...block, freePosition: false, offsetX: 0, offsetY: 0 })}
            >
              <RotateCcw size={11} /> Reset Pos
            </button>
          ) : null}
        </div>
      )}

      <div
        className={`textbox-frame ${isSelected && !isMeasurement ? 'selected-frame' : ''}`}
        style={{
          width: `${block.widthPx}px`,
          maxWidth: '100%',
          height: block.heightPx ? `${block.heightPx}px` : undefined,
          minHeight: 46,
          borderStyle: block.borderStyle,
          borderWidth: block.borderStyle === 'none' ? 0 : `${block.borderWidth}px`,
          borderColor: block.borderColor,
          borderRadius: `${block.borderRadius}px`,
          backgroundColor: block.bgColor,
          color: block.textColor,
          padding:
            block.paddingTopPx !== undefined || block.paddingBottomPx !== undefined || block.paddingLeftPx !== undefined || block.paddingRightPx !== undefined
              ? `${block.paddingTopPx ?? block.padding}px ${block.paddingRightPx ?? block.padding}px ${block.paddingBottomPx ?? block.padding}px ${block.paddingLeftPx ?? block.padding}px`
              : `${block.padding}px`,
          marginTop: block.marginTopPx ?? undefined,
          marginBottom: block.marginBottomPx ?? undefined,
          boxShadow: block.shadow ? '0 4px 14px rgba(15, 23, 42, 0.14)' : undefined,
          transform:
            block.freePosition && (block.offsetX || block.offsetY)
              ? `translate(${block.offsetX ?? 0}px, ${block.offsetY ?? 0}px)`
              : undefined,
          position: 'relative',
          zIndex: block.freePosition ? 8 : undefined,
          overflow: block.heightPx ? 'auto' : 'visible',
        }}
      >
        {/* Drag Move Handle Bar */}
        {!isMeasurement && isSelected && (
          <div
            className="free-drag-pill no-print"
            title="Drag anywhere to move Text Box freely"
            onMouseDown={startDragMove}
          >
            <Move size={11} /> Move
          </div>
        )}

        <RichEditable
          blockId={block.id}
          html={block.html}
          placeholder="Type text inside box..."
          onFocus={onFocus}
          onChange={(html) => onUpdate({ ...block, html })}
          style={{
            fontFamily: block.fontFamily || defaults.fontFamily,
            fontSize: `${block.fontSize ?? defaults.baseFontSize}pt`,
            color: block.textColor,
            textAlign: block.align,
            lineHeight: block.lineHeight ?? defaults.lineHeight,
            letterSpacing: block.letterSpacingPx ? `${block.letterSpacingPx}px` : undefined,
            minHeight: '1.5em',
          }}
        />

        {/* MS-Word Corner & Edge Resize Handles */}
        {!isMeasurement && isSelected && (
          <>
            <div className="resize-handle nw no-print" onMouseDown={(e) => startResize(e, 'nw')} />
            <div className="resize-handle ne no-print" onMouseDown={(e) => startResize(e, 'ne')} />
            <div className="resize-handle sw no-print" onMouseDown={(e) => startResize(e, 'sw')} />
            <div className="resize-handle se no-print" onMouseDown={(e) => startResize(e, 'se')} />
            <div className="resize-handle e no-print" onMouseDown={(e) => startResize(e, 'e')} />
            <div className="resize-handle s no-print" onMouseDown={(e) => startResize(e, 's')} />
          </>
        )}
      </div>
    </div>
  );
};
