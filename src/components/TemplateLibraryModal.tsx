import React, { useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  Download,
  FileText,
  FolderPlus,
  FolderSync,
  Lock,
  Plus,
  Search,
  SlidersHorizontal,
  Table as TableIcon,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { syncLibraryWithSharedFolder } from '../utils/sharedSync';
import type {
  CellValidationRule,
  DocBlock,
  ReportDocument,
  SavedTemplateItem,
  TableBlock,
  TableCell,
  TemplateItemKind,
} from '../types/document';
import { stripHtmlToText } from '../utils/paginationEngine';
import { formatCellRef } from '../utils/formulaEngine';

function formatColLetter(col: number): string {
  return formatCellRef(col, 0).replace(/\d+$/, '');
}
import {
  addTemplateClass,
  addTemplateToLibrary,
  cloneBlockWithFreshIds,
  deleteTemplateFromLibrary,
  exportTemplateLibraryBundle,
  instantiateReportFromTemplate,
  loadTemplateClasses,
  loadTemplateLibrary,
  mergeImportedTemplateBundle,
  removeTemplateClass,
  resetTemplateClasses,
  resolveTableMainHeading,
} from '../utils/templateLibrary';

interface TemplateLibraryModalProps {
  currentDoc: ReportDocument;
  initialSaveTable?: TableBlock | null;
  initialSaveMode?: 'browse' | 'save-table' | 'save-report';
  onInsertBlock: (block: DocBlock) => void;
  onLoadReport: (doc: ReportDocument) => void;
  onClose: () => void;
}

type CondMode = 'none' | 'upper' | 'lower' | 'range' | 'passfail';
type CondScope = 'selected' | 'row' | 'col' | 'cell';

function cloneRows(rows: TableCell[][]): TableCell[][] {
  return rows.map((r) =>
    r.map((c) => ({
      ...c,
      mergedInto: c.mergedInto ? { ...c.mergedInto } : undefined,
      validation: c.validation ? { ...c.validation } : undefined,
      options: c.options ? [...c.options] : undefined,
    }))
  );
}

function formatValidationBadge(rule?: CellValidationRule): string | null {
  if (!rule) return null;
  if (rule.mode === 'passfail') return 'P/F';
  const hasMin = rule.min !== undefined && Number.isFinite(rule.min);
  const hasMax = rule.max !== undefined && Number.isFinite(rule.max);
  if (hasMin && hasMax) return `${rule.min}–${rule.max}`;
  if (hasMax) return `≤${rule.max}`;
  if (hasMin) return `≥${rule.min}`;
  return null;
}

function countTableStats(tbl: TableBlock | null) {
  if (!tbl) return { rows: 0, cols: 0, formulas: 0, fixed: 0, rules: 0 };
  let formulas = 0;
  let fixed = 0;
  let rules = 0;
  for (const row of tbl.rows) {
    for (const c of row) {
      if (c.mergedInto) continue;
      if (c.raw && c.raw.trim().startsWith('=')) formulas++;
      if (c.lockedFixed) fixed++;
      if (formatValidationBadge(c.validation)) rules++;
    }
  }
  return {
    rows: tbl.rows.length,
    cols: tbl.rows[0]?.length ?? 0,
    formulas,
    fixed,
    rules,
  };
}

const MiniTablePreview: React.FC<{ table: TableBlock }> = ({ table }) => {
  const maxRows = 4;
  const maxCols = 5;
  const sliceRows = table.rows.slice(0, maxRows);
  const colCount = Math.min(maxCols, table.rows[0]?.length ?? 0);
  const extraRows = Math.max(0, table.rows.length - maxRows);
  const extraCols = Math.max(0, (table.rows[0]?.length ?? 0) - maxCols);

  return (
    <div
      style={{
        border: '1px solid #e2e8f0',
        borderRadius: 6,
        overflow: 'hidden',
        background: '#ffffff',
      }}
    >
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          tableLayout: 'fixed',
          fontSize: 9.5,
          lineHeight: 1.2,
        }}
      >
        <tbody>
          {sliceRows.map((row, ri) => (
            <tr key={ri}>
              {Array.from({ length: colCount }, (_, ci) => {
                const cell = row[ci];
                if (!cell || cell.mergedInto) {
                  return (
                    <td
                      key={ci}
                      style={{
                        border: '1px solid #e2e8f0',
                        padding: '3px 4px',
                        background: '#f8fafc',
                        color: '#cbd5e1',
                        height: 18,
                      }}
                    >
                      ↳
                    </td>
                  );
                }
                const isHdr = table.hasHeaderRow && ri === 0;
                const badge = formatValidationBadge(cell.validation);
                const text =
                  cell.kind === 'checkbox'
                    ? cell.checkState === 'checked'
                      ? '✓'
                      : cell.checkState === 'crossed'
                      ? '✗'
                      : '☐'
                    : (cell.raw || '').trim() || '—';
                return (
                  <td
                    key={ci}
                    style={{
                      border: '1px solid #cbd5e1',
                      padding: '2.5px 4px',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      fontWeight: isHdr || cell.bold ? 700 : 400,
                      background: cell.bgColor
                        ? cell.bgColor
                        : isHdr
                        ? '#1e3a5f'
                        : cell.lockedFixed
                        ? '#fef9c3'
                        : ri % 2 === 0 && table.striped
                        ? '#f8fafc'
                        : '#ffffff',
                      color: cell.color
                        ? cell.color
                        : isHdr
                        ? '#ffffff'
                        : cell.raw?.trim().startsWith('=')
                        ? '#1d4ed8'
                        : '#334155',
                      textAlign: cell.align || 'left',
                    }}
                    title={`${text}${cell.lockedFixed ? ' [Fixed]' : ''}${badge ? ` [Limit: ${badge}]` : ''}`}
                  >
                    {cell.lockedFixed ? '🔒 ' : ''}
                    {text}
                    {badge ? ` (${badge})` : ''}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {(extraRows > 0 || extraCols > 0) && (
        <div
          style={{
            fontSize: 9,
            color: '#64748b',
            background: '#f8fafc',
            padding: '2px 6px',
            borderTop: '1px solid #e2e8f0',
            textAlign: 'right',
          }}
        >
          {extraRows > 0 ? `+${extraRows} more rows` : ''}
          {extraRows > 0 && extraCols > 0 ? ' · ' : ''}
          {extraCols > 0 ? `+${extraCols} more cols` : ''}
        </div>
      )}
    </div>
  );
};

export const TemplateLibraryModal: React.FC<TemplateLibraryModalProps> = ({
  currentDoc,
  initialSaveTable = null,
  initialSaveMode = 'browse',
  onInsertBlock,
  onLoadReport,
  onClose,
}) => {
  const [items, setItems] = useState<SavedTemplateItem[]>(loadTemplateLibrary);
  const [managedClasses, setManagedClasses] = useState<string[]>(loadTemplateClasses);
  const [newClassInput, setNewClassInput] = useState('');
  const [syncStatusMsg, setSyncStatusMsg] = useState('');
  const [viewMode, setViewMode] = useState<'browse' | 'save-table' | 'save-report'>(initialSaveMode);

  const docTables = useMemo(
    () => currentDoc.blocks.filter((b): b is TableBlock => b.type === 'table'),
    [currentDoc.blocks]
  );

  const defaultTargetTable = initialSaveTable ?? docTables[0] ?? null;
  const [selectedTableId, setSelectedTableId] = useState<string>(defaultTargetTable?.id ?? '');

  // Browse / Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClass, setSelectedClass] = useState<string>('ALL');
  const [kindFilter, setKindFilter] = useState<'all' | TemplateItemKind>('all');
  const [clearVariableOnNewVersion, setClearVariableOnNewVersion] = useState(true);
  const [nextVersionTag, setNextVersionTag] = useState('v2.0');

  // Save Form state
  const [tmplName, setTmplName] = useState(() => {
    if (initialSaveMode === 'save-table') {
      return resolveTableMainHeading(currentDoc, defaultTargetTable);
    }
    if (initialSaveMode === 'save-report') {
      return `${currentDoc.title} Template`;
    }
    return '';
  });
  const [tmplClass, setTmplClass] = useState<string>(() => managedClasses[0] || 'C32');
  const [customClass, setCustomClass] = useState('');
  const [tmplDesc, setTmplDesc] = useState('');
  const [tmplTags, setTmplTags] = useState('');
  const [fixedBlockIds, setFixedBlockIds] = useState<Set<string>>(() => {
    const set = new Set<string>();
    for (const b of currentDoc.blocks) {
      if (
        b.type === 'heading' ||
        b.type === 'toc' ||
        b.type === 'cover' ||
        b.type === 'signature' ||
        ('lockedFixed' in b && b.lockedFixed)
      ) {
        set.add(b.id);
      }
    }
    return set;
  });

  // Save Table interactive preview state (constant cells + bulk selection + value limits)
  const [draftRows, setDraftRows] = useState<TableCell[][]>(() =>
    defaultTargetTable ? cloneRows(defaultTargetTable.rows) : []
  );
  const [previewClickMode, setPreviewClickMode] = useState<'constant' | 'select'>('constant');
  const [selectedCoords, setSelectedCoords] = useState<Set<string>>(() => new Set());
  const [activePreviewCell, setActivePreviewCell] = useState<{ r: number; c: number } | null>(() =>
    defaultTargetTable && defaultTargetTable.rows.length > 1 ? { r: 1, c: 1 < (defaultTargetTable.rows[0]?.length ?? 0) ? 1 : 0 } : defaultTargetTable ? { r: 0, c: 0 } : null
  );
  const [condMode, setCondMode] = useState<CondMode>('range');
  const [condScope, setCondScope] = useState<CondScope>('col');
  const [condMin, setCondMin] = useState('');
  const [condMax, setCondMax] = useState('');
  const [condPassText, setCondPassText] = useState('PASS, OK, YES');
  const [condFailText, setCondFailText] = useState('FAIL, NO, ERROR');

  const importInputRef = useRef<HTMLInputElement>(null);

  const allClasses = managedClasses;

  const activeTargetTable = useMemo(() => {
    if (selectedTableId) {
      const found = docTables.find((t) => t.id === selectedTableId);
      if (found) return found;
    }
    return defaultTargetTable;
  }, [defaultTargetTable, docTables, selectedTableId]);

  const loadTableIntoSavePreview = (tbl: TableBlock | null) => {
    setDraftRows(tbl ? cloneRows(tbl.rows) : []);
    setSelectedCoords(new Set());
    setActivePreviewCell(
      tbl && tbl.rows.length > 0
        ? { r: tbl.rows.length > 1 ? 1 : 0, c: (tbl.rows[0]?.length ?? 0) > 1 ? 1 : 0 }
        : null
    );
    setTmplName(resolveTableMainHeading(currentDoc, tbl));
  };

  const handleAddClass = (rawName: string) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    const updated = addTemplateClass(trimmed);
    setManagedClasses(updated);
    setTmplClass(trimmed);
    setNewClassInput('');
  };

  const handleRemoveClass = (cls: string) => {
    const updated = removeTemplateClass(cls);
    setManagedClasses(updated);
    if (selectedClass === cls) setSelectedClass('ALL');
    if (tmplClass === cls) setTmplClass(updated[0] || '');
  };

  const classCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: items.length };
    for (const cls of allClasses) counts[cls] = 0;
    for (const it of items) {
      if (kindFilter !== 'all' && it.kind !== kindFilter) continue;
      counts[it.className] = (counts[it.className] ?? 0) + 1;
    }
    counts.ALL = items.filter((it) => kindFilter === 'all' || it.kind === kindFilter).length;
    return counts;
  }, [allClasses, items, kindFilter]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (selectedClass !== 'ALL' && it.className !== selectedClass) return false;
      if (kindFilter !== 'all' && it.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.className.toLowerCase().includes(q) ||
        it.description.toLowerCase().includes(q) ||
        it.tags.some((t) => t.toLowerCase().includes(q)) ||
        it.searchText.toLowerCase().includes(q)
      );
    });
  }, [items, kindFilter, searchQuery, selectedClass]);

  const coordKey = (r: number, c: number) => `${r}:${c}`;

  const draftColCount = draftRows[0]?.length ?? 0;

  const getRuleFromForm = (): CellValidationRule | undefined => {
    if (condMode === 'none') return undefined;
    if (condMode === 'passfail') {
      return {
        mode: 'passfail',
        passText: condPassText.trim() || 'PASS, OK, YES',
        failText: condFailText.trim() || 'FAIL, NO, ERROR',
      };
    }
    const minVal = condMin.trim() !== '' ? Number(condMin) : undefined;
    const maxVal = condMax.trim() !== '' ? Number(condMax) : undefined;
    if (condMode === 'upper') {
      if (maxVal === undefined || !Number.isFinite(maxVal)) return undefined;
      return { mode: 'range', max: maxVal };
    }
    if (condMode === 'lower') {
      if (minVal === undefined || !Number.isFinite(minVal)) return undefined;
      return { mode: 'range', min: minVal };
    }
    // range
    if (
      (minVal === undefined || !Number.isFinite(minVal)) &&
      (maxVal === undefined || !Number.isFinite(maxVal))
    ) {
      return undefined;
    }
    return {
      mode: 'range',
      min: minVal !== undefined && Number.isFinite(minVal) ? minVal : undefined,
      max: maxVal !== undefined && Number.isFinite(maxVal) ? maxVal : undefined,
    };
  };

  const getTargetCoordsForRule = (): Array<{ r: number; c: number }> => {
    const coords: Array<{ r: number; c: number }> = [];
    if (condScope === 'selected' && selectedCoords.size > 0) {
      selectedCoords.forEach((k) => {
        const [rs, cs] = k.split(':');
        const r = Number(rs);
        const c = Number(cs);
        if (draftRows[r]?.[c] && !draftRows[r][c].mergedInto) coords.push({ r, c });
      });
      return coords;
    }
    if (!activePreviewCell) return coords;
    if (condScope === 'cell') {
      return [activePreviewCell];
    }
    if (condScope === 'row') {
      const r = activePreviewCell.r;
      for (let c = 0; c < draftColCount; c++) {
        if (draftRows[r]?.[c] && !draftRows[r][c].mergedInto) coords.push({ r, c });
      }
      return coords;
    }
    if (condScope === 'col') {
      const c = activePreviewCell.c;
      const startRow = activeTargetTable?.hasHeaderRow ? 1 : 0;
      for (let r = startRow; r < draftRows.length; r++) {
        if (draftRows[r]?.[c] && !draftRows[r][c].mergedInto) coords.push({ r, c });
      }
      return coords;
    }
    return coords;
  };

  const applyConditionRule = (clear = false) => {
    const rule = clear ? undefined : getRuleFromForm();
    if (!clear && !rule) {
      window.alert('Please enter a valid limit value (Upper, Lower, or Range) first.');
      return;
    }
    const targets = getTargetCoordsForRule();
    if (targets.length === 0) {
      window.alert('Click a cell or select cells/row/column in the preview table first.');
      return;
    }
    const targetSet = new Set(targets.map((t) => coordKey(t.r, t.c)));
    setDraftRows((prev) =>
      prev.map((row, ri) =>
        row.map((cell, ci) =>
          targetSet.has(coordKey(ri, ci)) ? { ...cell, validation: rule ? { ...rule } : undefined } : cell
        )
      )
    );
  };

  const toggleCellClick = (r: number, c: number) => {
    setActivePreviewCell({ r, c });
    const k = coordKey(r, c);
    if (previewClickMode === 'constant') {
      setDraftRows((prev) =>
        prev.map((row, ri) =>
          ri === r
            ? row.map((cell, ci) => (ci === c ? { ...cell, lockedFixed: !cell.lockedFixed } : cell))
            : row
        )
      );
    } else {
      setSelectedCoords((prev) => {
        const next = new Set(prev);
        if (next.has(k)) next.delete(k);
        else next.add(k);
        return next;
      });
    }
  };

  const handleHeaderColClick = (c: number) => {
    setActivePreviewCell({ r: activePreviewCell?.r ?? (activeTargetTable?.hasHeaderRow ? 1 : 0), c });
    if (previewClickMode === 'constant') {
      const colCells = draftRows.map((row) => row[c]).filter((x) => x && !x.mergedInto);
      const shouldLock = colCells.some((x) => !x.lockedFixed);
      setDraftRows((prev) =>
        prev.map((row) =>
          row.map((cell, ci) =>
            ci === c && !cell.mergedInto ? { ...cell, lockedFixed: shouldLock } : cell
          )
        )
      );
    } else {
      setSelectedCoords((prev) => {
        const next = new Set(prev);
        const startR = activeTargetTable?.hasHeaderRow ? 1 : 0;
        let allIn = true;
        for (let r = startR; r < draftRows.length; r++) {
          if (draftRows[r]?.[c] && !draftRows[r][c].mergedInto && !next.has(coordKey(r, c))) {
            allIn = false;
            break;
          }
        }
        for (let r = startR; r < draftRows.length; r++) {
          if (!draftRows[r]?.[c] || draftRows[r][c].mergedInto) continue;
          if (allIn) next.delete(coordKey(r, c));
          else next.add(coordKey(r, c));
        }
        return next;
      });
    }
  };

  const handleHeaderRowClick = (r: number) => {
    setActivePreviewCell({ r, c: activePreviewCell?.c ?? 0 });
    if (previewClickMode === 'constant') {
      const rowCells = (draftRows[r] ?? []).filter((x) => x && !x.mergedInto);
      const shouldLock = rowCells.some((x) => !x.lockedFixed);
      setDraftRows((prev) =>
        prev.map((row, ri) =>
          ri === r
            ? row.map((cell) => (!cell.mergedInto ? { ...cell, lockedFixed: shouldLock } : cell))
            : row
        )
      );
    } else {
      setSelectedCoords((prev) => {
        const next = new Set(prev);
        let allIn = true;
        for (let c = 0; c < draftColCount; c++) {
          if (draftRows[r]?.[c] && !draftRows[r][c].mergedInto && !next.has(coordKey(r, c))) {
            allIn = false;
            break;
          }
        }
        for (let c = 0; c < draftColCount; c++) {
          if (!draftRows[r]?.[c] || draftRows[r][c].mergedInto) continue;
          if (allIn) next.delete(coordKey(r, c));
          else next.add(coordKey(r, c));
        }
        return next;
      });
    }
  };

  const bulkPatchConstants = (mode: 'lock-selected' | 'unlock-selected' | 'lock-header' | 'lock-formulas' | 'lock-labels' | 'clear-all') => {
    setDraftRows((prev) =>
      prev.map((row, ri) =>
        row.map((cell, ci) => {
          if (cell.mergedInto) return cell;
          if (mode === 'clear-all') return { ...cell, lockedFixed: false };
          if (mode === 'lock-header') return ri === 0 ? { ...cell, lockedFixed: true } : cell;
          if (mode === 'lock-formulas') {
            return cell.raw?.trim().startsWith('=') ? { ...cell, lockedFixed: true } : cell;
          }
          if (mode === 'lock-labels') {
            const raw = (cell.raw || '').trim();
            const isNumeric = /^-?\d+(?:[.,]\d+)?$/.test(raw);
            return raw && !raw.startsWith('=') && !isNumeric && cell.kind === 'text'
              ? { ...cell, lockedFixed: true }
              : cell;
          }
          if (selectedCoords.has(coordKey(ri, ci))) {
            return { ...cell, lockedFixed: mode === 'lock-selected' };
          }
          return cell;
        })
      )
    );
  };

  const draftStats = useMemo(() => {
    let fixed = 0;
    let variable = 0;
    let conditioned = 0;
    draftRows.forEach((r) =>
      r.forEach((c) => {
        if (c.mergedInto) return;
        if (c.lockedFixed) fixed++;
        else variable++;
        if (formatValidationBadge(c.validation)) conditioned++;
      })
    );
    return { fixed, variable, conditioned };
  }, [draftRows]);

  const handleSaveTableTemplate = () => {
    const targetTable = activeTargetTable;
    if (!targetTable) return;
    const chosenClass = customClass.trim() || tmplClass || managedClasses[0] || 'C32';
    const resolvedHeading = resolveTableMainHeading(currentDoc, targetTable);
    const customizedTable: TableBlock = {
      ...targetTable,
      rows: cloneRows(draftRows.length > 0 ? draftRows : targetTable.rows),
    };
    const next = addTemplateToLibrary({
      name: tmplName.trim() || resolvedHeading,
      className: chosenClass,
      kind: 'table',
      description:
        tmplDesc ||
        `${customizedTable.rows.length}×${customizedTable.rows[0]?.length ?? 1} table (${draftStats.fixed} constant, ${draftStats.conditioned} conditioned)`,
      tags: tmplTags
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      payload: cloneBlockWithFreshIds(customizedTable),
    });
    setManagedClasses(loadTemplateClasses());
    setTmplClass(chosenClass);
    setSelectedClass(chosenClass);
    setCustomClass('');
    setItems(next);
    setViewMode('browse');
  };

  const handleSaveReportTemplate = () => {
    const chosenClass = customClass.trim() || tmplClass || managedClasses[0] || 'C32';
    const next = addTemplateToLibrary({
      name: tmplName.trim() || `${currentDoc.title} Template`,
      className: chosenClass,
      kind: 'report',
      description:
        tmplDesc ||
        `Full report template (${currentDoc.blocks.length} blocks, ${fixedBlockIds.size} fixed sections)`,
      tags: tmplTags
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      fixedBlockIds: Array.from(fixedBlockIds),
      payload: currentDoc,
    });
    setManagedClasses(loadTemplateClasses());
    setTmplClass(chosenClass);
    setCustomClass('');
    setItems(next);
    setViewMode('browse');
  };

  const handleImportPack = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const res = mergeImportedTemplateBundle(String(reader.result));
        setItems(res.items);
        setManagedClasses(res.classes);
        window.alert(`Imported ${res.addedCount} template(s) into the shared library.`);
      } catch {
        window.alert('Invalid template library bundle (.rfg-lib.json).');
      }
    };
    reader.readAsText(f);
    e.target.value = '';
  };

  return (
    <div className="modal-backdrop no-print" onClick={onClose}>
      <div
        className="modal-card"
        style={{ width: 1020, maxWidth: '96vw', maxHeight: '92vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <BookMarked size={17} /> Table &amp; Report Template Library
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`tool-btn ${viewMode === 'browse' ? 'active' : ''}`}
              onClick={() => setViewMode('browse')}
            >
              Browse Tiles ({items.length})
            </button>
            <button
              type="button"
              className={`tool-btn ${viewMode === 'save-table' ? 'active' : ''}`}
              onClick={() => {
                loadTableIntoSavePreview(activeTargetTable);
                setViewMode('save-table');
              }}
            >
              <Plus size={12} /> Save Table
            </button>
            <button
              type="button"
              className={`tool-btn ${viewMode === 'save-report' ? 'active' : ''}`}
              onClick={() => {
                setTmplName(`${currentDoc.title} Template`);
                setViewMode('save-report');
              }}
            >
              <FolderPlus size={12} /> Save Full Report
            </button>
            <button type="button" className="tool-btn" onClick={onClose} title="Close Library">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          {viewMode === 'browse' && (
            <div style={{ display: 'grid', gridTemplateColumns: '215px 1fr', minHeight: 500, maxHeight: '72vh' }}>
              {/* Left Class Sidebar */}
              <aside
                style={{
                  borderRight: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  overflowY: 'auto',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Template Classes
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedClass('ALL')}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    border: `1px solid ${selectedClass === 'ALL' ? '#2563eb' : 'transparent'}`,
                    background: selectedClass === 'ALL' ? '#dbeafe' : 'transparent',
                    color: selectedClass === 'ALL' ? '#1e40af' : '#1e293b',
                    borderRadius: 6,
                    padding: '6px 9px',
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  <span>All Classes</span>
                  <span style={{ fontSize: 11, opacity: 0.8 }}>{classCounts.ALL ?? 0}</span>
                </button>

                {allClasses.map((cls) => (
                  <div
                    key={cls}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 4,
                      border: `1px solid ${selectedClass === cls ? '#2563eb' : '#e2e8f0'}`,
                      background: selectedClass === cls ? '#dbeafe' : '#ffffff',
                      color: selectedClass === cls ? '#1e40af' : '#1e293b',
                      borderRadius: 6,
                      padding: '5px 8px',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedClass(cls)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'inherit',
                        fontSize: 12.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                        flex: 1,
                        textAlign: 'left',
                        padding: 0,
                      }}
                    >
                      {cls}
                    </button>
                    <span style={{ fontSize: 10.5, color: '#64748b', fontWeight: 600 }}>
                      {classCounts[cls] ?? 0}
                    </span>
                    <button
                      type="button"
                      title={`Remove class ${cls}`}
                      aria-label={`Remove class ${cls}`}
                      onClick={() => handleRemoveClass(cls)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#94a3b8',
                        cursor: 'pointer',
                        padding: '0 2px',
                        fontSize: 13,
                        lineHeight: 1,
                      }}
                    >
                      ×
                    </button>
                  </div>
                ))}

                <div style={{ marginTop: 6, display: 'flex', gap: 4 }}>
                  <input
                    type="text"
                    className="tool-input"
                    style={{ flex: 1, minWidth: 0, height: 26, fontSize: 11.5 }}
                    placeholder="New class..."
                    value={newClassInput}
                    onChange={(e) => setNewClassInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddClass(newClassInput);
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="tool-btn active"
                    style={{ height: 26, fontSize: 11, padding: '0 7px' }}
                    disabled={!newClassInput.trim()}
                    onClick={() => handleAddClass(newClassInput)}
                  >
                    +
                  </button>
                </div>

                {allClasses.length === 0 && (
                  <button
                    type="button"
                    className="tool-btn"
                    style={{ fontSize: 11 }}
                    onClick={() => setManagedClasses(resetTemplateClasses())}
                  >
                    Restore Defaults
                  </button>
                )}

                <hr style={{ border: 'none', borderTop: '1px solid #e2e8f0', margin: '6px 0' }} />

                <div style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                  Next-Version Settings
                </div>
                <label style={{ display: 'flex', gap: 6, fontSize: 11.5, cursor: 'pointer', color: '#334155', lineHeight: 1.3 }}>
                  <input
                    type="checkbox"
                    checked={clearVariableOnNewVersion}
                    onChange={(e) => setClearVariableOnNewVersion(e.target.checked)}
                  />
                  Keep 🔒 constant cells, headers &amp; formulas (clear variable data)
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
                  <span>Version:</span>
                  <input
                    type="text"
                    className="tool-input"
                    style={{ width: 70, height: 24, fontSize: 11.5 }}
                    value={nextVersionTag}
                    onChange={(e) => setNextVersionTag(e.target.value)}
                  />
                </div>
              </aside>

              {/* Right Tile Grid Area */}
              <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto' }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
                    <Search
                      size={14}
                      style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: '#64748b' }}
                    />
                    <input
                      type="text"
                      className="tool-input"
                      style={{ width: '100%', paddingLeft: 29, height: 33 }}
                      placeholder="Search table name, class, tags, headings, or cell contents..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                  <select
                    className="tool-select"
                    style={{ height: 33 }}
                    value={kindFilter}
                    onChange={(e) => setKindFilter(e.target.value as 'all' | TemplateItemKind)}
                  >
                    <option value="all">All Types</option>
                    <option value="table">Tables Only</option>
                    <option value="report">Full Reports Only</option>
                  </select>
                </div>

                {filteredItems.length === 0 ? (
                  <div style={{ padding: 48, textAlign: 'center', color: '#64748b', fontSize: 13 }}>
                    No saved templates found for <strong>{selectedClass}</strong>
                    {searchQuery ? ` matching "${searchQuery}"` : ''}.
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(235px, 1fr))',
                      gap: 12,
                    }}
                  >
                    {filteredItems.map((it) => {
                      const tbl = it.kind === 'table' ? (it.payload as TableBlock) : null;
                      const rep = it.kind === 'report' ? (it.payload as ReportDocument) : null;
                      const stats = countTableStats(tbl);

                      return (
                        <div
                          key={it.id}
                          style={{
                            border: '1px solid #cbd5e1',
                            borderRadius: 10,
                            padding: 11,
                            background: '#ffffff',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                            boxShadow: '0 1px 2px rgba(15,23,42,0.05)',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                              {it.kind === 'table' ? (
                                <TableIcon size={15} color="#0f766e" style={{ flexShrink: 0 }} />
                              ) : (
                                <FileText size={15} color="#1d4ed8" style={{ flexShrink: 0 }} />
                              )}
                              <div
                                style={{
                                  fontWeight: 700,
                                  fontSize: 13,
                                  color: '#0f172a',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                                title={it.name}
                              >
                                {it.name}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="tool-btn danger"
                              title="Delete Template"
                              style={{ height: 22, padding: '0 4px', flexShrink: 0 }}
                              onClick={() => setItems(deleteTemplateFromLibrary(it.id))}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>

                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                background: '#dbeafe',
                                color: '#1e40af',
                                padding: '2px 6px',
                                borderRadius: 999,
                              }}
                            >
                              {it.className}
                            </span>
                            {tbl ? (
                              <>
                                <span
                                  style={{
                                    fontSize: 10,
                                    fontWeight: 600,
                                    background: '#f1f5f9',
                                    color: '#334155',
                                    padding: '2px 6px',
                                    borderRadius: 999,
                                  }}
                                >
                                  {stats.rows}×{stats.cols}
                                </span>
                                {stats.formulas > 0 && (
                                  <span
                                    style={{
                                      fontSize: 10,
                                      fontWeight: 600,
                                      background: '#e0e7ff',
                                      color: '#3730a3',
                                      padding: '2px 6px',
                                      borderRadius: 999,
                                    }}
                                  >
                                    fx:{stats.formulas}
                                  </span>
                                )}
                                {stats.fixed > 0 && (
                                  <span
                                    style={{
                                      fontSize: 10,
                                      fontWeight: 600,
                                      background: '#fef9c3',
                                      color: '#854d0e',
                                      padding: '2px 6px',
                                      borderRadius: 999,
                                    }}
                                  >
                                    🔒{stats.fixed}
                                  </span>
                                )}
                                {stats.rules > 0 && (
                                  <span
                                    style={{
                                      fontSize: 10,
                                      fontWeight: 600,
                                      background: '#dcfce7',
                                      color: '#166534',
                                      padding: '2px 6px',
                                      borderRadius: 999,
                                    }}
                                  >
                                    Limits:{stats.rules}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span
                                style={{
                                  fontSize: 10,
                                  fontWeight: 600,
                                  background: '#f1f5f9',
                                  color: '#475569',
                                  padding: '2px 6px',
                                  borderRadius: 999,
                                }}
                              >
                                {rep?.blocks.length ?? 0} Blocks
                              </span>
                            )}
                          </div>

                          {tbl && <MiniTablePreview table={tbl} />}

                          {rep && (
                            <div
                              style={{
                                fontSize: 10.5,
                                color: '#334155',
                                background: '#f8fafc',
                                padding: '7px 8px',
                                borderRadius: 6,
                                border: '1px solid #e2e8f0',
                                minHeight: 54,
                              }}
                            >
                              {rep.blocks
                                .filter((b) => b.type === 'heading' || b.type === 'table')
                                .slice(0, 4)
                                .map((b, i) => (
                                  <div
                                    key={i}
                                    style={{
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                    }}
                                  >
                                    {b.type === 'heading'
                                      ? `§ ${stripHtmlToText(b.html)}`
                                      : `▦ ${(b as TableBlock).caption || 'Data Table'}`}
                                  </div>
                                ))}
                            </div>
                          )}

                          {it.description && (
                            <div
                              style={{
                                fontSize: 11,
                                color: '#64748b',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                              }}
                            >
                              {it.description}
                            </div>
                          )}

                          <div style={{ marginTop: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {tbl && (
                              <button
                                type="button"
                                className="top-btn primary"
                                style={{ flex: 1, justifyContent: 'center', padding: '5px 8px', fontSize: 11.5 }}
                                onClick={() => {
                                  onInsertBlock(cloneBlockWithFreshIds(tbl));
                                  onClose();
                                }}
                              >
                                <Plus size={12} /> Insert Table
                              </button>
                            )}
                            {rep && (
                              <>
                                <button
                                  type="button"
                                  className="top-btn primary"
                                  style={{ flex: 1, justifyContent: 'center', padding: '5px 6px', fontSize: 11 }}
                                  onClick={() => {
                                    const nextDoc = instantiateReportFromTemplate(it, {
                                      clearVariableValues: clearVariableOnNewVersion,
                                      newVersionLabel: nextVersionTag,
                                    });
                                    if (nextDoc) {
                                      onLoadReport(nextDoc);
                                      onClose();
                                    }
                                  }}
                                >
                                  New {nextVersionTag}
                                </button>
                                <button
                                  type="button"
                                  className="tool-btn"
                                  style={{ border: '1px solid #cbd5e1', fontSize: 11, padding: '0 7px' }}
                                  onClick={() => {
                                    const nextDoc = instantiateReportFromTemplate(it, {
                                      clearVariableValues: false,
                                    });
                                    if (nextDoc) {
                                      onLoadReport(nextDoc);
                                      onClose();
                                    }
                                  }}
                                >
                                  As-Is
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {viewMode === 'save-table' && (
            <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 11, overflowY: 'auto', maxHeight: '72vh' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 0.8fr 0.9fr', gap: 8 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, marginBottom: 3 }}>
                    Source Table from Document
                  </label>
                  <select
                    className="tool-select"
                    style={{ width: '100%', height: 30 }}
                    value={activeTargetTable?.id ?? ''}
                    onChange={(e) => {
                      const nextIdVal = e.target.value;
                      setSelectedTableId(nextIdVal);
                      const tbl = docTables.find((t) => t.id === nextIdVal) ?? null;
                      loadTableIntoSavePreview(tbl);
                    }}
                  >
                    {docTables.map((t, idx) => (
                      <option key={t.id} value={t.id}>
                        Table #{idx + 1}: {resolveTableMainHeading(currentDoc, t)} ({t.rows.length}×{t.rows[0]?.length ?? 0})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, marginBottom: 3 }}>
                    Table Name *
                  </label>
                  <input
                    type="text"
                    className="tool-input"
                    style={{ width: '100%', height: 30 }}
                    value={tmplName}
                    onChange={(e) => setTmplName(e.target.value)}
                    placeholder="Auto-filled from heading"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, marginBottom: 3 }}>
                    Class *
                  </label>
                  <select
                    className="tool-select"
                    style={{ width: '100%', height: 30 }}
                    value={tmplClass}
                    onChange={(e) => setTmplClass(e.target.value)}
                  >
                    {allClasses.length === 0 ? (
                      <option value="">(Enter custom)</option>
                    ) : (
                      allClasses.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, marginBottom: 3 }}>
                    Or New Class
                  </label>
                  <input
                    type="text"
                    className="tool-input"
                    style={{ width: '100%', height: 30 }}
                    value={customClass}
                    onChange={(e) => setCustomClass(e.target.value)}
                    placeholder="e.g., Lab-V3"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: 8 }}>
                <input
                  type="text"
                  className="tool-input"
                  style={{ height: 28, fontSize: 12 }}
                  value={tmplTags}
                  onChange={(e) => setTmplTags(e.target.value)}
                  placeholder="Tags (comma separated, e.g. audit, voltage, daily)"
                />
                <input
                  type="text"
                  className="tool-input"
                  style={{ height: 28, fontSize: 12 }}
                  value={tmplDesc}
                  onChange={(e) => setTmplDesc(e.target.value)}
                  placeholder="Optional description or instructions..."
                />
              </div>

              {/* Bulk Constant / Selection Toolbar */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 6,
                  padding: '8px 10px',
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  borderRadius: 7,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`tool-btn ${previewClickMode === 'constant' ? 'active' : ''}`}
                    style={{ fontSize: 11 }}
                    onClick={() => setPreviewClickMode('constant')}
                  >
                    <Lock size={11} /> Click = Toggle Constant
                  </button>
                  <button
                    type="button"
                    className={`tool-btn ${previewClickMode === 'select' ? 'active' : ''}`}
                    style={{ fontSize: 11 }}
                    onClick={() => setPreviewClickMode('select')}
                  >
                    Select Cells ({selectedCoords.size})
                  </button>
                  <span style={{ color: '#cbd5e1' }}>|</span>
                  <button type="button" className="tool-btn" style={{ fontSize: 11 }} onClick={() => bulkPatchConstants('lock-header')}>
                    Lock Header Row
                  </button>
                  <button type="button" className="tool-btn" style={{ fontSize: 11 }} onClick={() => bulkPatchConstants('lock-formulas')}>
                    Lock Formulas
                  </button>
                  <button type="button" className="tool-btn" style={{ fontSize: 11 }} onClick={() => bulkPatchConstants('lock-labels')}>
                    Lock Labels
                  </button>
                  <button type="button" className="tool-btn" style={{ fontSize: 11 }} onClick={() => bulkPatchConstants('clear-all')}>
                    Clear Locks
                  </button>
                  {previewClickMode === 'select' && (
                    <>
                      <button
                        type="button"
                        className="tool-btn"
                        style={{ fontSize: 11 }}
                        onClick={() => {
                          const all = new Set<string>();
                          draftRows.forEach((row, ri) =>
                            row.forEach((c, ci) => {
                              if (!c.mergedInto) all.add(coordKey(ri, ci));
                            })
                          );
                          setSelectedCoords(all);
                        }}
                      >
                        Select All
                      </button>
                      <button type="button" className="tool-btn" style={{ fontSize: 11 }} onClick={() => setSelectedCoords(new Set())}>
                        Clear Sel
                      </button>
                      <button type="button" className="tool-btn" style={{ fontSize: 11 }} onClick={() => bulkPatchConstants('lock-selected')}>
                        <Lock size={10} /> Lock Sel
                      </button>
                      <button type="button" className="tool-btn" style={{ fontSize: 11 }} onClick={() => bulkPatchConstants('unlock-selected')}>
                        <Unlock size={10} /> Unlock Sel
                      </button>
                    </>
                  )}
                </div>
                <div style={{ fontSize: 11, fontWeight: 600, color: '#334155' }}>
                  🔒 {draftStats.fixed} Fixed · ✎ {draftStats.variable} Var · 🎯 {draftStats.conditioned} Rules
                </div>
              </div>

              {/* Optional Value-Limit Conditioning Bar */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 6,
                  padding: '8px 10px',
                  background: '#ecfdf5',
                  border: '1px solid #a7f3d0',
                  borderRadius: 7,
                  fontSize: 11.5,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700, color: '#065f46' }}>
                  <SlidersHorizontal size={13} /> Reference Limit (Optional):
                </span>
                <select
                  className="tool-select"
                  style={{ height: 26, fontSize: 11.5 }}
                  value={condMode}
                  onChange={(e) => setCondMode(e.target.value as CondMode)}
                >
                  <option value="range">Range (Min .. Max)</option>
                  <option value="upper">Upper Limit (≤ Max)</option>
                  <option value="lower">Lower Limit (≥ Min)</option>
                  <option value="passfail">Pass / Fail Keywords</option>
                </select>
                {(condMode === 'lower' || condMode === 'range') && (
                  <input
                    type="number"
                    step="any"
                    className="tool-input"
                    style={{ width: 82, height: 26, fontSize: 11.5 }}
                    placeholder="Min / Lower"
                    value={condMin}
                    onChange={(e) => setCondMin(e.target.value)}
                  />
                )}
                {(condMode === 'upper' || condMode === 'range') && (
                  <input
                    type="number"
                    step="any"
                    className="tool-input"
                    style={{ width: 82, height: 26, fontSize: 11.5 }}
                    placeholder="Max / Upper"
                    value={condMax}
                    onChange={(e) => setCondMax(e.target.value)}
                  />
                )}
                {condMode === 'passfail' && (
                  <>
                    <input
                      type="text"
                      className="tool-input"
                      style={{ width: 105, height: 26, fontSize: 11.5 }}
                      placeholder="Pass words"
                      value={condPassText}
                      onChange={(e) => setCondPassText(e.target.value)}
                    />
                    <input
                      type="text"
                      className="tool-input"
                      style={{ width: 105, height: 26, fontSize: 11.5 }}
                      placeholder="Fail words"
                      value={condFailText}
                      onChange={(e) => setCondFailText(e.target.value)}
                    />
                  </>
                )}
                <select
                  className="tool-select"
                  style={{ height: 26, fontSize: 11.5 }}
                  value={condScope}
                  onChange={(e) => setCondScope(e.target.value as CondScope)}
                  title="Where to apply this value limit"
                >
                  <option value="cell">Active Cell</option>
                  <option value="col">Entire Column {activePreviewCell ? formatColLetter(activePreviewCell.c) : ''}</option>
                  <option value="row">Entire Row {activePreviewCell ? activePreviewCell.r + 1 : ''}</option>
                  <option value="selected">Bulk Selected ({selectedCoords.size})</option>
                </select>
                <button
                  type="button"
                  className="top-btn primary"
                  style={{ height: 26, fontSize: 11, padding: '0 9px' }}
                  onClick={() => applyConditionRule(false)}
                >
                  Apply Limit
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  style={{ height: 26, fontSize: 11, border: '1px solid #86efac' }}
                  onClick={() => applyConditionRule(true)}
                >
                  Clear Limit
                </button>
              </div>

              {/* Interactive Visual Table Preview */}
              {draftRows.length === 0 ? (
                <div style={{ padding: 28, textAlign: 'center', color: '#64748b', fontSize: 13, border: '1px dashed #cbd5e1', borderRadius: 8 }}>
                  No tables found in the current document. Insert a table first to save it as a template.
                </div>
              ) : (
                <div style={{ overflow: 'auto', maxHeight: 300, border: '1px solid #cbd5e1', borderRadius: 8, background: '#ffffff' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                    <thead>
                      <tr>
                        <th
                          style={{
                            width: 34,
                            background: '#e2e8f0',
                            border: '1px solid #cbd5e1',
                            fontSize: 10,
                            color: '#475569',
                            padding: 4,
                          }}
                        >
                          #
                        </th>
                        {Array.from({ length: draftColCount }, (_, ci) => (
                          <th
                            key={ci}
                            style={{
                              background: activePreviewCell?.c === ci ? '#bfdbfe' : '#e2e8f0',
                              border: '1px solid #cbd5e1',
                              padding: '4px 6px',
                              cursor: 'pointer',
                              color: '#1e293b',
                              fontWeight: 700,
                              userSelect: 'none',
                            }}
                            title={
                              previewClickMode === 'constant'
                                ? `Click to toggle Constant lock on Column ${formatColLetter(ci)}`
                                : `Click to select/deselect Column ${formatColLetter(ci)}`
                            }
                            onClick={() => handleHeaderColClick(ci)}
                          >
                            {formatColLetter(ci)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {draftRows.map((row, ri) => (
                        <tr key={ri}>
                          <th
                            style={{
                              background: activePreviewCell?.r === ri ? '#bfdbfe' : '#f1f5f9',
                              border: '1px solid #cbd5e1',
                              padding: '4px 5px',
                              cursor: 'pointer',
                              color: '#475569',
                              fontSize: 10.5,
                              userSelect: 'none',
                            }}
                            title={
                              previewClickMode === 'constant'
                                ? `Click to toggle Constant lock on Row ${ri + 1}`
                                : `Click to select/deselect Row ${ri + 1}`
                            }
                            onClick={() => handleHeaderRowClick(ri)}
                          >
                            {ri + 1}
                          </th>
                          {row.map((cell, ci) => {
                            if (cell.mergedInto) return null;
                            const isSel = selectedCoords.has(coordKey(ri, ci));
                            const isAct = activePreviewCell?.r === ri && activePreviewCell?.c === ci;
                            const badge = formatValidationBadge(cell.validation);
                            return (
                              <td
                                key={cell.id || `${ri}_${ci}`}
                                colSpan={cell.colSpan}
                                rowSpan={cell.rowSpan}
                                onClick={() => toggleCellClick(ri, ci)}
                                style={{
                                  border: isAct
                                    ? '2px solid #2563eb'
                                    : isSel
                                    ? '2px solid #0284c7'
                                    : '1px solid #cbd5e1',
                                  padding: '5px 7px',
                                  cursor: 'pointer',
                                  background: isSel
                                    ? '#e0f2fe'
                                    : cell.lockedFixed
                                    ? '#fef9c3'
                                    : '#ffffff',
                                  color: '#0f172a',
                                  verticalAlign: 'top',
                                  minWidth: 72,
                                }}
                                title={`${formatColLetter(ci)}${ri + 1} — Click to ${
                                  previewClickMode === 'constant' ? 'toggle Constant/Variable' : 'select for bulk action'
                                }`}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                                  <span style={{ fontWeight: cell.bold || (activeTargetTable?.hasHeaderRow && ri === 0) ? 700 : 400 }}>
                                    {cell.kind === 'checkbox'
                                      ? cell.checkState === 'checked'
                                        ? '✓'
                                        : cell.checkState === 'crossed'
                                        ? '✗'
                                        : '☐'
                                      : cell.raw || <span style={{ color: '#94a3b8' }}>(empty)</span>}
                                  </span>
                                  <span style={{ display: 'inline-flex', gap: 3, flexShrink: 0 }}>
                                    {cell.lockedFixed && (
                                      <span
                                        style={{
                                          fontSize: 9.5,
                                          background: '#fde047',
                                          color: '#713f12',
                                          padding: '0 4px',
                                          borderRadius: 4,
                                          fontWeight: 700,
                                        }}
                                      >
                                        🔒
                                      </span>
                                    )}
                                    {badge && (
                                      <span
                                        style={{
                                          fontSize: 9.5,
                                          background: '#bbf7d0',
                                          color: '#14532d',
                                          padding: '0 4px',
                                          borderRadius: 4,
                                          fontWeight: 700,
                                        }}
                                      >
                                        {badge}
                                      </span>
                                    )}
                                  </span>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="tool-btn" onClick={() => setViewMode('browse')}>
                  Back to Tiles
                </button>
                <button
                  type="button"
                  className="top-btn primary"
                  disabled={!activeTargetTable}
                  onClick={handleSaveTableTemplate}
                >
                  Save Table Template ({draftStats.fixed} Constant, {draftStats.conditioned} Limits)
                </button>
              </div>
            </div>
          )}

          {viewMode === 'save-report' && (
            <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto', maxHeight: '72vh' }}>
              <div style={{ fontSize: 12.5, background: '#f0fdf4', border: '1px solid #bbf7d0', padding: 10, borderRadius: 6, color: '#166534' }}>
                Save the entire report (cover, headings, tables, formulas, page setup) as a classified template. Choose which sections stay Fixed for future report versions.
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                    Template Name *
                  </label>
                  <input
                    type="text"
                    className="tool-input"
                    style={{ width: '100%', height: 32 }}
                    value={tmplName}
                    onChange={(e) => setTmplName(e.target.value)}
                    placeholder="e.g., Q1 Audit Score Sheet"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                    Template Class / Category *
                  </label>
                  <select
                    className="tool-select"
                    style={{ width: '100%', height: 32 }}
                    value={tmplClass}
                    onChange={(e) => setTmplClass(e.target.value)}
                  >
                    {allClasses.length === 0 ? (
                      <option value="">(Enter new class below)</option>
                    ) : (
                      allClasses.map((cls) => (
                        <option key={cls} value={cls}>
                          {cls}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                    Or Create New Class Name
                  </label>
                  <input
                    type="text"
                    className="tool-input"
                    style={{ width: '100%', height: 32 }}
                    value={customClass}
                    onChange={(e) => setCustomClass(e.target.value)}
                    placeholder="e.g., Lab Compliance v3"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                    Search Tags (comma separated)
                  </label>
                  <input
                    type="text"
                    className="tool-input"
                    style={{ width: '100%', height: 32 }}
                    value={tmplTags}
                    onChange={(e) => setTmplTags(e.target.value)}
                    placeholder="e.g., monthly, audit, billing"
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                  Description
                </label>
                <input
                  type="text"
                  className="tool-input"
                  style={{ width: '100%', height: 32 }}
                  value={tmplDesc}
                  onChange={(e) => setTmplDesc(e.target.value)}
                  placeholder="Optional notes on how to use this template..."
                />
              </div>

              <div>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Lock size={13} /> Select Fixed Blocks (Data Kept Unchanged in Next Version Reports):
                </div>
                <div
                  style={{
                    maxHeight: 220,
                    overflowY: 'auto',
                    border: '1px solid #cbd5e1',
                    borderRadius: 6,
                    padding: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5,
                    background: '#f8fafc',
                  }}
                >
                  {currentDoc.blocks.map((b, idx) => {
                    const label =
                      b.type === 'heading'
                        ? `Heading ${b.level}: ${stripHtmlToText(b.html)}`
                        : b.type === 'table'
                        ? `Table: ${b.caption || `${b.rows.length}×${b.rows[0]?.length ?? 0} Grid`} (headers, formulas & 🔒 fixed cells kept)`
                        : b.type === 'paragraph'
                        ? `Paragraph: ${stripHtmlToText(b.html).slice(0, 60) || '(Empty)'}`
                        : b.type === 'cover'
                        ? `Cover Page: ${b.title}`
                        : `${b.type.toUpperCase()} Block #${idx + 1}`;

                    return (
                      <label
                        key={b.id}
                        style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, cursor: 'pointer' }}
                      >
                        <input
                          type="checkbox"
                          checked={fixedBlockIds.has(b.id)}
                          onChange={(e) => {
                            const next = new Set(fixedBlockIds);
                            if (e.target.checked) next.add(b.id);
                            else next.delete(b.id);
                            setFixedBlockIds(next);
                          }}
                        />
                        <span>{label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="tool-btn" onClick={() => setViewMode('browse')}>
                  Back to Tiles
                </button>
                <button type="button" className="top-btn primary" onClick={handleSaveReportTemplate}>
                  Save Classified Report Template
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              type="button"
              className="tool-btn active"
              style={{ border: '1px solid #93c5fd' }}
              title="Sync library with a Shared LAN / USB folder (Desktop .exe or Chrome/Edge)"
              onClick={async () => {
                try {
                  const res = await syncLibraryWithSharedFolder();
                  setItems(res.items);
                  setManagedClasses(res.classes);
                  setSyncStatusMsg(`Synced with "${res.folderLabel}" (+${res.addedCount} imported).`);
                } catch (err) {
                  setSyncStatusMsg(err instanceof Error ? err.message : 'Folder sync cancelled.');
                }
              }}
            >
              <FolderSync size={13} /> Sync Shared Folder
            </button>
            <button
              type="button"
              className="tool-btn"
              style={{ border: '1px solid #cbd5e1' }}
              title="Export entire template library to share with colleagues / other computers"
              onClick={() => exportTemplateLibraryBundle(items, managedClasses)}
            >
              <Download size={13} /> Export Pack (.rfg-lib.json)
            </button>
            <button
              type="button"
              className="tool-btn"
              style={{ border: '1px solid #cbd5e1' }}
              onClick={() => importInputRef.current?.click()}
            >
              <Upload size={13} /> Import Pack
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".json,.rfg-lib.json"
              hidden
              onChange={handleImportPack}
            />
            {syncStatusMsg && <span style={{ fontSize: 11, color: '#15803d', fontWeight: 600 }}>{syncStatusMsg}</span>}
          </div>
          <button type="button" className="tool-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
