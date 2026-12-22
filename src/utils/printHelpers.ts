import type { ReportDocument, TableBlock } from '../types/document';
import { evaluateTable } from './formulaEngine';
import { stripHtmlToText, type PaginatedPage } from './paginationEngine';

export interface PreFlightIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  title: string;
  detail: string;
  physicalPage?: number;
}

/**
 * Parses human page range strings like "1, 3-5, 8" into a sorted 1-based Set of valid page numbers.
 * Returns null if input is blank/all (meaning print every page).
 */
export function parsePageRange(raw: string, totalPages: number): Set<number> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const max = Math.max(1, totalPages);
  const result = new Set<number>();

  for (const part of trimmed.split(/[,\s;]+/)) {
    if (!part) continue;
    const rangeMatch = part.match(/^(\d+)-(\d+)$/);
    if (rangeMatch) {
      let a = Number(rangeMatch[1]);
      let b = Number(rangeMatch[2]);
      if (a > b) [a, b] = [b, a];
      for (let p = Math.max(1, a); p <= Math.min(max, b); p++) {
        result.add(p);
      }
      continue;
    }
    const single = Number(part);
    if (Number.isInteger(single) && single >= 1 && single <= max) {
      result.add(single);
    }
  }
  return result.size > 0 ? result : null;
}

/**
 * Runs a pre-print / pre-export quality audit across the entire document and paginated pages.
 */
export function runPreFlightChecks(
  doc: ReportDocument,
  pages: PaginatedPage[],
  freeMoveWarnings: string[] = []
): PreFlightIssue[] {
  const issues: PreFlightIssue[] = [];
  const allTables = doc.blocks.filter((b): b is TableBlock => b.type === 'table');

  // 1. Formula errors inside any table
  allTables.forEach((tbl, tIdx) => {
    const ev = evaluateTable(tbl.rows, allTables);
    const errRefs: string[] = [];
    ev.forEach((row, rIdx) => {
      row.forEach((cell, cIdx) => {
        if (cell.error) {
          errRefs.push(`R${rIdx + 1}C${cIdx + 1} (${cell.display})`);
        }
      });
    });
    if (errRefs.length > 0) {
      issues.push({
        id: `formula-err-${tbl.id}`,
        severity: 'error',
        title: `Formula error in Table ${tIdx + 1}${tbl.caption ? ` (${tbl.caption})` : ''}`,
        detail: `Check cells: ${errRefs.slice(0, 4).join(', ')}${errRefs.length > 4 ? ` (+${errRefs.length - 4} more)` : ''}.`,
      });
    }
  });

  // 2. Empty pages detection
  const blockMap = new Map(doc.blocks.map((b) => [b.id, b]));
  for (const page of pages) {
    const hasMeaningfulContent = page.slices.some((s) => {
      const b = blockMap.get(s.blockId);
      if (!b || b.type === 'pagebreak' || b.type === 'divider') return false;
      if (b.type === 'paragraph' || b.type === 'heading') {
        return stripHtmlToText(b.html).length > 0;
      }
      if (b.type === 'textbox') {
        return stripHtmlToText(b.html).length > 0;
      }
      return true;
    });
    if (!hasMeaningfulContent) {
      issues.push({
        id: `empty-pg-${page.physicalPage}`,
        severity: 'warning',
        title: `Physical Page ${page.physicalPage} appears blank`,
        detail: 'It contains no text, tables, images, or checklists. Remove extra page breaks if unintended.',
        physicalPage: page.physicalPage,
      });
    }
  }

  // 3. Free-move / margin overlap warnings
  freeMoveWarnings.forEach((w, idx) => {
    issues.push({
      id: `freemove-${idx}`,
      severity: 'warning',
      title: 'Layout overlap / margin warning',
      detail: w,
    });
  });

  // 4. Headings exist without an Index (TOC) block
  const headingCount = doc.blocks.filter((b) => b.type === 'heading' && b.includeInIndex !== false).length;
  const hasToc = doc.blocks.some((b) => b.type === 'toc');
  if (headingCount >= 2 && !hasToc) {
    issues.push({
      id: 'missing-toc',
      severity: 'info',
      title: 'No Index (Table of Contents) inserted yet',
      detail: `${headingCount} heading(s) are ready for indexing. Use "Complete & Index" to insert the Index page before finalizing.`,
    });
  }

  // 5. Mixed orientations info
  const overrideValues = Object.values(doc.pageSetup.pageOrientationOverrides ?? {});
  const hasMixedOrientation = overrideValues.some((o) => o !== doc.pageSetup.orientation);
  if (hasMixedOrientation) {
    issues.push({
      id: 'mixed-orient',
      severity: 'info',
      title: 'Mixed Portrait & Landscape pages detected',
      detail: 'Use "Save PDF" (Desktop) or ensure Chrome Print uses exact page sizes; Word (.doc) exports each orientation as a dedicated section.',
    });
  }

  return issues;
}

export interface SanitizeOptions {
  forWord?: boolean;
  hideWatermark?: boolean;
  hideHeaderFooter?: boolean;
  hidePageNumbers?: boolean;
  grayscale?: boolean;
  preserveSelectedTextBoxStyle?: boolean;
}

