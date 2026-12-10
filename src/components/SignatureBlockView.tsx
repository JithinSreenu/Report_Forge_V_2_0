import React, { useRef, useState } from 'react';
import { PenTool, Plus, Trash2, Upload, X } from 'lucide-react';
import type { BoxBorderStyle, ReportDefaults, SignatureBlock } from '../types/document';
import { nextId } from '../utils/tableOps';

interface SignatureBlockViewProps {
  block: SignatureBlock;
  defaults: ReportDefaults;
  isSelected: boolean;
  isMeasurement?: boolean;
  onFocus: () => void;
  onUpdate: (next: SignatureBlock) => void;
}

export const SignatureBlockView: React.FC<SignatureBlockViewProps> = ({
  block,
  defaults,
  isSelected,
  isMeasurement = false,
  onFocus,
  onUpdate,
}) => {
  const [drawingIdx, setDrawingIdx] = useState<number | null>(null);
  const [penColor, setPenColor] = useState('#0f172a');
  const [isDrawing, setIsDrawing] = useState(false);
  const padRef = useRef<HTMLCanvasElement>(null);

  const showRole = block.showRole !== false;
  const showDate = block.showDate !== false;
  const accent = block.accentColor || '#334155';
  const borderStyle = block.cardBorderStyle ?? 'solid';
  const lineStyle = block.lineStyle ?? 'solid';

  const startPadStroke = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = padRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    ctx.strokeStyle = penColor;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const movePadStroke = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = padRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endPadStroke = () => {
    setIsDrawing(false);
  };

  const handleSigImageUpload = (idx: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdate({
          ...block,
          items: block.items.map((it, i) =>
            i === idx ? { ...it, signatureImageUrl: reader.result as string } : it
          ),
        });
      }
    };
    reader.readAsDataURL(f);
  };

  return (
    <div style={{ fontFamily: defaults.fontFamily }} onClick={onFocus}>
      {/* Inline Signature Customizer Bar */}
      {!isMeasurement && isSelected && (
        <div
          className="inline-object-bar no-print"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="ribbon-label">Signature Box:</span>
          <button
            type="button"
            className="tool-btn active"
            style={{ height: 22, fontSize: 10.5 }}
            onClick={() =>
              onUpdate({
                ...block,
                items: [
                  ...block.items,
                  {
                    id: nextId('sig'),
                    label: 'Reviewed By',
                    name: 'Name',
                    role: 'Designation',
                    date: new Date().toLocaleDateString('en-US'),
                  },
                ],
              })
            }
          >
            <Plus size={11} /> + Signer
          </button>
          <select
            className="tool-select"
            style={{ height: 22, fontSize: 11 }}
            title="Columns per row"
            value={block.columns ?? 0}
            onChange={(e) => onUpdate({ ...block, columns: Number(e.target.value) || undefined })}
          >
            <option value={0}>Auto Cols</option>
            <option value={1}>1 Column</option>
            <option value={2}>2 Columns</option>
            <option value={3}>3 Columns</option>
            <option value={4}>4 Columns</option>
          </select>
          <select
            className="tool-select"
            style={{ height: 22, fontSize: 11 }}
            title="Box Border Style"
            value={borderStyle}
            onChange={(e) => onUpdate({ ...block, cardBorderStyle: e.target.value as BoxBorderStyle })}
          >
            <option value="solid">Solid Box</option>
            <option value="dashed">Dashed Box</option>
            <option value="double">Double Box</option>
            <option value="none">No Box Border</option>
          </select>
          <select
            className="tool-select"
            style={{ height: 22, fontSize: 11 }}
            title="Signature Line Style"
            value={lineStyle}
            onChange={(e) =>
              onUpdate({ ...block, lineStyle: e.target.value as 'solid' | 'dashed' | 'dotted' })
            }
          >
            <option value="solid">Solid Line</option>
            <option value="dashed">Dashed Line</option>
            <option value="dotted">Dotted Line</option>
          </select>
          <label title="Accent / Line Color" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 10.5 }}>
            Line
            <input
              type="color"
              value={accent}
              onChange={(e) => onUpdate({ ...block, accentColor: e.target.value })}
              style={{ width: 20, height: 20, padding: 0, border: 'none', cursor: 'pointer' }}
            />
          </label>
          <label title="Card Background Color" style={{ display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: 10.5 }}>
            Fill
            <input
              type="color"
              value={block.bgColor || '#fafafa'}
              onChange={(e) => onUpdate({ ...block, bgColor: e.target.value })}
              style={{ width: 20, height: 20, padding: 0, border: 'none', cursor: 'pointer' }}
            />
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={showRole}
              onChange={(e) => onUpdate({ ...block, showRole: e.target.checked })}
            />
            Role
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={showDate}
              onChange={(e) => onUpdate({ ...block, showDate: e.target.checked })}
            />
            Date
          </label>
        </div>
      )}

      {isMeasurement ? (
        <div style={{ fontWeight: 700, fontSize: '10.5pt', marginBottom: 6, color: defaults.headingColor }}>
          {block.title}
        </div>
      ) : (
        <input
          className="cover-editable-input"
          value={block.title}
          onChange={(e) => onUpdate({ ...block, title: e.target.value })}
          style={{ fontWeight: 700, fontSize: '10.5pt', marginBottom: 6, color: defaults.headingColor }}
        />
      )}

      <div
        className="signature-grid"
        style={
          block.columns
            ? { gridTemplateColumns: `repeat(${block.columns}, minmax(0, 1fr))` }
            : undefined
        }
      >
        {block.items.map((sig, idx) => (
          <div
            key={sig.id}
            className="signature-card"
            style={{
              borderStyle,
              borderColor: borderStyle === 'none' ? 'transparent' : `${accent}44`,
              backgroundColor: block.bgColor || '#fafafa',
              position: 'relative',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              {isMeasurement ? (
                <div style={{ fontSize: '8.5pt', textTransform: 'uppercase', color: '#64748b', fontWeight: 700 }}>
                  {sig.label}
                </div>
              ) : (
                <input
                  className="cover-editable-input"
                  value={sig.label}
                  onChange={(e) =>
                    onUpdate({
                      ...block,
                      items: block.items.map((s, i) => (i === idx ? { ...s, label: e.target.value } : s)),
                    })
                  }
                  style={{ fontSize: '8.5pt', textTransform: 'uppercase', color: '#64748b', fontWeight: 700 }}
                />
              )}
              {!isMeasurement && block.items.length > 1 && (
                <button
                  type="button"
                  className="tool-btn danger no-print"
                  style={{ width: 20, height: 20, minWidth: 20, padding: 0 }}
                  title="Remove signer"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdate({ ...block, items: block.items.filter((_, i) => i !== idx) });
                  }}
                >
                  <Trash2 size={11} />
                </button>
              )}
            </div>

            <div
              className="signature-line"
              style={{
                borderBottomStyle: lineStyle,
                borderBottomColor: accent,
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'center',
                height: 36,
                position: 'relative',
              }}
            >
              {sig.signatureImageUrl && (
                <img
                  src={sig.signatureImageUrl}
                  alt="Signature"
                  style={{ maxHeight: 34, maxWidth: '92%', objectFit: 'contain' }}
                />
              )}
            </div>

            {!isMeasurement && isSelected && (
              <div className="no-print" style={{ display: 'flex', gap: 4, marginBottom: 4 }}>
                <button
                  type="button"
                  className="tool-btn"
                  style={{ height: 20, fontSize: 10, border: '1px solid #cbd5e1' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setDrawingIdx(idx);
                  }}
                >
                  <PenTool size={10} /> Draw
                </button>
                <label className="tool-btn" style={{ height: 20, fontSize: 10, border: '1px solid #cbd5e1', cursor: 'pointer' }}>
                  <Upload size={10} /> Upload
                  <input type="file" accept="image/*" hidden onChange={(e) => handleSigImageUpload(idx, e)} />
                </label>
                {sig.signatureImageUrl && (
                  <button
                    type="button"
                    className="tool-btn danger"
                    style={{ height: 20, fontSize: 10 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdate({
                        ...block,
                        items: block.items.map((s, i) =>
                          i === idx ? { ...s, signatureImageUrl: undefined } : s
                        ),
                      });
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
            )}

            {isMeasurement ? (
              <>
                <div style={{ fontWeight: 700, fontSize: '10pt' }}>{sig.name}</div>
                {showRole && <div style={{ fontSize: '9pt', color: '#475569' }}>{sig.role}</div>}
                {showDate && <div style={{ fontSize: '8.5pt', color: '#64748b', marginTop: 2 }}>Date: {sig.date}</div>}
              </>
            ) : (
              <>
                <input
                  className="cover-editable-input"
                  value={sig.name}
                  placeholder="Signer Name"
                  onChange={(e) =>
                    onUpdate({
                      ...block,
                      items: block.items.map((s, i) => (i === idx ? { ...s, name: e.target.value } : s)),
                    })
                  }
                  style={{ fontWeight: 700, fontSize: '10pt' }}
                />
                {showRole && (
                  <input
                    className="cover-editable-input"
                    value={sig.role}
                    placeholder="Role / Title"
                    onChange={(e) =>
                      onUpdate({
                        ...block,
                        items: block.items.map((s, i) => (i === idx ? { ...s, role: e.target.value } : s)),
                      })
                    }
                    style={{ fontSize: '9pt', color: '#475569' }}
                  />
                )}
                {showDate && (
                  <input
                    className="cover-editable-input"
                    value={sig.date}
                    placeholder="Date"
                    onChange={(e) =>
                      onUpdate({
                        ...block,
                        items: block.items.map((s, i) => (i === idx ? { ...s, date: e.target.value } : s)),
                      })
                    }
                    style={{ fontSize: '8.5pt', color: '#64748b' }}
                  />
                )}
              </>
            )}
          </div>
        ))}
      </div>

      {/* Draw Signature Modal Pad */}
      {drawingIdx !== null && (
        <div className="modal-backdrop no-print" onClick={() => setDrawingIdx(null)}>
          <div className="modal-card" style={{ width: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <span>Draw Signature ({block.items[drawingIdx]?.label})</span>
              <button type="button" className="tool-btn" onClick={() => setDrawingIdx(null)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 600 }}>Ink Color:</span>
                {['#0f172a', '#1e40af', '#0369a1'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setPenColor(c)}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: '50%',
                      background: c,
                      border: penColor === c ? '2px solid #3b82f6' : '1px solid #cbd5e1',
                      cursor: 'pointer',
                    }}
                  />
                ))}
                <button
                  type="button"
                  className="tool-btn"
                  style={{ marginLeft: 'auto', border: '1px solid #cbd5e1' }}
                  onClick={() => {
                    const c = padRef.current;
                    const ctx = c?.getContext('2d');
                    if (c && ctx) ctx.clearRect(0, 0, c.width, c.height);
                  }}
                >
                  Clear Pad
                </button>
              </div>
              <canvas
                ref={padRef}
                width={380}
                height={150}
                style={{
                  border: '1.5px dashed #94a3b8',
                  borderRadius: 6,
                  background: '#ffffff',
                  cursor: 'crosshair',
                }}
                onMouseDown={startPadStroke}
                onMouseMove={movePadStroke}
                onMouseUp={endPadStroke}
                onMouseLeave={endPadStroke}
              />
            </div>
            <div className="modal-footer">
              <button type="button" className="tool-btn" onClick={() => setDrawingIdx(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="top-btn primary"
                onClick={() => {
                  const canvas = padRef.current;
                  if (canvas) {
                    const url = canvas.toDataURL('image/png');
                    onUpdate({
                      ...block,
                      items: block.items.map((it, i) =>
                        i === drawingIdx ? { ...it, signatureImageUrl: url } : it
                      ),
                    });
                  }
                  setDrawingIdx(null);
                }}
              >
                Apply Signature
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
