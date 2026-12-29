export type PageSizeKey = 'A4' | 'A3' | 'A5' | 'B5' | 'Letter' | 'Legal' | 'Executive' | 'Custom';
export type PageOrientation = 'portrait' | 'landscape';
export type MarginPreset = 'normal' | 'narrow' | 'moderate' | 'wide' | 'custom';

export interface PageMarginsMm {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type PageNumberFormat =
  | 'numeric'
  | 'page-x'
  | 'page-of'
  | 'roman-lower'
  | 'roman-upper'
  | 'alpha-upper';

export type PageNumberPosition =
  | 'footer-left'
  | 'footer-center'
  | 'footer-right'
  | 'header-left'
  | 'header-center'
  | 'header-right';

export interface PageNumberConfig {
  enabled: boolean;
  /** 1-based physical page index where numbering starts appearing */
  startFromPage: number;
  /** 1-based physical page index where numbering stops appearing (null = end of document) */
  endAtPage: number | null;
  /** Number displayed on startFromPage (e.g. 1) */
  startNumber: number;
  format: PageNumberFormat;
  position: PageNumberPosition;
  prefix: string;
  suffix: string;
  excludeIndexPages?: boolean;
  pageNumberFreeMove?: boolean;
  pageNumberBoxPos?: { x: number; y: number } | null;
}

export interface HeaderFooterConfig {
  headerEnabled: boolean;
  headerLeft: string;
  headerCenter: string;
  headerRight: string;
  /** 1-based physical page index where header starts appearing (default 1) */
  headerStartPage?: number;
  /** 1-based physical page index where header stops appearing (null = end) */
  headerEndPage?: number | null;
  /** Optional free-drag offset for Header box like a movable text box */
  headerBoxPos?: { x: number; y: number } | null;
  headerFreeMove?: boolean;
  footerEnabled: boolean;
  footerLeft: string;
  footerCenter: string;
  footerRight: string;
  /** 1-based physical page index where footer starts appearing (default 1) */
  footerStartPage?: number;
  /** 1-based physical page index where footer stops appearing (null = end) */
  footerEndPage?: number | null;
  /** Optional free-drag offset for Footer box like a movable text box */
  footerBoxPos?: { x: number; y: number } | null;
  footerFreeMove?: boolean;
  differentFirstPage: boolean;
  showDividerLine: boolean;
  fontSize: number;
  color: string;
}

export interface ReportDefaults {
  fontFamily: string;
  baseFontSize: number; // pt
  textColor: string;
  lineHeight: number;
  h1FontSize: number;
  h2FontSize: number;
  h3FontSize: number;
  headingColor: string;
  accentColor: string;
  autoNumberHeadings: boolean;
  tableHeaderBg: string;
  tableHeaderColor: string;
  tableHeaderFontSize: number; // standard pt size for all table headers
  tableBodyFontSize: number; // standard pt size for table cells
  /** Optional constant table format/size rule across all non-exempt tables */
  enforceUniformTables?: boolean;
  /** Lock the constant table rule so it cannot be accidentally altered */
  uniformTableFormatLocked?: boolean;
  /** Active spelling & grammar locale (US / UK English) */
  spellLang?: 'en-US' | 'en-GB';
  /** Auto-Edit (auto-correct spelling, US/UK variants & grammar on blur / apply) */
  autoCorrectEnabled?: boolean;
}

export interface WatermarkConfig {
  enabled: boolean;
  kind: 'text' | 'image';
  text: string;
  fontSize: number; // pt
  color: string;
  rotation: number; // degrees
  opacity: number; // 0.03 to 0.85
  imageUrl: string;
  imageScale: number; // percentage of page width
  applyScope: 'all' | 'skip-first' | 'range';
  startPage: number;
  endPage: number | null;
}

export interface PageSetup {
  size: PageSizeKey;
  customSizeMm?: { width: number; height: number };
  orientation: PageOrientation;
  /** Optional per-physical-page orientation overrides (1-based physicalPage -> orientation) */
  pageOrientationOverrides?: Record<number, PageOrientation>;
  marginPreset: MarginPreset;
  margins: PageMarginsMm;
  pageNumbers: PageNumberConfig;
  headerFooter: HeaderFooterConfig;
  watermark?: WatermarkConfig;
}

export type CheckState = 'unchecked' | 'checked' | 'crossed';
export type TextAlign = 'left' | 'center' | 'right' | 'justify';
export type CellAlign = 'left' | 'center' | 'right';
export type NumberFormatKind =
  | 'auto'
  | 'number'
  | 'integer'
  | 'currency-usd'
  | 'currency-inr'
  | 'currency-eur'
  | 'percent';

export interface CellValidationRule {
  mode: 'range' | 'passfail';
  min?: number;
  max?: number;
  passText?: string; // comma-separated keywords like "PASS, OK, YES"
  failText?: string; // comma-separated keywords like "FAIL, NO"
}

export interface TableCell {
  id: string;
  kind: 'text' | 'checkbox';
  raw: string; // plain text, number, or Excel formula starting with '='
  checkState: CheckState;
  checkLabel: string;
  align: CellAlign;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontFamily?: string;
  color?: string;
  bgColor?: string;
  fontSize?: number;
  wrapText?: boolean; // undefined / true = wrap text; false = no-wrap single line
  colSpan?: number;
  rowSpan?: number;
  mergedInto?: { r: number; c: number };
  lockedFixed?: boolean; // preserved verbatim in next-version report templates
  numberFormat?: NumberFormatKind;
  options?: string[]; // optional in-cell dropdown choices
  validation?: CellValidationRule; // optional min/max tolerance or pass/fail highlighting
}

export interface ChecklistItem {
  id: string;
  state: CheckState;
  text: string;
}

export interface SignatureEntry {
  id: string;
  label: string;
  name: string;
  role: string;
  date: string;
  signatureImageUrl?: string;
}

export type CoverDesignId =
  | 'corporate-navy'
  | 'sidebar-accent'
  | 'geometric-split'
  | 'minimal-formal'
  | 'dark-executive'
  | 'framed-cert'
  | 'blueprint-tech'
  | 'hero-banner';

export interface CoverBlock {
  id: string;
  type: 'cover';
  badge: string;
  title: string;
  subtitle: string;
  organization: string;
  author: string;
  date: string;
  docId: string;
  version: string;
  logoUrl?: string;
  logoAlign?: 'left' | 'center' | 'right';
  logoHeightPx?: number;
  accentColor?: string;
  secondaryColor?: string;
  bgColor?: string;
  textColor?: string;
  design?: CoverDesignId;
  titleFontSize?: number;
  fontFamily?: string;
  titleAlign?: TextAlign;
  bgImageUrl?: string;
  bgImageOpacity?: number;
  classification?: string;
  footerNote?: string;
  showBadge?: boolean;
  showSubtitle?: boolean;
  showMetaGrid?: boolean;
  showBorderFrame?: boolean;
  showAccentBar?: boolean;
  showFooterStrip?: boolean;
}

export interface TocBlock {
  id: string;
  type: 'toc';
  title: string;
  maxLevel: 1 | 2 | 3;
  showPageNumbers: boolean;
  dotLeader: boolean;
  autoUpdate?: boolean;
  locked?: boolean;
  manualBlockIds?: string[];
  frozenEntries?: TocEntry[];
}

export interface HeadingBlock {
  id: string;
  type: 'heading';
  level: 1 | 2 | 3;
  html: string;
  align: TextAlign;
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  lineHeight?: number;
  letterSpacingPx?: number;
  paddingTopPx?: number;
  paddingBottomPx?: number;
  paddingLeftPx?: number;
  paddingRightPx?: number;
  marginTopPx?: number;
  marginBottomPx?: number;
  widthPx?: number | null;
  scaleFontOnResize?: boolean;
  /** True = omit automatic numbering prefix (1., 1.1) even when auto-numbering is enabled */
  numberless?: boolean;
  /** False = exclude this heading from Automatic Index generation */
  includeInIndex?: boolean;
}

export interface ParagraphBlock {
  id: string;
  type: 'paragraph';
  html: string;
  align: TextAlign;
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  lineHeight?: number;
  letterSpacingPx?: number;
  paddingTopPx?: number;
  paddingBottomPx?: number;
  paddingLeftPx?: number;
  paddingRightPx?: number;
  marginTopPx?: number;
  marginBottomPx?: number;
  listType: 'none' | 'bullet' | 'numbered';
  indent: number;
  widthPx?: number | null;
  scaleFontOnResize?: boolean;
}

export interface ChecklistBlock {
  id: string;
  type: 'checklist';
  title: string;
  items: ChecklistItem[];
}

export interface TableCaptionStyle {
  fontSize?: number;
  color?: string;
  bgColor?: string;
  align?: TextAlign;
  bold?: boolean;
  italic?: boolean;
  widthPx?: number | null;
  heightPx?: number | null;
  paddingX?: number;
  paddingY?: number;
  borderStyle?: BoxBorderStyle;
  borderColor?: string;
}

export interface TableBlock {
  id: string;
  type: 'table';
  caption: string;
  captionStyle?: TableCaptionStyle;
  hasHeaderRow: boolean;
  /** Explicit merged header row count (auto-detected from rowSpan on row 0 if omitted) */
  headerRowCount?: number;
  /** Optional explicit 0-based row indices marked as Heading rows (allows ANY row or multiple heading rows) */
  headerRowIndices?: number[];
  /** Per-table custom heading row background & text colors */
  headerBgColor?: string;
  headerTextColor?: string;
  /** Per-table custom body (other rows) background, alternating stripe & text colors */
  bodyBgColor?: string;
  bodyAltBgColor?: string;
  bodyTextColor?: string;
  /** Per-row custom background & text color overrides (0-based rowIndex -> hex) */
  rowBgColors?: Record<number, string>;
  rowTextColors?: Record<number, string>;
  /** Repeat heading rows on continuation splits/pages (default true; false = heading only on first split) */
  repeatHeaderOnSplit?: boolean;
  striped: boolean;
  showGridLines: boolean;
  colWidths: number[]; // relative percentage weights summing ~100
  rowHeights?: (number | null)[]; // optional explicit pixel height per row (null = auto)
  widthPx?: number | null;
  heightPx?: number | null;
  scaleFontOnResize?: boolean;
  keepOnSinglePage?: boolean;
  /** Exception override when global "Constant All Table Format & Size" is active */
  exemptFromUniformFormat?: boolean;
  /** Per-split-slice independent move offsets (sliceStartRow -> offset) when table splits across pages */
  splitPartOffsets?: Record<number, { x: number; y: number }>;
  align?: CellAlign;
  freePosition?: boolean;
  offsetX?: number;
  offsetY?: number;
  lockedFixed?: boolean;
  rows: TableCell[][];
}

export type BoxBorderStyle = 'solid' | 'dashed' | 'dotted' | 'double' | 'none';

export interface TextBoxBlock {
  id: string;
  type: 'textbox';
  html: string;
  align: TextAlign;
  widthPx: number;
  heightPx: number | null;
  scaleFontOnResize?: boolean;
  freePosition?: boolean;
  offsetX?: number;
  offsetY?: number;
  borderStyle: BoxBorderStyle;
  borderWidth: number;
  borderColor: string;
  borderRadius: number;
  bgColor: string;
  textColor: string;
  fontFamily?: string;
  fontSize?: number;
  lineHeight?: number;
  letterSpacingPx?: number;
  padding: number;
  paddingTopPx?: number;
  paddingBottomPx?: number;
  paddingLeftPx?: number;
  paddingRightPx?: number;
  marginTopPx?: number;
  marginBottomPx?: number;
  shadow?: boolean;
  lockedFixed?: boolean;
}

export interface CalloutBlock {
  id: string;
  type: 'callout';
  variant: 'info' | 'warning' | 'success' | 'note';
  title: string;
  html: string;
  lineHeight?: number;
  letterSpacingPx?: number;
  paddingTopPx?: number;
  paddingBottomPx?: number;
  paddingLeftPx?: number;
  paddingRightPx?: number;
  marginTopPx?: number;
  marginBottomPx?: number;
  widthPx?: number | null;
  scaleFontOnResize?: boolean;
  lockedFixed?: boolean;
}

export interface ImageBlock {
  id: string;
  type: 'image';
  src: string;
  alt: string;
  caption: string;
  widthPercent: number;
  widthPx?: number | null;
  heightPx?: number | null;
  align: CellAlign;
  freePosition?: boolean;
  offsetX?: number;
  offsetY?: number;
  borderStyle?: BoxBorderStyle;
  borderWidth?: number;
  borderColor?: string;
  borderRadius?: number;
  opacity?: number;
  rotation?: number;
  shadow?: boolean;
  objectFit?: 'contain' | 'cover' | 'fill';
  lockedFixed?: boolean;
}

export interface SignatureBlock {
  id: string;
  type: 'signature';
  title: string;
  items: SignatureEntry[];
  columns?: number; // 0/undefined = auto-fit, or 1..4
  cardBorderStyle?: BoxBorderStyle;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  accentColor?: string;
  bgColor?: string;
  showRole?: boolean;
  showDate?: boolean;
  lockedFixed?: boolean;
}

export interface DividerBlock {
  id: string;
  type: 'divider';
}

export interface PageBreakBlock {
  id: string;
  type: 'pagebreak';
}

export type StampPreset = 'CONFIDENTIAL' | 'VERIFIED' | 'CALIBRATED' | 'APPROVED' | 'QA PASSED' | 'DRAFT';

export interface StampBlock {
  id: string;
  type: 'stamp';
  text: string;
  subtext: string;
  shape: 'seal' | 'box' | 'pill';
  color: string;
  rotation: number;
  opacity: number;
  widthPx: number;
  align: CellAlign;
  freePosition?: boolean;
  offsetX?: number;
  offsetY?: number;
  lockedFixed?: boolean;
}

export interface RevisionEntry {
  id: string;
  version: string;
  date: string;
  author: string;
  summary: string;
  approvedBy: string;
}

export interface RevisionHistoryBlock {
  id: string;
  type: 'revision';
  title: string;
  entries: RevisionEntry[];
  lockedFixed?: boolean;
}

export type ChartKind = 'bar' | 'line' | 'pie';
export type ChartPalette = 'corporate' | 'emerald' | 'sunset' | 'monochrome';

export interface ChartBlock {
  id: string;
  type: 'chart';
  title: string;
  chartKind: ChartKind;
  sourceTableId: string; // linked TableBlock.id
  labelCol: number; // 0-based column index for labels
  valueCols: number[]; // 0-based column indices for numeric series
  heightPx: number;
  palette: ChartPalette;
  showValues: boolean;
  showLegend: boolean;
  align: CellAlign;
  lockedFixed?: boolean;
}

export interface QrBarcodeBlock {
  id: string;
  type: 'qr';
  mode: 'qr' | 'barcode';
  value: string;
  caption: string;
  sizePx: number;
  color: string;
  bgColor: string;
  align: CellAlign;
  autoFromDoc?: boolean; // auto-encodes doc title/id/version
  lockedFixed?: boolean;
}

export interface ListOfItemsBlock {
  id: string;
  type: 'list-items';
  kind: 'tables' | 'figures';
  title: string;
  showPageNumbers: boolean;
  dotLeader: boolean;
}

export interface ReviewComment {
  id: string;
  blockId: string;
  author: string;
  text: string;
  createdAt: string;
  resolved: boolean;
}

export type DocBlock =
  | CoverBlock
  | TocBlock
  | HeadingBlock
  | ParagraphBlock
  | ChecklistBlock
  | TableBlock
  | TextBoxBlock
  | CalloutBlock
  | ImageBlock
  | SignatureBlock
  | StampBlock
  | RevisionHistoryBlock
  | ChartBlock
  | QrBarcodeBlock
  | ListOfItemsBlock
  | DividerBlock
  | PageBreakBlock;

export type TemplateItemKind = 'table' | 'report' | 'textbox' | 'block';

export interface SavedTemplateItem {
  id: string;
  name: string;
  className: string; // e.g., "Financial", "QA & Inspection", "Operations", etc.
  kind: TemplateItemKind;
  description: string;
  tags: string[];
  searchText: string;
  createdAt: string;
  author?: string;
  fixedBlockIds?: string[];
  payload: DocBlock | ReportDocument;
}

export interface ReportDocument {
  id: string;
  title: string;
  updatedAt: string;
  /** Configured physical page number after which the Index is inserted on Finalize / Complete */
  indexAfterPage?: number;
  defaults: ReportDefaults;
  pageSetup: PageSetup;
  blocks: DocBlock[];
  /** Non-printing collaborative review comments attached to block IDs */
  comments?: ReviewComment[];
}

export interface TocEntry {
  blockId: string;
  level: 1 | 2 | 3;
  numberLabel: string;
  text: string;
  physicalPage: number; // 1-based physical page
  displayPage: string; // formatted page number or physical page string
}

export interface EvaluatedCell {
  display: string;
  value: number | string | boolean | null;
  error?: string;
  isFormula: boolean;
}
