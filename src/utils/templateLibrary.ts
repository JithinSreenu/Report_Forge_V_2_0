import type {
  DocBlock,
  ReportDocument,
  SavedTemplateItem,
  TableBlock,
  TemplateItemKind,
} from '../types/document';
import { createStandardReportDocument } from '../data/defaultReport';
import { stripHtmlToText } from './paginationEngine';
import { createCell, nextId } from './tableOps';

const LIBRARY_STORAGE_KEY = 'reportforge_template_library_v1';
const CLASSES_STORAGE_KEY = 'reportforge_template_classes_v1';

export const DEFAULT_TEMPLATE_CLASSES = ['C32', 'C25', 'CUSCE', 'CUSCE-FT'];

export function loadTemplateClasses(): string[] {
  try {
    const raw = localStorage.getItem(CLASSES_STORAGE_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        const cleaned = Array.from(
          new Set(
            parsed
              .filter((x): x is string => typeof x === 'string')
              .map((s) => s.trim())
              .filter(Boolean)
          )
        );
        return cleaned;
      }
    }
  } catch {
    // ignore storage errors
  }
  const initial = [...DEFAULT_TEMPLATE_CLASSES];
  saveTemplateClasses(initial);
  return initial;
}

export function saveTemplateClasses(classes: string[]): string[] {
  const cleaned = Array.from(new Set(classes.map((c) => c.trim()).filter(Boolean)));
  try {
    localStorage.setItem(CLASSES_STORAGE_KEY, JSON.stringify(cleaned));
  } catch {
    // ignore quota errors
  }
  return cleaned;
}

export function addTemplateClass(name: string): string[] {
  const trimmed = name.trim();
  const current = loadTemplateClasses();
  if (!trimmed) return current;
  if (current.some((c) => c.toLowerCase() === trimmed.toLowerCase())) return current;
  return saveTemplateClasses([...current, trimmed]);
}

export function removeTemplateClass(name: string): string[] {
  const current = loadTemplateClasses();
  return saveTemplateClasses(current.filter((c) => c !== name));
}

export function resetTemplateClasses(): string[] {
  return saveTemplateClasses([...DEFAULT_TEMPLATE_CLASSES]);
}

/**
 * Resolves the automatic table name from the table's caption/main heading,
 * the nearest preceding document heading block above the table, or row 0 headers.
 */
export function resolveTableMainHeading(doc: ReportDocument, table: TableBlock | null): string {
  if (!table) return 'Table Template';
  const cap = (table.caption || '').trim();
  if (cap) return cap;

  const idx = doc.blocks.findIndex((b) => b.id === table.id);
  const searchUpFrom = idx >= 0 ? idx - 1 : doc.blocks.length - 1;
  for (let i = searchUpFrom; i >= 0; i--) {
    const blk = doc.blocks[i];
    if (blk.type === 'heading') {
      const headingText = stripHtmlToText(blk.html).trim();
      if (headingText) return headingText;
    }
  }

  if (table.hasHeaderRow && table.rows[0]) {
    const headerNames = table.rows[0]
      .map((c) => c.raw.trim())
      .filter(Boolean)
      .slice(0, 3);
    if (headerNames.length > 0) return headerNames.join(' · ');
  }

  return 'Custom Table Template';
}

export function extractBlockSearchText(block: DocBlock): string {
  switch (block.type) {
    case 'cover':
      return `${block.title} ${block.subtitle} ${block.organization} ${block.badge}`;
    case 'heading':
    case 'paragraph':
    case 'textbox':
      return stripHtmlToText(block.html);
    case 'callout':
      return `${block.title} ${stripHtmlToText(block.html)}`;
    case 'checklist':
      return `${block.title} ${block.items.map((i) => i.text).join(' ')}`;
    case 'signature':
      return `${block.title} ${block.items.map((i) => `${i.label} ${i.name} ${i.role}`).join(' ')}`;
    case 'table':
      return `${block.caption} ${block.rows
        .flatMap((r) => r.map((c) => c.raw))
        .filter(Boolean)
        .join(' ')}`;
    case 'image':
      return `${block.caption} ${block.alt}`;
    case 'toc':
      return block.title;
    default:
      return '';
  }
}

