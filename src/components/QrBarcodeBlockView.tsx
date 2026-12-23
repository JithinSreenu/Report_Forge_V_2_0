import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import type { QrBarcodeBlock, ReportDocument } from '../types/document';
import { encodeCode128B } from '../utils/code128';

interface QrBarcodeBlockViewProps {
  block: QrBarcodeBlock;
  docMeta?: Pick<ReportDocument, 'title' | 'id' | 'updatedAt'>;
  isActive: boolean;
  isMeasurement?: boolean;
  onFocus: () => void;
  onUpdate: (next: QrBarcodeBlock) => void;
}

export const QrBarcodeBlockView: React.FC<QrBarcodeBlockViewProps> = ({
  block,
  docMeta,
  isActive,
  isMeasurement = false,
  onFocus,
  onUpdate,
}) => {
  const effectiveValue = useMemo(() => {
    if (block.autoFromDoc && docMeta) {
      return `${docMeta.title || 'Report'} | ${docMeta.id} | ${docMeta.updatedAt.slice(0, 10)}`;
    }
    return block.value || 'REPORTFORGE-DOC';
  }, [block.autoFromDoc, block.value, docMeta]);

  const [qrSvg, setQrSvg] = useState<string>('');

  useEffect(() => {
    if (block.mode !== 'qr') return;
    let alive = true;
    QRCode.toString(effectiveValue, {
      type: 'svg',
      margin: 1,
      width: block.sizePx,
      color: { dark: block.color || '#0f172a', light: block.bgColor || '#ffffff' },
    })
      .then((svg) => {
        if (alive) setQrSvg(svg);
      })
      .catch(() => {
        if (alive) setQrSvg('');
      });
    return () => {
      alive = false;
    };
  }, [block.bgColor, block.color, block.mode, block.sizePx, effectiveValue]);

  const barcodeData = useMemo(
    () => (block.mode === 'barcode' ? encodeCode128B(effectiveValue) : null),
    [block.mode, effectiveValue]
  );

  const justify =
    block.align === 'center' ? 'center' : block.align === 'right' ? 'flex-end' : 'flex-start';

  return (
    <div
      style={{ display: 'flex', flexDirection: 'column', alignItems: justify, gap: 6, margin: '6px 0' }}
      onClick={onFocus}
    >
      {isActive && !isMeasurement && (
        <div
          className="no-print"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 6,
            padding: '4px 8px',
            background: '#f1f5f9',
            border: '1px solid #cbd5e1',
            borderRadius: 6,
            fontSize: 11,
            width: '100%',
          }}
        >
          <select
            className="tool-select"
            style={{ height: 24, fontSize: 11 }}
            value={block.mode}
            onChange={(e) => onUpdate({ ...block, mode: e.target.value as 'qr' | 'barcode' })}
          >
            <option value="qr">QR Code</option>
            <option value="barcode">Code 128 Barcode</option>
          </select>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <input
              type="checkbox"
              checked={Boolean(block.autoFromDoc)}
              onChange={(e) => onUpdate({ ...block, autoFromDoc: e.target.checked })}
            />
            Auto Doc Info
          </label>
          {!block.autoFromDoc && (
            <input
              type="text"
              className="tool-input"
              style={{ flex: 1, minWidth: 130, height: 24, fontSize: 11 }}
              value={block.value}
              placeholder="Text, URL, Doc ID, Serial..."
              onChange={(e) => onUpdate({ ...block, value: e.target.value })}
            />
          )}
          <input
            type="range"
            min={72}
            max={220}
            value={block.sizePx}
            title={`Size: ${block.sizePx}px`}
            onChange={(e) => onUpdate({ ...block, sizePx: Number(e.target.value) })}
          />
          <input
            type="color"
            value={block.color || '#0f172a'}
            title="Code Color"
            onChange={(e) => onUpdate({ ...block, color: e.target.value })}
          />
          <select
            className="tool-select"
            style={{ height: 24, fontSize: 11 }}
            value={block.align}
            onChange={(e) => onUpdate({ ...block, align: e.target.value as 'left' | 'center' | 'right' })}
          >
            <option value="left">Left</option>
            <option value="center">Center</option>
            <option value="right">Right</option>
          </select>
        </div>
      )}

      <div
        style={{
          display: 'inline-flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: 8,
          borderRadius: 6,
          background: block.bgColor || '#ffffff',
          border: '1px solid #cbd5e1',
        }}
      >
        {block.mode === 'qr' ? (
          qrSvg ? (
            <div
              style={{ width: block.sizePx, height: block.sizePx, lineHeight: 0 }}
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
          ) : (
            <div style={{ width: block.sizePx, height: block.sizePx, background: '#f8fafc' }} />
          )
        ) : barcodeData ? (
          <svg
            width={Math.max(180, block.sizePx * 1.9)}
            height={Math.round(Math.max(46, block.sizePx * 0.48))}
            viewBox={`0 0 ${barcodeData.totalModules} 60`}
            preserveAspectRatio="none"
          >
            <rect x={0} y={0} width={barcodeData.totalModules} height={60} fill={block.bgColor || '#ffffff'} />
            {barcodeData.bars.map((bar, idx) => (
              <rect
                key={idx}
                x={bar.x}
                y={4}
                width={bar.width}
                height={52}
                fill={block.color || '#0f172a'}
              />
            ))}
          </svg>
        ) : null}

        {!isMeasurement ? (
          <input
            type="text"
            className="cover-editable-input"
            value={block.caption}
            placeholder="Optional QR/Barcode caption..."
            onChange={(e) => onUpdate({ ...block, caption: e.target.value })}
            style={{
              fontSize: '8.5pt',
              color: '#475569',
              textAlign: 'center',
              marginTop: 4,
              maxWidth: Math.max(140, block.mode === 'barcode' ? block.sizePx * 1.9 : block.sizePx + 40),
            }}
          />
        ) : block.caption ? (
          <div style={{ fontSize: '8.5pt', color: '#475569', textAlign: 'center', marginTop: 4 }}>
            {block.caption}
          </div>
        ) : null}
      </div>
    </div>
  );
};
