import type {
  DocBlock,
  HeaderFooterConfig,
  HeadingBlock,
  MarginPreset,
  PageMarginsMm,
  PageNumberConfig,
  PageNumberFormat,
  PageOrientation,
  PageSetup,
  PageSizeKey,
  ParagraphBlock,
  ReportDefaults,
  TocBlock,
  TocEntry,
} from '../types/document';
import { getEffectiveHeaderRowCount } from './tableOps';

export function shouldRenderHeaderFooterBand(
  physicalPage: number,
  hf: HeaderFooterConfig,
  band: 'header' | 'footer'
): boolean {
  if (hf.differentFirstPage && physicalPage === 1) return false;
  if (band === 'header') {
    if (!hf.headerEnabled) return false;
    const start = Math.max(1, hf.headerStartPage ?? 1);
    const end = hf.headerEndPage ?? null;
    if (physicalPage < start) return false;
    if (end !== null && physicalPage > end) return false;
    return true;
  }
  if (!hf.footerEnabled) return false;
  const start = Math.max(1, hf.footerStartPage ?? 1);
  const end = hf.footerEndPage ?? null;
  if (physicalPage < start) return false;
  if (end !== null && physicalPage > end) return false;
  return true;
}

export const PX_PER_MM = 96 / 25.4;

export const PAGE_SIZES_MM: Record<PageSizeKey, { width: number; height: number; label: string }> = {
  A4: { width: 210, height: 297, label: 'A4 (210 × 297 mm)' },
  A3: { width: 297, height: 420, label: 'A3 (297 × 420 mm)' },
  A5: { width: 148, height: 210, label: 'A5 (148 × 210 mm)' },
  B5: { width: 176, height: 250, label: 'B5 (176 × 250 mm)' },
  Letter: { width: 215.9, height: 279.4, label: 'Letter (8.5 × 11 in)' },
  Legal: { width: 215.9, height: 355.6, label: 'Legal (8.5 × 14 in)' },
  Executive: { width: 184.1, height: 266.7, label: 'Executive (7.25 × 10.5 in)' },
  Custom: { width: 210, height: 297, label: 'Custom Size (mm)' },
};

export const MARGIN_PRESETS_MM: Record<Exclude<MarginPreset, 'custom'>, PageMarginsMm> = {
  normal: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 },
  narrow: { top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 },
  moderate: { top: 25.4, right: 19.1, bottom: 25.4, left: 19.1 },
  wide: { top: 25.4, right: 38.1, bottom: 25.4, left: 38.1 },
};

export interface PageGeometryPx {
  widthPx: number;
  heightPx: number;
  marginTopPx: number;
  marginRightPx: number;
  marginBottomPx: number;
  marginLeftPx: number;
  headerHeightPx: number;
  footerHeightPx: number;
  contentWidthPx: number;
  contentHeightPx: number;
}

export function getPageDimensionsMm(
  size: PageSizeKey,
  orientation: PageOrientation,
  customSizeMm?: { width: number; height: number }
) {
  const base =
    size === 'Custom' && customSizeMm
      ? { width: Math.max(80, customSizeMm.width), height: Math.max(80, customSizeMm.height) }
      : PAGE_SIZES_MM[size] ?? PAGE_SIZES_MM.A4;
  return orientation === 'portrait'
    ? { widthMm: base.width, heightMm: base.height }
    : { widthMm: base.height, heightMm: base.width };
}

export function getPageGeometryPxForPage(setup: PageSetup, physicalPage: number): PageGeometryPx {
  const effectiveOrientation = setup.pageOrientationOverrides?.[physicalPage] ?? setup.orientation;
  if (effectiveOrientation === setup.orientation) {
    return getPageGeometryPx(setup);
  }
  return getPageGeometryPx({ ...setup, orientation: effectiveOrientation });
}

