import type { CoverDesignId } from '../types/document';

export interface CoverDesignPreset {
  id: CoverDesignId;
  name: string;
  desc: string;
  accentColor: string;
  secondaryColor: string;
  bgColor: string;
  textColor: string;
  titleAlign: 'left' | 'center' | 'right';
  showBorderFrame: boolean;
  showAccentBar: boolean;
  showFooterStrip: boolean;
}

export const COVER_DESIGN_PRESETS: CoverDesignPreset[] = [
  {
    id: 'corporate-navy',
    name: 'Corporate Navy',
    desc: 'Classic executive header bar, clean title, and crisp 2×2 metadata grid.',
    accentColor: '#1e3a8a',
    secondaryColor: '#3b82f6',
    bgColor: '#ffffff',
    textColor: '#0f172a',
    titleAlign: 'left',
    showBorderFrame: false,
    showAccentBar: true,
    showFooterStrip: true,
  },
  {
    id: 'sidebar-accent',
    name: 'Modern Left Bar',
    desc: 'Bold vertical accent stripe with clean modern minimalist typography.',
    accentColor: '#0f766e',
    secondaryColor: '#14b8a6',
    bgColor: '#f8fafc',
    textColor: '#0f172a',
    titleAlign: 'left',
    showBorderFrame: false,
    showAccentBar: true,
    showFooterStrip: true,
  },
  {
    id: 'geometric-split',
    name: 'Geometric Split Banner',
    desc: 'Rich gradient upper hero banner paired with a crisp white details footer.',
    accentColor: '#1e3a5f',
    secondaryColor: '#2563eb',
    bgColor: '#ffffff',
    textColor: '#0f172a',
    titleAlign: 'left',
    showBorderFrame: false,
    showAccentBar: true,
    showFooterStrip: true,
  },
  {
    id: 'minimal-formal',
    name: 'Minimal Formal / Academic',
    desc: 'Centered formal layout ideal for C32, C25, CUSCE, ISO, and inspection reports.',
    accentColor: '#1e40af',
    secondaryColor: '#64748b',
    bgColor: '#ffffff',
    textColor: '#0f172a',
    titleAlign: 'center',
    showBorderFrame: false,
    showAccentBar: true,
    showFooterStrip: true,
  },
  {
    id: 'dark-executive',
    name: 'Dark Executive',
    desc: 'Full-bleed deep navy cover with gold accent line and high-contrast light type.',
    accentColor: '#f59e0b',
    secondaryColor: '#38bdf8',
    bgColor: '#0f172a',
    textColor: '#f8fafc',
    titleAlign: 'left',
    showBorderFrame: false,
    showAccentBar: true,
    showFooterStrip: true,
  },
  {
    id: 'framed-cert',
    name: 'Framed Certificate',
    desc: 'Double-framed formal border suitable for audits, compliance, and approvals.',
    accentColor: '#7c2d12',
    secondaryColor: '#b45309',
    bgColor: '#fffdf7',
    textColor: '#1c1917',
    titleAlign: 'center',
    showBorderFrame: true,
    showAccentBar: true,
    showFooterStrip: true,
  },
  {
    id: 'blueprint-tech',
    name: 'Technical Blueprint',
    desc: 'Subtle engineering grid background with crisp technical specification card.',
    accentColor: '#0369a1',
    secondaryColor: '#0ea5e9',
    bgColor: '#f0f9ff',
    textColor: '#0c4a6e',
    titleAlign: 'left',
    showBorderFrame: true,
    showAccentBar: true,
    showFooterStrip: true,
  },
  {
    id: 'hero-banner',
    name: 'Photo / Split Hero',
    desc: 'Designed for uploaded cover background photos with adjustable tint overlay.',
    accentColor: '#4f46e5',
    secondaryColor: '#06b6d4',
    bgColor: '#ffffff',
    textColor: '#0f172a',
    titleAlign: 'center',
    showBorderFrame: false,
    showAccentBar: true,
    showFooterStrip: true,
  },
];