/**
 * Cleans a cloned `.page-zoom-wrapper` DOM subtree for Print Preview, Standalone HTML, or Word (.doc) export.
 * Removes editor UI chrome, placeholders, contenteditable flags, active outlines, and converts form inputs/buttons to static markup.
 */
export function sanitizeElementForOutput(sourceEl: HTMLElement, opts: SanitizeOptions = {}): HTMLElement {
  const clone = sourceEl.cloneNode(true) as HTMLElement;

  // Strip editor-only interactive elements
  clone
    .querySelectorAll(
      '.no-print, .no-export, .resize-handle, .col-resize-handle, .row-resize-handle, .inline-insert-slot, .block-floating-tools, .report-page-badge, .page-empty-hint, .hf-drag-handle, .pn-drag-handle, .formula-autocomplete-menu'
    )
    .forEach((el) => el.remove());

  if (opts.hideWatermark) {
    clone.querySelectorAll('.page-watermark-layer').forEach((el) => el.remove());
  }
  if (opts.hideHeaderFooter) {
    clone.querySelectorAll('.page-header-band, .page-footer-band').forEach((el) => el.remove());
  }
  if (opts.hidePageNumbers) {
    clone.querySelectorAll('.independent-pagenum-band').forEach((el) => el.remove());
  }

  // Remove editor selection / hover classes
  const stripClasses = [
    'active-block',
    'selected-frame',
    'selected-cell',
    'range-selected-cell',
    'formula-drag-cell',
    'formula-ref-cell',
    'swap-source-cell',
    'margin-guides',
    'drag-over-top',
    'drag-over-bottom',
    'hf-free-movable',
    'pn-free-movable',
  ];
  clone.querySelectorAll('*').forEach((el) => {
    stripClasses.forEach((cls) => el.classList.remove(cls));
    el.removeAttribute('contenteditable');
    el.removeAttribute('data-placeholder');
    el.removeAttribute('tabindex');
    el.removeAttribute('draggable');
  });

  // Remove empty editor placeholder paragraphs so they never create phantom blank space/hints
  clone.querySelectorAll('.editable-rich').forEach((el) => {
    const html = (el.innerHTML || '').replace(/<br\s*\/?>/gi, '').trim();
    if (!html && opts.forWord) {
      el.innerHTML = '&nbsp;';
    }
  });

  // Convert <input> and <textarea> to static <span> (empty header/footer/caption inputs become blank/removed!)
  const inputs = Array.from(clone.querySelectorAll('input, textarea'));
  inputs.forEach((el) => {
    const inp = el as HTMLInputElement | HTMLTextAreaElement;
    if (inp instanceof HTMLInputElement && (inp.type === 'checkbox' || inp.type === 'radio')) {
      const span = document.createElement('span');
      span.textContent = inp.checked ? '✓' : '☐';
      span.style.fontWeight = '700';
      span.style.marginRight = '4px';
      inp.replaceWith(span);
      return;
    }
    const val = (inp.value ?? inp.getAttribute('value') ?? '').trim();
    const isCaption = inp.closest('.report-table-caption') !== null;
    if (!val && (isCaption || inp.classList.contains('hf-editable-input'))) {
      inp.remove();
      return;
    }
    const span = document.createElement('span');
    span.textContent = val;
    span.className = inp.className
      .replace(/\b(cover-editable-input|hf-editable-input)\b/g, '')
      .trim();
    const css = inp.style.cssText;
    span.style.cssText = css;
    if (!val) {
      span.innerHTML = '&nbsp;';
    }
    inp.replaceWith(span);
  });

  // Convert <select> dropdowns to static <span>
  Array.from(clone.querySelectorAll('select')).forEach((sel) => {
    const chosen = sel.options[sel.selectedIndex]?.text ?? sel.value ?? '';
    const span = document.createElement('span');
    span.textContent = chosen;
    span.style.cssText = sel.style.cssText;
    sel.replaceWith(span);
  });

  // Convert tri-state checkbox buttons to clean static symbols (crisp in Word, HTML, & Print Preview)
  Array.from(clone.querySelectorAll('button.tri-checkbox-btn')).forEach((btn) => {
    const span = document.createElement('span');
    const isChecked = btn.classList.contains('state-checked');
    const isCrossed = btn.classList.contains('state-crossed');
    span.textContent = isChecked ? '✓' : isCrossed ? '✗' : '☐';
    span.style.cssText =
      'display:inline-block;width:16px;height:16px;line-height:14px;text-align:center;font-weight:700;font-size:11px;border-radius:3px;vertical-align:middle;margin-right:4px;' +
      (isChecked
        ? 'background:#dcfce7;border:1px solid #16a34a;color:#15803d;'
        : isCrossed
        ? 'background:#fee2e2;border:1px solid #dc2626;color:#b91c1c;'
        : 'background:#ffffff;border:1px solid #94a3b8;color:#64748b;');
    btn.replaceWith(span);
  });

  // Remove empty caption wrappers so tables don't have awkward blank caption margins
  clone.querySelectorAll('.report-table-caption').forEach((cap) => {
    if (!(cap.textContent || '').trim()) {
      cap.remove();
    }
  });

  if (opts.grayscale) {
    clone.querySelectorAll<HTMLElement>('.report-page').forEach((pg) => {
      pg.style.filter = 'grayscale(100%)';
    });
  }

  return clone;
}