export function extractDocumentSearchText(doc: ReportDocument): string {
  return `${doc.title} ${doc.blocks.map(extractBlockSearchText).join(' ')}`.trim();
}

function buildBuiltInSeedTemplates(): SavedTemplateItem[] {
  const costTable: TableBlock = {
    id: 'seed_tbl_cost',
    type: 'table',
    caption: 'Monthly Expense & Budget Variance Table',
    hasHeaderRow: true,
    striped: true,
    showGridLines: true,
    colWidths: [34, 18, 18, 18, 12],
    rows: [
      [
        createCell({ raw: 'Cost Center / Line Item', bold: true, lockedFixed: true }),
        createCell({ raw: 'Budget ($)', bold: true, align: 'right', lockedFixed: true }),
        createCell({ raw: 'Actual ($)', bold: true, align: 'right', lockedFixed: true }),
        createCell({ raw: 'Variance', bold: true, align: 'right', lockedFixed: true }),
        createCell({ raw: 'Status', bold: true, align: 'center', lockedFixed: true }),
      ],
      [
        createCell({ raw: 'Infrastructure & Operations', lockedFixed: true }),
        createCell({ raw: '5000', align: 'right', numberFormat: 'currency-usd', lockedFixed: true }),
        createCell({ raw: '4650', align: 'right', numberFormat: 'currency-usd' }),
        createCell({ raw: '=B2-C2', align: 'right', numberFormat: 'currency-usd', bold: true }),
        createCell({ raw: '=IF(C2<=B2,"OK","Over")', align: 'center' }),
      ],
      [
        createCell({ raw: 'Equipment & Maintenance', lockedFixed: true }),
        createCell({ raw: '3200', align: 'right', numberFormat: 'currency-usd', lockedFixed: true }),
        createCell({ raw: '3100', align: 'right', numberFormat: 'currency-usd' }),
        createCell({ raw: '=B3-C3', align: 'right', numberFormat: 'currency-usd', bold: true }),
        createCell({ raw: '=IF(C3<=B3,"OK","Over")', align: 'center' }),
      ],
      [
        createCell({ raw: 'TOTAL', bold: true, bgColor: '#f1f5f9', lockedFixed: true }),
        createCell({ raw: '=SUM(B2:B3)', bold: true, align: 'right', numberFormat: 'currency-usd', bgColor: '#f1f5f9' }),
        createCell({ raw: '=SUM(C2:C3)', bold: true, align: 'right', numberFormat: 'currency-usd', bgColor: '#f1f5f9' }),
        createCell({ raw: '=SUM(D2:D3)', bold: true, align: 'right', numberFormat: 'currency-usd', bgColor: '#e0f2fe' }),
        createCell({ raw: '=COUNTIF(E2:E3,"OK") & "/2 OK"', bold: true, align: 'center', bgColor: '#f1f5f9' }),
      ],
    ],
  };

  const qaMatrixTable: TableBlock = {
    id: 'seed_tbl_qa',
    type: 'table',
    caption: 'Standard Quality Verification Checklist Matrix',
    hasHeaderRow: true,
    striped: true,
    showGridLines: true,
    colWidths: [14, 44, 16, 26],
    rows: [
      [
        createCell({ raw: 'ID', bold: true, align: 'center', lockedFixed: true }),
        createCell({ raw: 'Inspection Check', bold: true, lockedFixed: true }),
        createCell({ raw: 'Result (✓/✗)', bold: true, align: 'center', lockedFixed: true }),
        createCell({ raw: 'Remarks', bold: true, lockedFixed: true }),
      ],
      [
        createCell({ raw: 'CHK-01', align: 'center', lockedFixed: true }),
        createCell({ raw: 'Visual & Dimension Verification', lockedFixed: true }),
        createCell({ kind: 'checkbox', checkState: 'unchecked', align: 'center' }),
        createCell({ raw: '' }),
      ],
      [
        createCell({ raw: 'CHK-02', align: 'center', lockedFixed: true }),
        createCell({ raw: 'Safety & Interlock Test', lockedFixed: true }),
        createCell({ kind: 'checkbox', checkState: 'unchecked', align: 'center' }),
        createCell({ raw: '' }),
      ],
      [
        createCell({ raw: 'PASS RATE', bold: true, align: 'center', bgColor: '#f1f5f9', lockedFixed: true }),
        createCell({ raw: '="Checked: " & CHECKED(C2:C3) & " | Crossed: " & CROSSED(C2:C3)', bold: true, bgColor: '#f1f5f9' }),
        createCell({ raw: '=PASSRATE(C2:C3)', bold: true, align: 'center', numberFormat: 'percent', bgColor: '#dcfce7' }),
        createCell({ raw: 'Auto-calculated', italic: true, bgColor: '#f1f5f9' }),
      ],
    ],
  };

  const standardDoc = createStandardReportDocument();

  return [
    {
      id: 'seed_item_cost_table',
      name: 'Budget vs Actual Variance Table',
      className: 'C32',
      kind: 'table',
      description: 'Reusable financial table with live variance formulas, totals, and fixed budget line labels.',
      tags: ['budget', 'variance', 'finance', 'sum', 'currency'],
      searchText: extractBlockSearchText(costTable),
      createdAt: new Date().toISOString(),
      author: 'Standard Library',
      payload: costTable,
    },
    {
      id: 'seed_item_qa_table',
      name: 'QA Pass/Fail Verification Table',
      className: 'C25',
      kind: 'table',
      description: 'Standard audit table with 3-state checkboxes (✓/✗/☐), PASSRATE() formula, and fixed checkpoint IDs.',
      tags: ['qa', 'inspection', 'checkbox', 'passrate', 'audit'],
      searchText: extractBlockSearchText(qaMatrixTable),
      createdAt: new Date().toISOString(),
      author: 'Standard Library',
      payload: qaMatrixTable,
    },
    {
      id: 'seed_item_formal_report',
      name: 'Annual Operations & QA Report (Next-Version Ready)',
      className: 'CUSCE',
      kind: 'report',
      description: 'Complete formal report template with Cover, Auto-Index, Financial Table, QA Matrix, and Sign-Off.',
      tags: ['annual', 'formal', 'full-report', 'cover', 'index'],
      searchText: extractDocumentSearchText(standardDoc),
      createdAt: new Date().toISOString(),
      author: 'Standard Library',
      fixedBlockIds: standardDoc.blocks
        .filter((b) => b.type === 'heading' || b.type === 'toc' || b.type === 'signature')
        .map((b) => b.id),
      payload: standardDoc,
    },
  ];
}

