import React from 'react';
import { Palette, Upload } from 'lucide-react';
import type { CoverBlock, CoverDesignId, ReportDefaults } from '../types/document';

interface CoverPageViewProps {
  block: CoverBlock;
  defaults: ReportDefaults;
  isMeasurement?: boolean;
  onFocusBlock: (blockId: string) => void;
  onUpdateBlock: (next: CoverBlock) => void;
  onOpenDesigner?: () => void;
}

export const CoverPageView: React.FC<CoverPageViewProps> = ({
  block: cb,
  defaults,
  isMeasurement = false,
  onFocusBlock,
  onUpdateBlock,
  onOpenDesigner,
}) => {
  const design: CoverDesignId = cb.design ?? 'corporate-navy';
  const isDark = design === 'dark-executive';
  const accent = cb.accentColor || defaults.accentColor || '#1e3a8a';
  const secondary = cb.secondaryColor || '#3b82f6';
  const bg = cb.bgColor || (isDark ? '#0f172a' : design === 'framed-cert' ? '#fffdf7' : design === 'blueprint-tech' ? '#f0f9ff' : '#ffffff');
  const fg = cb.textColor || (isDark ? '#f8fafc' : defaults.headingColor || '#0f172a');
  const mutedFg = isDark ? '#cbd5e1' : '#475569';
  const borderCol = isDark ? 'rgba(248,250,252,0.22)' : '#cbd5e1';
  const fontFam = cb.fontFamily || defaults.fontFamily;
  const titleSize = cb.titleFontSize ?? 25;
  const titleAlign = cb.titleAlign ?? (design === 'minimal-formal' || design === 'framed-cert' || design === 'hero-banner' ? 'center' : 'left');
  const logoAlign = cb.logoAlign ?? 'right';
  const logoH = cb.logoHeightPx ?? 56;
  const showBadge = cb.showBadge !== false;
  const showSubtitle = cb.showSubtitle !== false;
  const showMetaGrid = cb.showMetaGrid !== false;
  const showBorderFrame = cb.showBorderFrame ?? (design === 'framed-cert' || design === 'blueprint-tech');
  const showAccentBar = cb.showAccentBar !== false;
  const showFooterStrip = cb.showFooterStrip !== false;
  const isBannerHeader = design === 'geometric-split' || design === 'hero-banner';

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateBlock({ ...cb, logoUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const containerStyle: React.CSSProperties = {
    fontFamily: fontFam,
    backgroundColor: bg,
    color: fg,
    position: 'relative',
    minHeight: 740,
    padding: design === 'sidebar-accent' ? '36px 36px 28px 54px' : isBannerHeader ? '0 0 28px 0' : '36px',
    borderRadius: design === 'framed-cert' ? 2 : 6,
    border: showBorderFrame
      ? design === 'framed-cert'
        ? `4px double ${accent}`
        : `1.5px solid ${accent}`
      : isDark
      ? 'none'
      : '1px solid #e2e8f0',
    backgroundImage:
      design === 'blueprint-tech'
        ? 'linear-gradient(to right, rgba(3,105,161,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(3,105,161,0.08) 1px, transparent 1px)'
        : 'none',
    backgroundSize: design === 'blueprint-tech' ? '22px 22px' : undefined,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    overflow: 'hidden',
  };

  const logoElement = cb.logoUrl ? (
    <div style={{ position: 'relative', display: 'inline-block' }}>
      <img
        src={cb.logoUrl}
        alt="Report Logo"
        style={{ maxHeight: logoH, maxWidth: 200, objectFit: 'contain', display: 'block' }}
      />
      {!isMeasurement && (
        <button
          type="button"
          className="no-print"
          title="Remove logo"
          onClick={(e) => {
            e.stopPropagation();
            onUpdateBlock({ ...cb, logoUrl: undefined });
          }}
          style={{
            position: 'absolute',
            top: -6,
            right: -6,
            width: 18,
            height: 18,
            borderRadius: '50%',
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            color: '#0f172a',
            cursor: 'pointer',
            fontSize: 10,
          }}
        >
          ×
        </button>
      )}
    </div>
  ) : !isMeasurement ? (
    <label
      className="tool-btn no-print"
      style={{
        border: `1px dashed ${isDark ? 'rgba(255,255,255,0.4)' : '#cbd5e1'}`,
        fontSize: 11,
        cursor: 'pointer',
        background: isBannerHeader || isDark ? 'rgba(255,255,255,0.14)' : '#ffffff',
        color: isBannerHeader || isDark ? '#ffffff' : '#334155',
      }}
    >
      <Upload size={12} /> Add Logo
      <input type="file" accept="image/*" hidden onChange={handleLogoUpload} />
    </label>
  ) : null;

  const badgeAndTitleColor = isBannerHeader ? '#ffffff' : fg;
  const subColor = isBannerHeader ? 'rgba(255,255,255,0.88)' : mutedFg;
  const topBannerStyle: React.CSSProperties = isBannerHeader
    ? {
        background: `linear-gradient(135deg, ${accent} 0%, ${secondary} 100%)`,
        color: '#ffffff',
        padding: '44px 36px 40px 36px',
        clipPath: design === 'geometric-split' ? 'polygon(0 0, 100% 0, 100% 84%, 0 100%)' : undefined,
        position: 'relative',
      }
    : {};

  return (
    <div
      className="cover-block cover-designed"
      data-cover-design={design}
      style={containerStyle}
      onClick={() => onFocusBlock(cb.id)}
    >
      {/* Optional Background Image Overlay */}
      {cb.bgImageUrl && (
        <img
          src={cb.bgImageUrl}
          alt=""
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            opacity: cb.bgImageOpacity ?? 0.16,
            pointerEvents: 'none',
            zIndex: 0,
          }}
        />
      )}

      {/* Sidebar vertical accent bar */}
      {design === 'sidebar-accent' && showAccentBar && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: 20,
            background: `linear-gradient(180deg, ${accent} 0%, ${secondary} 100%)`,
            zIndex: 1,
          }}
        />
      )}

      {/* Top quick Customize Cover button (editor-only, hidden in print & exports) */}
      {!isMeasurement && onOpenDesigner && (
        <button
          type="button"
          className="no-print cover-design-btn"
          onClick={(e) => {
            e.stopPropagation();
            onFocusBlock(cb.id);
            onOpenDesigner();
          }}
          title="Open Cover Page Design Studio (8 Presets, Colors, Logo, Background)"
        >
          <Palette size={12} /> Design Cover
        </button>
      )}

      {/* Header / Title Area */}
      <div style={{ position: 'relative', zIndex: 2, ...topBannerStyle }}>
        {/* Logo Row */}
        <div
          style={{
            display: 'flex',
            justifyContent:
              logoAlign === 'center' ? 'center' : logoAlign === 'left' ? 'flex-start' : 'space-between',
            alignItems: 'center',
            gap: 14,
            marginBottom: 18,
          }}
        >
          {logoAlign === 'right' && (
            <div style={{ flex: 1 }}>
              {showAccentBar && !isBannerHeader && design !== 'sidebar-accent' && (
                <div
                  style={{
                    width: titleAlign === 'center' ? 72 : 64,
                    height: 5,
                    borderRadius: 3,
                    background: `linear-gradient(90deg, ${accent}, ${secondary})`,
                    marginBottom: 10,
                    marginLeft: titleAlign === 'center' ? 'auto' : undefined,
                    marginRight: titleAlign === 'center' ? 'auto' : undefined,
                  }}
                />
              )}
              {cb.classification && (
                <span
                  style={{
                    display: 'inline-block',
                    fontSize: '8.5pt',
                    fontWeight: 700,
                    letterSpacing: '0.09em',
                    padding: '2px 8px',
                    borderRadius: 3,
                    background: isBannerHeader || isDark ? 'rgba(255,255,255,0.18)' : `${accent}18`,
                    color: isBannerHeader ? '#ffffff' : accent,
                    border: `1px solid ${isBannerHeader ? 'rgba(255,255,255,0.35)' : `${accent}40`}`,
                  }}
                >
                  {cb.classification}
                </span>
              )}
            </div>
          )}
          {logoElement}
        </div>

        {/* Badge */}
        {showBadge && (
          <div style={{ textAlign: titleAlign, marginBottom: 10 }}>
            {isMeasurement ? (
              <div
                style={{
                  fontSize: '9.5pt',
                  fontWeight: 700,
                  letterSpacing: '0.12em',
                  color: isBannerHeader ? 'rgba(255,255,255,0.92)' : accent,
                }}
              >
                {cb.badge}
              </div>
            ) : (
              <input
                className="cover-editable-input"
                value={cb.badge}
                onChange={(e) => onUpdateBlock({ ...cb, badge: e.target.value })}
                style={{
                  fontSize: '9.5pt',
                  fontWeight: 700,
                  letterSpacing: '0.12em',
                  color: isBannerHeader ? '#ffffff' : accent,
                  textAlign: titleAlign,
                }}
              />
            )}
          </div>
        )}

        {/* Title */}
        <div style={{ marginTop: 14, textAlign: titleAlign }}>
          {isMeasurement ? (
            <div
              style={{
                fontSize: `${titleSize}pt`,
                fontWeight: 800,
                color: badgeAndTitleColor,
                lineHeight: 1.18,
                textAlign: titleAlign,
              }}
            >
              {cb.title}
            </div>
          ) : (
            <textarea
              className="cover-editable-input"
              rows={2}
              value={cb.title}
              onChange={(e) => onUpdateBlock({ ...cb, title: e.target.value })}
              style={{
                fontSize: `${titleSize}pt`,
                fontWeight: 800,
                color: badgeAndTitleColor,
                lineHeight: 1.18,
                resize: 'none',
                textAlign: titleAlign,
              }}
            />
          )}

          {/* Subtitle */}
          {showSubtitle && (
            isMeasurement ? (
              <div
                style={{
                  fontSize: '12.5pt',
                  color: subColor,
                  marginTop: 12,
                  lineHeight: 1.45,
                  textAlign: titleAlign,
                }}
              >
                {cb.subtitle}
              </div>
            ) : (
              <textarea
                className="cover-editable-input"
                rows={2}
                value={cb.subtitle}
                onChange={(e) => onUpdateBlock({ ...cb, subtitle: e.target.value })}
                style={{
                  fontSize: '12.5pt',
                  color: subColor,
                  marginTop: 10,
                  lineHeight: 1.45,
                  resize: 'none',
                  textAlign: titleAlign,
                }}
              />
            )
          )}
        </div>
      </div>

      {/* Bottom Metadata Grid & Footer Strip */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          padding: isBannerHeader ? '0 36px' : 0,
        }}
      >
        {showMetaGrid && (
          <div
            style={{
              borderTop: `1.5px solid ${borderCol}`,
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '12px 18px',
              fontSize: '10pt',
              color: fg,
              background: design === 'blueprint-tech' ? 'rgba(255,255,255,0.85)' : undefined,
              padding: design === 'blueprint-tech' ? 16 : '18px 0 0 0',
              borderRadius: design === 'blueprint-tech' ? 6 : 0,
              border: design === 'blueprint-tech' ? `1px solid ${borderCol}` : undefined,
            }}
          >
            <div>
              <div style={{ fontSize: '8pt', color: mutedFg, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Organization
              </div>
              {isMeasurement ? (
                <div style={{ fontWeight: 600 }}>{cb.organization}</div>
              ) : (
                <input
                  className="cover-editable-input"
                  value={cb.organization}
                  onChange={(e) => onUpdateBlock({ ...cb, organization: e.target.value })}
                  style={{ fontWeight: 600, color: fg }}
                />
              )}
            </div>
            <div>
              <div style={{ fontSize: '8pt', color: mutedFg, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Author / Team
              </div>
              {isMeasurement ? (
                <div style={{ fontWeight: 600 }}>{cb.author}</div>
              ) : (
                <input
                  className="cover-editable-input"
                  value={cb.author}
                  onChange={(e) => onUpdateBlock({ ...cb, author: e.target.value })}
                  style={{ fontWeight: 600, color: fg }}
                />
              )}
            </div>
            <div>
              <div style={{ fontSize: '8pt', color: mutedFg, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Date
              </div>
              {isMeasurement ? (
                <div>{cb.date}</div>
              ) : (
                <input
                  className="cover-editable-input"
                  value={cb.date}
                  onChange={(e) => onUpdateBlock({ ...cb, date: e.target.value })}
                  style={{ color: fg }}
                />
              )}
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '8pt', color: mutedFg, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Document ID
                </div>
                {isMeasurement ? (
                  <div>{cb.docId}</div>
                ) : (
                  <input
                    className="cover-editable-input"
                    value={cb.docId}
                    onChange={(e) => onUpdateBlock({ ...cb, docId: e.target.value })}
                    style={{ color: fg }}
                  />
                )}
              </div>
              <div style={{ width: 76 }}>
                <div style={{ fontSize: '8pt', color: mutedFg, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Version
                </div>
                {isMeasurement ? (
                  <div>{cb.version}</div>
                ) : (
                  <input
                    className="cover-editable-input"
                    value={cb.version}
                    onChange={(e) => onUpdateBlock({ ...cb, version: e.target.value })}
                    style={{ color: fg }}
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {showFooterStrip && (
          <div
            style={{
              marginTop: 18,
              paddingTop: 10,
              borderTop: `3px solid ${accent}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '8.5pt',
              color: mutedFg,
            }}
          >
            {isMeasurement ? (
              <span>{cb.footerNote || 'Generated with ReportForge Studio'}</span>
            ) : (
              <input
                className="cover-editable-input"
                value={cb.footerNote ?? ''}
                placeholder="Optional cover footer note (e.g., Controlled Copy / Internal Use)"
                onChange={(e) => onUpdateBlock({ ...cb, footerNote: e.target.value })}
                style={{ fontSize: '8.5pt', color: mutedFg, flex: 1 }}
              />
            )}
            <span style={{ fontWeight: 700, color: accent, marginLeft: 10, whiteSpace: 'nowrap' }}>
              {cb.docId} · {cb.version}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