export function getPageGeometryPx(setup: PageSetup): PageGeometryPx {
  const { widthMm, heightMm } = getPageDimensionsMm(setup.size, setup.orientation, setup.customSizeMm);
  const widthPx = Math.round(widthMm * PX_PER_MM);
  const heightPx = Math.round(heightMm * PX_PER_MM);
  const marginTopPx = Math.round(setup.margins.top * PX_PER_MM);
  const marginRightPx = Math.round(setup.margins.right * PX_PER_MM);
  const marginBottomPx = Math.round(setup.margins.bottom * PX_PER_MM);
  const marginLeftPx = Math.round(setup.margins.left * PX_PER_MM);

  const hasHeader =
    setup.headerFooter.headerEnabled ||
    (setup.pageNumbers.enabled && setup.pageNumbers.position.startsWith('header-'));
  const hasFooter =
    setup.headerFooter.footerEnabled ||
    (setup.pageNumbers.enabled && setup.pageNumbers.position.startsWith('footer-'));

  const headerHeightPx = hasHeader ? 46 : 14;
  const footerHeightPx = hasFooter ? 46 : 14;

  return {
    widthPx,
    heightPx,
    marginTopPx,
    marginRightPx,
    marginBottomPx,
    marginLeftPx,
    headerHeightPx,
    footerHeightPx,
    contentWidthPx: Math.max(120, widthPx - marginLeftPx - marginRightPx),
    contentHeightPx: Math.max(120, heightPx - marginTopPx - marginBottomPx - headerHeightPx - footerHeightPx - 24),
  };
}