const LEGACY_SEED_CLASS_REMAP: Record<string, string> = {
  seed_item_cost_table: 'C32',
  seed_item_qa_table: 'C25',
  seed_item_formal_report: 'CUSCE',
};

export function loadTemplateLibrary(): SavedTemplateItem[] {
  try {
    const raw = localStorage.getItem(LIBRARY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SavedTemplateItem[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        let migrated = false;
        const next = parsed.map((item) => {
          const remap = LEGACY_SEED_CLASS_REMAP[item.id];
          if (
            remap &&
            ['Financial', 'QA & Inspection', 'General Reports'].includes(item.className)
          ) {
            migrated = true;
            return { ...item, className: remap };
          }
          return item;
        });
        if (migrated) saveTemplateLibrary(next);
        return next;
      }
    }
  } catch {
    // ignore storage errors
  }
  const seeds = buildBuiltInSeedTemplates();
  saveTemplateLibrary(seeds);
  return seeds;
}

export function saveTemplateLibrary(items: SavedTemplateItem[]) {
  try {
    localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

export function addTemplateToLibrary(params: {
  name: string;
  className: string;
  kind: TemplateItemKind;
  description?: string;
  tags?: string[];
  fixedBlockIds?: string[];
  payload: DocBlock | ReportDocument;
}): SavedTemplateItem[] {
  const existing = loadTemplateLibrary();
  const cloned = structuredClone(params.payload);
  const chosenClass = params.className.trim() || loadTemplateClasses()[0] || 'C32';
  addTemplateClass(chosenClass);
  const searchText =
    params.kind === 'report'
      ? extractDocumentSearchText(cloned as ReportDocument)
      : extractBlockSearchText(cloned as DocBlock);

  const item: SavedTemplateItem = {
    id: nextId('tmpl'),
    name: params.name.trim() || 'Untitled Template',
    className: chosenClass,
    kind: params.kind,
    description: params.description?.trim() || '',
    tags: params.tags ?? [],
    searchText,
    createdAt: new Date().toISOString(),
    fixedBlockIds: params.fixedBlockIds,
    payload: cloned,
  };

  const next = [item, ...existing];
  saveTemplateLibrary(next);
  return next;
}

export function deleteTemplateFromLibrary(id: string): SavedTemplateItem[] {
  const next = loadTemplateLibrary().filter((item) => item.id !== id);
  saveTemplateLibrary(next);
  return next;
}

export function cloneBlockWithFreshIds(block: DocBlock): DocBlock {
  const cloned = structuredClone(block);
  cloned.id = nextId(cloned.type);
  if (cloned.type === 'table') {
    cloned.rows = cloned.rows.map((r) => r.map((c) => ({ ...c, id: nextId('cell') })));
  } else if (cloned.type === 'checklist') {
    cloned.items = cloned.items.map((it) => ({ ...it, id: nextId('ci') }));
  } else if (cloned.type === 'signature') {
    cloned.items = cloned.items.map((it) => ({ ...it, id: nextId('s') }));
  }
  return cloned;
}

/**
 * Generates a Next-Version Report from a saved Report Template.
 * - Keeps all Headings, Table Headers, Excel Formulas (=...), Cover structure, and blocks/cells marked Fixed.
 * - When `clearVariableValues` is true, resets non-fixed body values & checkboxes cleanly so new version data can be entered.
 */
export function instantiateReportFromTemplate(
  item: SavedTemplateItem,
  options: { clearVariableValues: boolean; newVersionLabel?: string }
): ReportDocument | null {
  if (item.kind !== 'report') return null;
  const src = item.payload as ReportDocument;
  const fixedSet = new Set(item.fixedBlockIds ?? []);
  const cloned = structuredClone(src);
  cloned.id = nextId('doc');
  cloned.updatedAt = new Date().toISOString();

  cloned.blocks = cloned.blocks.map((block) => {
    const isFixedBlock = fixedSet.has(block.id) || Boolean('lockedFixed' in block && block.lockedFixed);
    const fresh = cloneBlockWithFreshIds(block);

    if (fresh.type === 'cover' && options.newVersionLabel) {
      fresh.version = options.newVersionLabel;
      fresh.date = new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    }

    if (fresh.type === 'revision' && options.newVersionLabel) {
      const todayIso = new Date().toISOString().slice(0, 10);
      fresh.entries = [
        ...fresh.entries,
        {
          id: nextId('re'),
          version: options.newVersionLabel,
          date: todayIso,
          author: 'Author / Team',
          summary: `Next version generated from ${item.name} (${item.className})`,
          approvedBy: 'Pending Review',
        },
      ];
      return fresh;
    }

    if (!options.clearVariableValues || isFixedBlock) {
      return fresh;
    }

    if (fresh.type === 'table') {
      fresh.rows = fresh.rows.map((row, rIdx) => {
        const isHeaderRow = fresh.hasHeaderRow && rIdx === 0;
        return row.map((cell) => {
          if (isHeaderRow || cell.lockedFixed) return cell;
          if (cell.kind === 'checkbox') {
            return { ...cell, checkState: 'unchecked' };
          }
          if (cell.raw.trim().startsWith('=')) {
            return cell; // Keep all Excel formulas intact!
          }
          return { ...cell, raw: '' };
        });
      });
    } else if (fresh.type === 'checklist') {
      fresh.items = fresh.items.map((it) => ({ ...it, state: 'unchecked' }));
    } else if (fresh.type === 'paragraph') {
      fresh.html = '';
    }

    return fresh;
  });

  return cloned;
}

/**
 * Resets only non-fixed variable inputs & checkboxes in the active report in-place
 * while preserving Headings, Cover, Fixed cells/blocks, and all Excel formulas.
 */
export function resetDocumentVariableValues(doc: ReportDocument): ReportDocument {
  const cloned = structuredClone(doc);
  cloned.blocks = cloned.blocks.map((block) => {
    const isFixedBlock =
      block.type === 'heading' ||
      block.type === 'toc' ||
      block.type === 'cover' ||
      block.type === 'signature' ||
      block.type === 'revision' ||
      Boolean('lockedFixed' in block && block.lockedFixed);
    if (isFixedBlock) return block;

    if (block.type === 'table') {
      block.rows = block.rows.map((row, rIdx) => {
        const isHeaderRow = block.hasHeaderRow && rIdx === 0;
        return row.map((cell) => {
          if (isHeaderRow || cell.lockedFixed) return cell;
          if (cell.kind === 'checkbox') return { ...cell, checkState: 'unchecked' };
          if (cell.raw.trim().startsWith('=')) return cell;
          return { ...cell, raw: '' };
        });
      });
    } else if (block.type === 'checklist') {
      block.items = block.items.map((it) => ({ ...it, state: 'unchecked' }));
    } else if (block.type === 'paragraph') {
      block.html = '';
    }
    return block;
  });
  return cloned;
}

export function exportTemplateLibraryBundle(items: SavedTemplateItem[], classes?: string[]) {
  const payload = {
    format: 'ReportForge-Template-Library',
    version: '1.1',
    exportedAt: new Date().toISOString(),
    classes: classes ?? loadTemplateClasses(),
    items,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `reportforge_shared_templates_${new Date().toISOString().slice(0, 10)}.rfg-lib.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function mergeImportedTemplateBundle(jsonText: string): {
  items: SavedTemplateItem[];
  classes: string[];
  addedCount: number;
} {
  const parsed = JSON.parse(jsonText) as
    | SavedTemplateItem[]
    | { items?: SavedTemplateItem[]; classes?: string[] };
  const incoming = Array.isArray(parsed) ? parsed : parsed.items ?? [];
  const incomingClasses = !Array.isArray(parsed) && Array.isArray(parsed.classes) ? parsed.classes : [];
  for (const cls of incomingClasses) {
    if (typeof cls === 'string' && cls.trim()) addTemplateClass(cls);
  }
  const current = loadTemplateLibrary();
  const seenIds = new Set(current.map((i) => i.id));
  const merged = [...current];
  let addedCount = 0;

  for (const item of incoming) {
    if (!item || !item.name || !item.payload) continue;
    const clsName = item.className || 'C32';
    addTemplateClass(clsName);
    const cleanItem: SavedTemplateItem = {
      ...item,
      id: seenIds.has(item.id) ? nextId('tmpl') : item.id,
      className: clsName,
    };
    seenIds.add(cleanItem.id);
    merged.unshift(cleanItem);
    addedCount++;
  }

  saveTemplateLibrary(merged);
  return { items: merged, classes: loadTemplateClasses(), addedCount };
}
