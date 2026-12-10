import React, { useState } from 'react';
import { Move, RotateCcw, RotateCw, ScanText, Upload } from 'lucide-react';
import type { BoxBorderStyle, CellAlign, ImageBlock, ReportDefaults } from '../types/document';

interface ImageBlockViewProps {
  block: ImageBlock;
  defaults: ReportDefaults;
  isSelected: boolean;
  isMeasurement?: boolean;
  onFocus: () => void;
  onUpdate: (next: ImageBlock) => void;
  onScanTableWithOcr?: (imgSrc: string, blockId: string) => Promise<void> | void;
  onTransferToPageAtPoint?: (blockId: string, clientX: number, clientY: number) => boolean;
}

export const ImageBlockView: React.FC<ImageBlockViewProps> = ({
  block,
  defaults,
  isSelected,
  isMeasurement = false,
  onFocus,
  onUpdate,
  onScanTableWithOcr,
  onTransferToPageAtPoint,
}) => {
  const [scanningOcr, setScanningOcr] = useState(false);
  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdate({ ...block, src: reader.result, alt: f.name });
      }
    };
    reader.readAsDataURL(f);
  };

  const startResize = (
    e: React.MouseEvent,
    dir: 'se' | 'ne' | 'sw' | 'nw' | 'e' | 's'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const imgEl = (e.currentTarget as HTMLElement).closest('.image-resize-frame') as HTMLElement | null;
    const rect = imgEl?.getBoundingClientRect();
    const startW = block.widthPx ?? (rect?.width || 300);
    const startH = block.heightPx ?? (rect?.height || 200);
    const aspect = startW / Math.max(1, startH);
    const startX = e.clientX;
    const startY = e.clientY;
    const lockAspect = dir.length === 2; // corners keep aspect ratio!

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      let nextW = startW;
      let nextH: number | null = block.heightPx ?? null;

      if (dir.includes('e')) nextW = Math.max(60, Math.min(720, Math.round(startW + dx)));
      if (dir.includes('w')) nextW = Math.max(60, Math.min(720, Math.round(startW - dx)));

      if (lockAspect) {
        nextH = Math.max(40, Math.round(nextW / aspect));
      } else if (dir === 's') {
        nextH = Math.max(40, Math.min(750, Math.round(startH + dy)));
      }

      onUpdate({ ...block, widthPx: nextW, heightPx: nextH });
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

  const containerAlign =
    block.align === 'center' ? 'center' : block.align === 'right' ? 'flex-end' : 'flex-start';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: containerAlign,
        fontFamily: defaults.fontFamily,
        position: 'relative',
      }}
      onClick={onFocus}
    >
      {/* Inline Image Customization Strip when Selected */}
      {!isMeasurement && isSelected && block.src && (
        <div
          className="inline-object-bar no-print"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="ribbon-label">Figure:</span>
          <select
            className="tool-select"
            style={{ height: 22, fontSize: 11 }}
            value={block.align}
            onChange={(e) => onUpdate({ ...block, align: e.target.value as CellAlign })}
          >
            <option value="left">Align Left</option>
            <option value="center">Align Center</option>
            <option value="right">Align Right</option>
          </select>
          <select
            className="tool-select"
            style={{ height: 22, fontSize: 11 }}
            title="Border Style"
            value={block.borderStyle ?? 'none'}
            onChange={(e) =>
              onUpdate({
                ...block,
                borderStyle: e.target.value as BoxBorderStyle,
                borderWidth: block.borderWidth ?? 1.5,
                borderColor: block.borderColor ?? '#cbd5e1',
              })
            }
          >
            <option value="none">No Border</option>
            <option value="solid">Solid Border</option>
            <option value="dashed">Dashed Border</option>
            <option value="double">Double Frame</option>
          </select>
          {block.borderStyle && block.borderStyle !== 'none' && (
            <input
              type="color"
              value={block.borderColor ?? '#cbd5e1'}
              onChange={(e) => onUpdate({ ...block, borderColor: e.target.value })}
              title="Border Color"
              style={{ width: 20, height: 20, padding: 0, border: 'none', cursor: 'pointer' }}
            />
          )}
          <select
            className="tool-select"
            style={{ height: 22, fontSize: 11 }}
            title="Corner Radius"
            value={block.borderRadius ?? 4}
            onChange={(e) => onUpdate({ ...block, borderRadius: Number(e.target.value) })}
          >
            <option value={0}>Sharp (0px)</option>
            <option value={4}>Soft (4px)</option>
            <option value={12}>Rounded (12px)</option>
            <option value={999}>Circle/Oval</option>
          </select>
          <button
            type="button"
            className="tool-btn"
            style={{ height: 22, fontSize: 10.5 }}
            title="Rotate +90°"
            onClick={() => onUpdate({ ...block, rotation: ((block.rotation ?? 0) + 90) % 360 })}
          >
            <RotateCw size={11} /> 90°
          </button>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5 }}>
            Opacity
            <input
              type="range"
              min={20}
              max={100}
              value={Math.round((block.opacity ?? 1) * 100)}
              onChange={(e) => onUpdate({ ...block, opacity: Number(e.target.value) / 100 })}
              style={{ width: 52 }}
            />
          </label>
          <button
            type="button"
            className={`tool-btn ${block.shadow ? 'active' : ''}`}
            style={{ height: 22, fontSize: 10.5 }}
            onClick={() => onUpdate({ ...block, shadow: !block.shadow })}
          >
            Shadow
          </button>
          <label className="tool-btn" style={{ height: 22, fontSize: 10.5, cursor: 'pointer' }}>
            Replace
            <input type="file" accept="image/*" hidden onChange={handleFile} />
          </label>
          {onScanTableWithOcr && (
            <button
              type="button"
              className="tool-btn active"
              style={{ height: 22, fontSize: 10.5 }}
              disabled={scanningOcr}
              title="Convert this pasted figure/screenshot into an editable table using Offline OCR"
              onClick={async () => {
                setScanningOcr(true);
                try {
                  await onScanTableWithOcr(block.src, block.id);
                } finally {
                  setScanningOcr(false);
                }
              }}
            >
              <ScanText size={11} /> {scanningOcr ? 'Scanning...' : 'OCR Scan Table'}
            </button>
          )}
          {(block.offsetX || block.offsetY || block.widthPx || block.rotation) ? (
            <button
              type="button"
              className="tool-btn"
              style={{ height: 22, fontSize: 10.5 }}
              title="Reset size/position/rotation"
              onClick={() =>
                onUpdate({
                  ...block,
                  freePosition: false,
                  offsetX: 0,
                  offsetY: 0,
                  widthPx: null,
                  heightPx: null,
                  rotation: 0,
                })
              }
            >
              <RotateCcw size={11} /> Reset
            </button>
          ) : null}
        </div>
      )}

      {block.src ? (
        <div
          className={`image-resize-frame ${isSelected && !isMeasurement ? 'selected-frame' : ''}`}
          style={{
            position: 'relative',
            display: 'inline-block',
            width: block.widthPx ? `${block.widthPx}px` : `${block.widthPercent}%`,
            height: block.heightPx ? `${block.heightPx}px` : undefined,
            maxWidth: '100%',
            transform: [
              block.freePosition && (block.offsetX || block.offsetY)
                ? `translate(${block.offsetX ?? 0}px, ${block.offsetY ?? 0}px)`
                : '',
              block.rotation ? `rotate(${block.rotation}deg)` : '',
            ]
              .filter(Boolean)
              .join(' ') || undefined,
            zIndex: block.freePosition ? 8 : undefined,
          }}
        >
          {!isMeasurement && isSelected && (
            <div
              className="free-drag-pill no-print"
              title="Drag to move Image / Figure freely"
              onMouseDown={startDragMove}
            >
              <Move size={11} /> Move
            </div>
          )}

          <img
            src={block.src}
            alt={block.alt}
            draggable={false}
            style={{
              width: '100%',
              height: block.heightPx ? '100%' : 'auto',
              display: 'block',
              objectFit: block.objectFit ?? 'contain',
              borderRadius: `${block.borderRadius ?? 4}px`,
              borderStyle: block.borderStyle ?? 'none',
              borderWidth: block.borderStyle && block.borderStyle !== 'none' ? `${block.borderWidth ?? 1.5}px` : 0,
              borderColor: block.borderColor ?? '#cbd5e1',
              opacity: block.opacity ?? 1,
              boxShadow: block.shadow ? '0 6px 18px rgba(15, 23, 42, 0.16)' : undefined,
            }}
          />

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
      ) : (
        <label
          className="no-print"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '22px 32px',
            border: '2px dashed #cbd5e1',
            borderRadius: 8,
            cursor: 'pointer',
            color: '#475569',
            fontSize: 13,
          }}
        >
          <Upload size={16} /> Click to upload Figure / Image
          <input type="file" accept="image/*" hidden onChange={handleFile} />
        </label>
      )}

      {(block.caption || !isMeasurement) && (
        <div style={{ marginTop: 6, width: '100%' }}>
          {isMeasurement ? (
            <div style={{ fontSize: '9.5pt', color: '#475569', fontStyle: 'italic', textAlign: block.align }}>
              {block.caption}
            </div>
          ) : (
            <input
              className="cover-editable-input"
              value={block.caption}
              placeholder="Figure caption..."
              onChange={(e) => onUpdate({ ...block, caption: e.target.value })}
              style={{ fontSize: '9.5pt', color: '#475569', fontStyle: 'italic', textAlign: block.align }}
            />
          )}
        </div>
      )}
    </div>
  );
};