export function toRoman(num: number): string {
  if (num <= 0) return String(num);
  const map: [number, string][] = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let n = Math.floor(num);
  let out = '';
  for (const [val, sym] of map) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

export function toAlpha(num: number): string {
  if (num <= 0) return String(num);
  let n = Math.floor(num) - 1;
  let out = '';
  while (n >= 0) {
    out = String.fromCharCode((n % 26) + 65) + out;
    n = Math.floor(n / 26) - 1;
  }
  return out;
}

export function formatNumberValue(n: number, format: PageNumberFormat, totalInRange: number): string {
  switch (format) {
    case 'roman-lower':
      return toRoman(n).toLowerCase();
    case 'roman-upper':
      return toRoman(n);
    case 'alpha-upper':
      return toAlpha(n);
    case 'page-x':
      return `Page ${n}`;
    case 'page-of':
      return `Page ${n} of ${totalInRange}`;
    case 'numeric':
    default:
      return String(n);
  }
}

export function computePageNumberLabel(
  physicalPage: number,
  totalPages: number,
  config: PageNumberConfig,
  tocPhysicalPages?: Set<number>
): string | null {
  if (!config.enabled) return null;
  if (config.excludeIndexPages !== false && tocPhysicalPages?.has(physicalPage)) {
    return null;
  }
  const start = Math.max(1, config.startFromPage);
  const end = config.endAtPage !== null ? Math.min(totalPages, config.endAtPage) : totalPages;
  if (physicalPage < start || physicalPage > end) return null;

  let skippedBefore = 0;
  let skippedInRange = 0;
  if (config.excludeIndexPages !== false && tocPhysicalPages && tocPhysicalPages.size > 0) {
    for (const tp of tocPhysicalPages) {
      if (tp >= start && tp < physicalPage) skippedBefore++;
      if (tp >= start && tp <= end) skippedInRange++;
    }
  }

  const displayedNum = config.startNumber + (physicalPage - start - skippedBefore);
  const totalInRange = Math.max(1, config.startNumber + (end - start - skippedInRange));
  const core = formatNumberValue(Math.max(1, displayedNum), config.format, totalInRange);
  return `${config.prefix}${core}${config.suffix}`;
}

export function getTocPhysicalPages(pages: PaginatedPage[], blocks: DocBlock[]): Set<number> {
  const tocIds = new Set(blocks.filter((b) => b.type === 'toc').map((b) => b.id));
  const set = new Set<number>();
  if (tocIds.size === 0) return set;
  for (const p of pages) {
    if (p.slices.some((s) => tocIds.has(s.blockId))) {
      set.add(p.physicalPage);
    }
  }
  return set;
}

export interface PageBlockSlice {
  blockId: string;
  /** For split tables: inclusive start row index and exclusive end row index (excluding repeated header) */
  tableRowStart?: number;
  tableRowEnd?: number;
  repeatTableHeader?: boolean;
  /** For multi-page Index (TOC) auto page break when filled */
  tocEntryStart?: number;
  tocEntryEnd?: number;
  tocShowTitle?: boolean;
}

export interface PaginatedPage {
  pageIndex: number; // 0-based
  physicalPage: number; // 1-based
  slices: PageBlockSlice[];
}

export interface TableMeasurement {
  captionHeight: number;
  headerHeight: number;
  rowHeights: number[];
}

export interface TocMeasurement {
  titleHeight: number;
  rowHeights: number[];
}

export interface BlockMeasurements {
  heights: Record<string, number>;
  tables: Record<string, TableMeasurement>;
  tocs?: Record<string, TocMeasurement>;
}

const BLOCK_GAP_PX = 10;

export function paginateBlocks(
  blocks: DocBlock[],
  measurements: BlockMeasurements,
  contentHeightPxOrGetter: number | ((physicalPage: number) => number)
): PaginatedPage[] {
  const pages: PaginatedPage[] = [{ pageIndex: 0, physicalPage: 1, slices: [] }];
  let currentUsed = 0;

  const getCurMaxH = () =>
    typeof contentHeightPxOrGetter === 'function'
      ? contentHeightPxOrGetter(pages[pages.length - 1].physicalPage)
      : contentHeightPxOrGetter;

  const startNewPage = () => {
    const idx = pages.length;
    pages.push({ pageIndex: idx, physicalPage: idx + 1, slices: [] });
    currentUsed = 0;
  };

  const currentPage = () => pages[pages.length - 1];

  const getFallbackHeight = (b: DocBlock): number => {
    const maxH = getCurMaxH();
    switch (b.type) {
      case 'cover':
        return Math.min(maxH, 680);
      case 'toc':
        return 220;
      case 'heading':
        return b.level === 1 ? 42 : b.level === 2 ? 34 : 28;
      case 'paragraph':
        return 36;
      case 'checklist':
        return 40 + b.items.length * 30;
      case 'table':
        return 50 + b.rows.length * 34;
      case 'callout':
        return 84;
      case 'textbox':
        return b.heightPx ?? 100;
      case 'image':
        return b.heightPx ?? 220;
      case 'signature':
        return 120;
      case 'stamp':
        return b.shape === 'seal' ? 124 : 74;
      case 'revision':
        return 50 + b.entries.length * 32;
      case 'chart':
        return (b.heightPx || 240) + 60;
      case 'qr':
        return (b.mode === 'barcode' ? Math.max(70, b.sizePx * 0.52) : b.sizePx) + 52;
      case 'list-items':
        return 120;
      case 'divider':
        return 20;
      case 'pagebreak':
        return 0;
    }
  };

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];

    if (block.type === 'pagebreak') {
      startNewPage();
      continue;
    }

    if (block.type === 'table') {
      const tm = measurements.tables[block.id];
      const totalMeasured = measurements.heights[block.id] ?? getFallbackHeight(block);
      const keepSingle = block.keepOnSinglePage !== false;
      const curPageH = getCurMaxH();

      if (!tm || totalMeasured <= curPageH - currentUsed || (keepSingle && totalMeasured <= curPageH)) {
        if (currentPage().slices.length > 0 && currentUsed + totalMeasured > curPageH) {
          startNewPage();
        }
        currentPage().slices.push({ blockId: block.id });
        currentUsed += totalMeasured + BLOCK_GAP_PX;
        continue;
      }

      // Table needs to either move to next page or split across pages row-by-row (preserving merged multi-row headings!)
      const captionH = tm.captionHeight;
      const hdrCount = getEffectiveHeaderRowCount(block);
      const shouldRepeatHeader = block.repeatHeaderOnSplit !== false && hdrCount > 0;
      const fullHeaderH = Array.from({ length: hdrCount }, (_, hi) => tm.rowHeights[hi] ?? 32).reduce((a, b) => a + b, 0);
      const startRow = hdrCount;

      // If not even header + 1 body row fits on current page, push start of table to new page
      const firstRowH = tm.rowHeights[startRow] ?? 32;
      if (currentPage().slices.length > 0 && currentUsed + captionH + fullHeaderH + firstRowH > getCurMaxH()) {
        startNewPage();
      }

      let r = startRow;
      let isFirstSlice = true;

      if (block.rows.length <= startRow) {
        // Table only has header row(s)
        currentPage().slices.push({ blockId: block.id });
        currentUsed += totalMeasured + BLOCK_GAP_PX;
        continue;
      }

      while (r < block.rows.length) {
        const sliceMaxH = getCurMaxH();
        const sliceHeaderH = isFirstSlice ? fullHeaderH : shouldRepeatHeader ? fullHeaderH : 0;
        const overhead = (isFirstSlice ? captionH : 0) + sliceHeaderH + 8;
        let usedInSlice = overhead;
        const sliceStart = r;

        while (r < block.rows.length) {
          let groupEnd = r + 1;
          for (let idx = r; idx < groupEnd && idx < block.rows.length; idx++) {
            const maxSpan = block.rows[idx].reduce((mx, cell) => Math.max(mx, cell.rowSpan ?? 1), 1);
            groupEnd = Math.min(block.rows.length, Math.max(groupEnd, idx + maxSpan));
          }
          let rh = 0;
          for (let idx = r; idx < groupEnd; idx++) {
            rh += tm.rowHeights[idx] ?? 32;
          }
          if (r > sliceStart && currentUsed + usedInSlice + rh > sliceMaxH) {
            break;
          }
          usedInSlice += rh;
          r = groupEnd;
          if (currentUsed + usedInSlice > sliceMaxH) {
            break;
          }
        }

        currentPage().slices.push({
          blockId: block.id,
          tableRowStart: isFirstSlice ? 0 : sliceStart,
          tableRowEnd: r,
          repeatTableHeader: !isFirstSlice && shouldRepeatHeader,
        });
        currentUsed += usedInSlice + BLOCK_GAP_PX;
        isFirstSlice = false;

        if (r < block.rows.length) {
          startNewPage();
        }
      }
      continue;
    }

    if (block.type === 'toc') {
      const tocM = measurements.tocs?.[block.id];
      const totalMeasured = measurements.heights[block.id] ?? getFallbackHeight(block);
      const curPageH = getCurMaxH();

      if (!tocM || tocM.rowHeights.length === 0 || totalMeasured <= curPageH - currentUsed) {
        if (currentPage().slices.length > 0 && currentUsed + totalMeasured > curPageH) {
          startNewPage();
        }
        currentPage().slices.push({ blockId: block.id });
        currentUsed += totalMeasured + BLOCK_GAP_PX;
        continue;
      }

      const firstRowH = tocM.rowHeights[0] ?? 24;
      if (currentPage().slices.length > 0 && currentUsed + tocM.titleHeight + firstRowH > getCurMaxH()) {
        startNewPage();
      }

      let eIdx = 0;
      let isFirstSlice = true;
      while (eIdx < tocM.rowHeights.length) {
        const sliceMaxH = getCurMaxH();
        const overhead = (isFirstSlice ? tocM.titleHeight + 8 : 8);
        let usedInSlice = overhead;
        const sliceStart = eIdx;

        while (eIdx < tocM.rowHeights.length) {
          const rh = tocM.rowHeights[eIdx] ?? 24;
          if (eIdx > sliceStart && currentUsed + usedInSlice + rh > sliceMaxH) {
            break;
          }
          usedInSlice += rh;
          eIdx++;
          if (currentUsed + usedInSlice > sliceMaxH) {
            break;
          }
        }

        currentPage().slices.push({
          blockId: block.id,
          tocEntryStart: sliceStart,
          tocEntryEnd: eIdx,
          tocShowTitle: isFirstSlice,
        });
        currentUsed += usedInSlice + BLOCK_GAP_PX;
        isFirstSlice = false;
        if (eIdx < tocM.rowHeights.length) {
          startNewPage();
        }
      }
      continue;
    }

    const h = measurements.heights[block.id] ?? getFallbackHeight(block);

    // Keep heading with the next non-pagebreak block if near bottom of page
    if (block.type === 'heading' && currentPage().slices.length > 0) {
      const nextBlock = blocks[i + 1];
      if (nextBlock && nextBlock.type !== 'pagebreak') {
        const nextH =
          nextBlock.type === 'table'
            ? (measurements.tables[nextBlock.id]?.headerHeight ?? 36) +
              (measurements.tables[nextBlock.id]?.rowHeights[nextBlock.hasHeaderRow ? 1 : 0] ?? 34) +
              20
            : measurements.heights[nextBlock.id] ?? getFallbackHeight(nextBlock);
        if (currentUsed + h + BLOCK_GAP_PX + Math.min(nextH, 120) > getCurMaxH()) {
          startNewPage();
        }
      }
    }

    if (currentPage().slices.length > 0 && currentUsed + h > getCurMaxH()) {
      startNewPage();
    }

    currentPage().slices.push({ blockId: block.id });
    currentUsed += h + BLOCK_GAP_PX;

    // Cover block naturally takes page 1 unless explicitly stacked with tiny content
    if (block.type === 'cover' && i < blocks.length - 1 && blocks[i + 1].type !== 'pagebreak') {
      // Only keep on same page if very compact; standard cover (>450px) gets its own page or waits for pagebreak
      if (h > getCurMaxH() * 0.65) {
        startNewPage();
      }
    }
  }

  return pages;
}

