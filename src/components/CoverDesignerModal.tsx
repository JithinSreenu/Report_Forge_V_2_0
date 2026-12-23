import React, { useState } from 'react';
import { Palette, Upload, X } from 'lucide-react';
import type { CoverBlock, ReportDefaults, TextAlign } from '../types/document';
import { FONT_FAMILIES } from '../utils/richText';
import { nextId } from '../utils/tableOps';
import { COVER_DESIGN_PRESETS } from '../data/coverPresets';
import { CoverPageView } from './CoverPageView';

interface CoverDesignerModalProps {
  existingCover: CoverBlock | null;
  defaults: ReportDefaults;
  documentTitle: string;
  onApply: (cover: CoverBlock, insertAtTop: boolean) => void;
  onClose: () => void;
}

const CLASSIFICATION_OPTIONS = ['', 'PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'DRAFT', 'APPROVED', 'FINAL'];

export const CoverDesignerModal: React.FC<CoverDesignerModalProps> = ({
  existingCover,
  defaults,
  documentTitle,
  onApply,
  onClose,
}) => {
  const [draft, setDraft] = useState<CoverBlock>(() =>
    existingCover
      ? { ...existingCover }
      : {
          id: nextId('cov'),
          type: 'cover',
          badge: 'OFFICIAL REPORT',
          title: documentTitle || 'Annual Performance & Technical Report',
          subtitle: 'Comprehensive Assessment, Metrics & Compliance Summary',
          organization: 'Your Organization Name',
          author: 'Author / Engineering Team',
          date: new Date().toISOString().slice(0, 10),
          docId: 'RPT-2026-001',
          version: 'v1.0',
          design: 'corporate-navy',
          accentColor: defaults.accentColor || '#1e3a8a',
          secondaryColor: '#3b82f6',
          bgColor: '#ffffff',
          textColor: '#0f172a',
          titleFontSize: 25,
          titleAlign: 'left',
          showBadge: true,
          showSubtitle: true,
          showMetaGrid: true,
          showAccentBar: true,
          showFooterStrip: true,
          classification: 'INTERNAL',
        }
  );

  const patch = (next: Partial<CoverBlock>) => setDraft((prev) => ({ ...prev, ...next }));

  const applyPreset = (presetId: string) => {
    const p = COVER_DESIGN_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    patch({
      design: p.id,
      accentColor: p.accentColor,
      secondaryColor: p.secondaryColor,
      bgColor: p.bgColor,
      textColor: p.textColor,
      titleAlign: p.titleAlign,
      showBorderFrame: p.showBorderFrame,
      showAccentBar: p.showAccentBar,
      showFooterStrip: p.showFooterStrip,
    });
  };

  const handleImageFile = (field: 'logoUrl' | 'bgImageUrl') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') patch({ [field]: reader.result });
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div
        className="modal-card cover-designer-modal"
        style={{ width: 980, maxWidth: '96vw', maxHeight: '92vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Palette size={16} /> Cover Page Design Studio (8 Presets)
          </span>
          <button type="button" className="tool-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body cover-designer-body">
          {/* Left Column: Preset Gallery + Styling Controls */}
          <div className="cover-designer-controls">
            <div>
              <div className="cd-section-title">1. Choose Cover Layout Preset</div>
              <div className="cover-preset-grid">
                {COVER_DESIGN_PRESETS.map((p) => {
                  const selected = (draft.design ?? 'corporate-navy') === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`cover-preset-card ${selected ? 'active' : ''}`}
                      onClick={() => applyPreset(p.id)}
                      title={p.desc}
                    >
                      <div
                        className="cover-preset-swatch"
                        style={{
                          background:
                            p.id === 'geometric-split' || p.id === 'hero-banner'
                              ? `linear-gradient(135deg, ${p.accentColor} 0%, ${p.secondaryColor} 100%)`
                              : p.bgColor,
                          borderLeft: p.id === 'sidebar-accent' ? `8px solid ${p.accentColor}` : undefined,
                          border: p.showBorderFrame ? `2px solid ${p.accentColor}` : '1px solid #cbd5e1',
                        }}
                      >
                        <div
                          style={{
                            width: '55%',
                            height: 4,
                            background: p.id === 'geometric-split' || p.id === 'hero-banner' || p.id === 'dark-executive' ? '#ffffff' : p.accentColor,
                            borderRadius: 2,
                          }}
                        />
                        <div
                          style={{
                            width: '80%',
                            height: 3,
                            background: p.id === 'geometric-split' || p.id === 'hero-banner' || p.id === 'dark-executive' ? 'rgba(255,255,255,0.65)' : '#94a3b8',
                            borderRadius: 2,
                          }}
                        />
                      </div>
                      <span className="cover-preset-name">{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="cd-section-title">2. Colors &amp; Typography</div>
              <div className="cd-grid-2">
                <label className="cd-field">
                  Primary Color
                  <input type="color" value={draft.accentColor || '#1e3a8a'} onChange={(e) => patch({ accentColor: e.target.value })} />
                </label>
                <label className="cd-field">
                  Secondary Color
                  <input type="color" value={draft.secondaryColor || '#3b82f6'} onChange={(e) => patch({ secondaryColor: e.target.value })} />
                </label>
                <label className="cd-field">
                  Background
                  <input type="color" value={draft.bgColor || '#ffffff'} onChange={(e) => patch({ bgColor: e.target.value })} />
                </label>
                <label className="cd-field">
                  Text Color
                  <input type="color" value={draft.textColor || '#0f172a'} onChange={(e) => patch({ textColor: e.target.value })} />
                </label>
              </div>
              <div className="cd-grid-2" style={{ marginTop: 8 }}>
                <label className="cd-field">
                  Font Family
                  <select
                    className="tool-select"
                    value={draft.fontFamily || defaults.fontFamily}
                    onChange={(e) => patch({ fontFamily: e.target.value })}
                  >
                    {FONT_FAMILIES.map((f) => (
                      <option key={f.label} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="cd-field">
                  Title Size (pt)
                  <input
                    type="number"
                    min={16}
                    max={44}
                    className="tool-input"
                    value={draft.titleFontSize ?? 25}
                    onChange={(e) => patch({ titleFontSize: Math.max(16, Math.min(44, Number(e.target.value) || 25)) })}
                  />
                </label>
              </div>
              <div className="cd-grid-2" style={{ marginTop: 8 }}>
                <label className="cd-field">
                  Title Alignment
                  <select
                    className="tool-select"
                    value={draft.titleAlign ?? 'left'}
                    onChange={(e) => patch({ titleAlign: e.target.value as TextAlign })}
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </label>
                <label className="cd-field">
                  Classification Pill
                  <select
                    className="tool-select"
                    value={draft.classification ?? ''}
                    onChange={(e) => patch({ classification: e.target.value || undefined })}
                  >
                    {CLASSIFICATION_OPTIONS.map((c) => (
                      <option key={c || 'none'} value={c}>
                        {c || '(None)'}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div>
              <div className="cd-section-title">3. Logo &amp; Background Image</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <label className="tool-btn" style={{ cursor: 'pointer' }}>
                  <Upload size={12} /> {draft.logoUrl ? 'Change Logo' : 'Upload Logo'}
                  <input type="file" accept="image/*" hidden onChange={handleImageFile('logoUrl')} />
                </label>
                {draft.logoUrl && (
                  <button type="button" className="tool-btn danger" onClick={() => patch({ logoUrl: undefined })}>
                    Clear Logo
                  </button>
                )}
                <label className="tool-btn" style={{ cursor: 'pointer' }}>
                  <Upload size={12} /> {draft.bgImageUrl ? 'Change Bg Photo' : 'Bg Photo'}
                  <input type="file" accept="image/*" hidden onChange={handleImageFile('bgImageUrl')} />
                </label>
                {draft.bgImageUrl && (
                  <button type="button" className="tool-btn danger" onClick={() => patch({ bgImageUrl: undefined })}>
                    Clear Bg
                  </button>
                )}
              </div>
              <div className="cd-grid-2" style={{ marginTop: 8 }}>
                <label className="cd-field">
                  Logo Align
                  <select
                    className="tool-select"
                    value={draft.logoAlign ?? 'right'}
                    onChange={(e) => patch({ logoAlign: e.target.value as 'left' | 'center' | 'right' })}
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </label>
                <label className="cd-field">
                  Logo Height ({draft.logoHeightPx ?? 56}px)
                  <input
                    type="range"
                    min={28}
                    max={110}
                    value={draft.logoHeightPx ?? 56}
                    onChange={(e) => patch({ logoHeightPx: Number(e.target.value) })}
                  />
                </label>
              </div>
              {draft.bgImageUrl && (
                <label className="cd-field" style={{ marginTop: 8 }}>
                  Background Opacity ({Math.round((draft.bgImageOpacity ?? 0.16) * 100)}%)
                  <input
                    type="range"
                    min={5}
                    max={65}
                    value={Math.round((draft.bgImageOpacity ?? 0.16) * 100)}
                    onChange={(e) => patch({ bgImageOpacity: Number(e.target.value) / 100 })}
                  />
                </label>
              )}
            </div>

            <div>
              <div className="cd-section-title">4. Visible Elements</div>
              <div className="cd-checks-grid">
                <label><input type="checkbox" checked={draft.showBadge !== false} onChange={(e) => patch({ showBadge: e.target.checked })} /> Top Badge</label>
                <label><input type="checkbox" checked={draft.showSubtitle !== false} onChange={(e) => patch({ showSubtitle: e.target.checked })} /> Subtitle</label>
                <label><input type="checkbox" checked={draft.showMetaGrid !== false} onChange={(e) => patch({ showMetaGrid: e.target.checked })} /> Metadata Grid</label>
                <label><input type="checkbox" checked={draft.showAccentBar !== false} onChange={(e) => patch({ showAccentBar: e.target.checked })} /> Accent Bar</label>
                <label><input type="checkbox" checked={Boolean(draft.showBorderFrame)} onChange={(e) => patch({ showBorderFrame: e.target.checked })} /> Outer Frame</label>
                <label><input type="checkbox" checked={draft.showFooterStrip !== false} onChange={(e) => patch({ showFooterStrip: e.target.checked })} /> Footer Strip</label>
              </div>
            </div>
          </div>

          {/* Right Column: Live Scaled Cover Preview */}
          <div className="cover-designer-preview-col">
            <div style={{ fontSize: 11.5, fontWeight: 700, color: '#475569', marginBottom: 8 }}>
              Live Cover Preview (edits inside page too)
            </div>
            <div className="cover-preview-stage">
              <div
                style={{
                  position: 'absolute',
                  top: 8,
                  left: 8,
                  width: 640,
                  transform: 'scale(0.605)',
                  transformOrigin: 'top left',
                }}
              >
                <CoverPageView
                  block={draft}
                  defaults={defaults}
                  isMeasurement
                  onFocusBlock={() => undefined}
                  onUpdateBlock={setDraft}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="modal-footer" style={{ gap: 8 }}>
          <button type="button" className="tool-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="top-btn primary"
            onClick={() => {
              onApply(draft, !existingCover);
              onClose();
            }}
          >
            {existingCover ? 'Apply Cover Design' : 'Insert Cover Page at Page 1'}
          </button>
        </div>
      </div>
    </div>
  );
};