export function stripHtmlToText(html: string): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeHeadingNumbers(
  blocks: DocBlock[],
  autoNumber: boolean
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!autoNumber) return result;

  let c1 = 0;
  let c2 = 0;
  let c3 = 0;

  for (const b of blocks) {
    if (b.type !== 'heading') continue;
    if (b.numberless) continue;
    if (b.level === 1) {
      c1++;
      c2 = 0;
      c3 = 0;
      result[b.id] = `${c1}.`;
    } else if (b.level === 2) {
      if (c1 === 0) c1 = 1;
      c2++;
      c3 = 0;
      result[b.id] = `${c1}.${c2}`;
    } else {
      if (c1 === 0) c1 = 1;
      if (c2 === 0) c2 = 1;
      c3++;
      result[b.id] = `${c1}.${c2}.${c3}`;
    }
  }
  return result;
}

export function computeTocEntries(
  blocks: DocBlock[],
  pages: PaginatedPage[],
  defaults: ReportDefaults,
  pageNumberConfig: PageNumberConfig,
  maxLevel: 1 | 2 | 3 = 3,
  tocPhysicalPages?: Set<number>
): TocEntry[] {
  const blockPageMap = new Map<string, number>();
  for (const page of pages) {
    for (const slice of page.slices) {
      if (!blockPageMap.has(slice.blockId)) {
        blockPageMap.set(slice.blockId, page.physicalPage);
      }
    }
  }

  const headingNums = computeHeadingNumbers(blocks, defaults.autoNumberHeadings);
  const totalPages = pages.length;
  const entries: TocEntry[] = [];

  for (const b of blocks) {
    if (b.type !== 'heading') continue;
    const hb = b as HeadingBlock;
    if (hb.level > maxLevel) continue;
    if (hb.includeInIndex === false) continue;
    const physicalPage = blockPageMap.get(hb.id) ?? 1;

    // Compute clean page number for the TOC entry
    const formatted = computePageNumberLabel(
      physicalPage,
      totalPages,
      {
        ...pageNumberConfig,
        format:
          pageNumberConfig.format === 'page-of' || pageNumberConfig.format === 'page-x'
            ? 'numeric'
            : pageNumberConfig.format,
        prefix: '',
        suffix: '',
      },
      tocPhysicalPages
    );

    entries.push({
      blockId: hb.id,
      level: hb.level,
      numberLabel: headingNums[hb.id] ?? '',
      text: stripHtmlToText(hb.html) || 'Untitled Section',
      physicalPage,
      displayPage: formatted ?? String(physicalPage),
    });
  }

  return entries;
}

export function getTocEntriesForBlock(
  tocBlock: TocBlock,
  blocks: DocBlock[],
  pages: PaginatedPage[],
  defaults: ReportDefaults,
  pageNumberConfig: PageNumberConfig,
  tocPhysicalPages?: Set<number>
): TocEntry[] {
  if (tocBlock.locked && tocBlock.frozenEntries) {
    return tocBlock.frozenEntries;
  }

  const blockPageMap = new Map<string, number>();
  for (const page of pages) {
    for (const slice of page.slices) {
      if (!blockPageMap.has(slice.blockId)) {
        blockPageMap.set(slice.blockId, page.physicalPage);
      }
    }
  }
  const headingNums = computeHeadingNumbers(blocks, defaults.autoNumberHeadings);
  const totalPages = pages.length;

  const formatEntryPage = (physicalPage: number): string => {
    const formatted = computePageNumberLabel(
      physicalPage,
      totalPages,
      {
        ...pageNumberConfig,
        format:
          pageNumberConfig.format === 'page-of' || pageNumberConfig.format === 'page-x'
            ? 'numeric'
            : pageNumberConfig.format,
        prefix: '',
        suffix: '',
      },
      tocPhysicalPages
    );
    return formatted ?? String(physicalPage);
  };

  if (tocBlock.autoUpdate === false) {
    const allowedIds = new Set(tocBlock.manualBlockIds ?? []);
    const entries: TocEntry[] = [];
    for (const b of blocks) {
      if (!allowedIds.has(b.id)) continue;
      const physicalPage = blockPageMap.get(b.id) ?? 1;
      if (b.type === 'heading') {
        if (b.includeInIndex === false) continue;
        entries.push({
          blockId: b.id,
          level: b.level,
          numberLabel: headingNums[b.id] ?? '',
          text: stripHtmlToText(b.html) || 'Untitled Heading',
          physicalPage,
          displayPage: formatEntryPage(physicalPage),
        });
      } else if (b.type === 'paragraph') {
        const pb = b as ParagraphBlock;
        entries.push({
          blockId: b.id,
          level: 2,
          numberLabel: '',
          text: stripHtmlToText(pb.html).slice(0, 72) || 'Section Entry',
          physicalPage,
          displayPage: formatEntryPage(physicalPage),
        });
      } else if (b.type === 'table') {
        entries.push({
          blockId: b.id,
          level: 2,
          numberLabel: '',
          text: b.caption || 'Table Entry',
          physicalPage,
          displayPage: formatEntryPage(physicalPage),
        });
      }
    }
    return entries;
  }

  return computeTocEntries(blocks, pages, defaults, pageNumberConfig, tocBlock.maxLevel, tocPhysicalPages);
}

export function computeTableAndFigureEntries(
  kind: 'tables' | 'figures',
  blocks: DocBlock[],
  pages: PaginatedPage[],
  pageNumberConfig: PageNumberConfig,
  tocPhysicalPages?: Set<number>
): TocEntry[] {
  const blockPageMap = new Map<string, number>();
  for (const page of pages) {
    for (const slice of page.slices) {
      if (!blockPageMap.has(slice.blockId)) {
        blockPageMap.set(slice.blockId, page.physicalPage);
      }
    }
  }
  const totalPages = pages.length;
  const entries: TocEntry[] = [];
  let seq = 0;
  for (const b of blocks) {
    if (kind === 'tables' && b.type === 'table') {
      seq++;
      const physicalPage = blockPageMap.get(b.id) ?? 1;
      const formatted = computePageNumberLabel(
        physicalPage,
        totalPages,
        {
          ...pageNumberConfig,
          format:
            pageNumberConfig.format === 'page-of' || pageNumberConfig.format === 'page-x'
              ? 'numeric'
              : pageNumberConfig.format,
          prefix: '',
          suffix: '',
        },
        tocPhysicalPages
      );
      entries.push({
        blockId: b.id,
        level: 1,
        numberLabel: `Table ${seq}:`,
        text: b.caption?.trim() || `Table ${seq}`,
        physicalPage,
        displayPage: formatted ?? String(physicalPage),
      });
    } else if (kind === 'figures' && (b.type === 'image' || b.type === 'chart')) {
      seq++;
      const physicalPage = blockPageMap.get(b.id) ?? 1;
      const formatted = computePageNumberLabel(
        physicalPage,
        totalPages,
        {
          ...pageNumberConfig,
          format:
            pageNumberConfig.format === 'page-of' || pageNumberConfig.format === 'page-x'
              ? 'numeric'
              : pageNumberConfig.format,
          prefix: '',
          suffix: '',
        },
        tocPhysicalPages
      );
      const label = b.type === 'image' ? b.caption?.trim() || b.alt || `Figure ${seq}` : b.title?.trim() || `Chart ${seq}`;
      entries.push({
        blockId: b.id,
        level: 1,
        numberLabel: `Figure ${seq}:`,
        text: label,
        physicalPage,
        displayPage: formatted ?? String(physicalPage),
      });
    }
  }
  return entries;
}

export function reorderPagesInBlocks(
  blocks: DocBlock[],
  pages: PaginatedPage[],
  sourcePhysicalPage: number,
  targetPhysicalPage: number,
  makePageBreakId: () => string
): DocBlock[] {
  if (sourcePhysicalPage === targetPhysicalPage) return blocks;
  const srcPage = pages.find((p) => p.physicalPage === sourcePhysicalPage);
  const tgtPage = pages.find((p) => p.physicalPage === targetPhysicalPage);
  if (!srcPage || !tgtPage || srcPage.slices.length === 0) return blocks;

  const srcIds = new Set(srcPage.slices.map((s) => s.blockId));
  const tgtFirstId = tgtPage.slices[0]?.blockId;
  const tgtLastId = tgtPage.slices[tgtPage.slices.length - 1]?.blockId;
  if (!tgtFirstId || !tgtLastId) return blocks;

  const srcBlocks = blocks.filter((b) => srcIds.has(b.id) && b.type !== 'pagebreak');
  if (srcBlocks.length === 0) return blocks;

  // Remove moved source blocks + clean duplicate consecutive pagebreaks
  const remaining: DocBlock[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (srcIds.has(b.id)) continue;
    remaining.push(b);
  }

  const insertAfter = sourcePhysicalPage < targetPhysicalPage;
  const anchorId = insertAfter ? tgtLastId : tgtFirstId;
  let anchorIdx = remaining.findIndex((b) => b.id === anchorId);
  if (anchorIdx < 0) anchorIdx = insertAfter ? remaining.length - 1 : 0;

  const result = [...remaining];
  if (insertAfter) {
    const insertAt = anchorIdx + 1;
    const prefixPb: DocBlock[] =
      result[insertAt - 1]?.type !== 'pagebreak' ? [{ id: makePageBreakId(), type: 'pagebreak' }] : [];
    const suffixPb: DocBlock[] =
      insertAt < result.length && result[insertAt]?.type !== 'pagebreak'
        ? [{ id: makePageBreakId(), type: 'pagebreak' }]
        : [];
    result.splice(insertAt, 0, ...prefixPb, ...srcBlocks, ...suffixPb);
  } else {
    const prefixPb: DocBlock[] =
      anchorIdx > 0 && result[anchorIdx - 1]?.type !== 'pagebreak'
        ? [{ id: makePageBreakId(), type: 'pagebreak' }]
        : [];
    const suffixPb: DocBlock[] =
      result[anchorIdx]?.type !== 'pagebreak' ? [{ id: makePageBreakId(), type: 'pagebreak' }] : [];
    result.splice(anchorIdx, 0, ...prefixPb, ...srcBlocks, ...suffixPb);
  }

  // Collapse adjacent pagebreaks cleanly
  return result.filter((b, idx, arr) => !(b.type === 'pagebreak' && idx > 0 && arr[idx - 1].type === 'pagebreak'));
}

export function detectFreeMoveCollisions(
  blocks: DocBlock[],
  hf: HeaderFooterConfig,
  geometry: PageGeometryPx
): string[] {
  const warnings: string[] = [];
  if (hf.headerFreeMove && hf.headerBoxPos) {
    if (hf.headerBoxPos.y > 22 || hf.headerBoxPos.y < -geometry.marginTopPx) {
      warnings.push('Free-moved Header may overlap page body or top edge.');
    }
  }
  if (hf.footerFreeMove && hf.footerBoxPos) {
    if (hf.footerBoxPos.y < -22 || hf.footerBoxPos.y > geometry.marginBottomPx) {
      warnings.push('Free-moved Footer may overlap page body or bottom edge.');
    }
  }
  for (const b of blocks) {
    if (
      (b.type === 'textbox' || b.type === 'image' || b.type === 'stamp' || b.type === 'table') &&
      b.freePosition &&
      ((b.offsetX && Math.abs(b.offsetX) > geometry.marginLeftPx + 40) ||
        (b.offsetY && Math.abs(b.offsetY) > geometry.contentHeightPx * 0.45))
    ) {
      warnings.push(`Free-moved ${b.type} offset may extend outside safe print margin.`);
    }
  }
  return warnings;
}
