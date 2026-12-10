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
  Table as TableIcon,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { syncLibraryWithSharedFolder } from '../utils/sharedSync';
import type {
  DocBlock,
  ReportDocument,
  SavedTemplateItem,
  TableBlock,
  TemplateItemKind,
} from '../types/document';
import { stripHtmlToText } from '../utils/paginationEngine';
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
      if (b.type === 'heading' || b.type === 'toc' || b.type === 'cover' || b.type === 'signature' || ('lockedFixed' in b && b.lockedFixed)) {
        set.add(b.id);
      }
    }
    return set;
  });

  const importInputRef = useRef<HTMLInputElement>(null);

  const allClasses = managedClasses;

  const activeTargetTable = useMemo(() => {
    if (selectedTableId) {
      const found = docTables.find((t) => t.id === selectedTableId);
      if (found) return found;
    }
    return defaultTargetTable;
  }, [defaultTargetTable, docTables, selectedTableId]);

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

  const handleSaveTableTemplate = () => {
    const targetTable = activeTargetTable;
    if (!targetTable) return;
    const chosenClass = customClass.trim() || tmplClass || managedClasses[0] || 'C32';
    const resolvedHeading = resolveTableMainHeading(currentDoc, targetTable);
    const next = addTemplateToLibrary({
      name: tmplName.trim() || resolvedHeading,
      className: chosenClass,
      kind: 'table',
      description: tmplDesc || `${targetTable.rows.length}×${targetTable.rows[0]?.length ?? 1} reusable table`,
      tags: tmplTags
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      payload: cloneBlockWithFreshIds(targetTable),
    });
    setManagedClasses(loadTemplateClasses());
    setTmplClass(chosenClass);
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
      description: tmplDesc || `Full report template (${currentDoc.blocks.length} blocks, ${fixedBlockIds.size} fixed sections)`,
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
        style={{ width: 780, maxHeight: '90vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <BookMarked size={17} /> Shared Classified Template &amp; Data Library
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className={`tool-btn ${viewMode === 'browse' ? 'active' : ''}`}
              onClick={() => setViewMode('browse')}
            >
              Browse &amp; Search ({items.length})
            </button>
            <button
              type="button"
              className={`tool-btn ${viewMode === 'save-table' ? 'active' : ''}`}
              onClick={() => {
                setTmplName(resolveTableMainHeading(currentDoc, activeTargetTable));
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
            <button type="button" className="tool-btn" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          {/* Managed Template Classes / Categories (+ Add / Remove) */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 6,
              padding: '7px 10px',
              background: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: 6,
            }}
          >
            <span style={{ fontSize: 11.5, fontWeight: 700, color: '#334155' }}>
              Classes:
            </span>
            {allClasses.map((cls) => (
              <span
                key={cls}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  background: selectedClass === cls ? '#dbeafe' : '#ffffff',
                  border: `1px solid ${selectedClass === cls ? '#3b82f6' : '#cbd5e1'}`,
                  color: selectedClass === cls ? '#1e40af' : '#1e293b',
                  borderRadius: 999,
                  padding: '2px 8px',
                  fontSize: 11.5,
                  fontWeight: 600,
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (viewMode === 'browse') {
                      setSelectedClass((prev) => (prev === cls ? 'ALL' : cls));
                    } else {
                      setTmplClass(cls);
                    }
                  }}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'inherit',
                    font: 'inherit',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  {cls}
                </button>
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
                    padding: 0,
                    fontSize: 12,
                    lineHeight: 1,
                    display: 'inline-flex',
                  }}
                >
                  ×
                </button>
              </span>
            ))}
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
              <input
                type="text"
                className="tool-input"
                style={{ width: 120, height: 24, fontSize: 11.5 }}
                placeholder="New class name..."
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
                style={{ height: 24, fontSize: 11 }}
                disabled={!newClassInput.trim()}
                onClick={() => handleAddClass(newClassInput)}
              >
                + Add Class
              </button>
              {allClasses.length === 0 && (
                <button
                  type="button"
                  className="tool-btn"
                  style={{ height: 24, fontSize: 11 }}
                  onClick={() => setManagedClasses(resetTemplateClasses())}
                >
                  Restore Defaults
                </button>
              )}
            </div>
          </div>

          {viewMode === 'browse' && (
            <>
              {/* Search & Classification Filter Bar */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
                  <Search
                    size={14}
                    style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: '#64748b' }}
                  />
                  <input
                    type="text"
                    className="tool-input"
                    style={{ width: '100%', paddingLeft: 28, height: 32 }}
                    placeholder="Search templates, table captions, headings, or cell data..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <select
                  className="tool-select"
                  style={{ height: 32 }}
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                  title="Filter by Template Class"
                >
                  <option value="ALL">All Classes ({allClasses.length})</option>
                  {allClasses.map((cls) => (
                    <option key={cls} value={cls}>
                      Class: {cls}
                    </option>
                  ))}
                </select>
                <select
                  className="tool-select"
                  style={{ height: 32 }}
                  value={kindFilter}
                  onChange={(e) => setKindFilter(e.target.value as 'all' | TemplateItemKind)}
                >
                  <option value="all">All Types</option>
                  <option value="table">Tables Only</option>
                  <option value="report">Full Reports Only</option>
                </select>
              </div>

              {/* Next-Version Options Bar */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: 6,
                  padding: '7px 10px',
                  fontSize: 12,
                  color: '#1e3a8a',
                }}
              >
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={clearVariableOnNewVersion}
                    onChange={(e) => setClearVariableOnNewVersion(e.target.checked)}
                  />
                  Next-Version Mode: Keep Fixed Values, Headings &amp; Formulas (Clear Variable Data)
                </label>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span>Next Version:</span>
                  <input
                    type="text"
                    className="tool-input"
                    style={{ width: 66, height: 24, fontSize: 11.5 }}
                    value={nextVersionTag}
                    onChange={(e) => setNextVersionTag(e.target.value)}
                  />
                </div>
              </div>

              {/* Template Results List */}
              {filteredItems.length === 0 ? (
                <div style={{ padding: 28, textAlign: 'center', color: '#64748b', fontSize: 13 }}>
                  No saved templates match your search/class filter.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {filteredItems.map((it) => {
                    const tbl = it.kind === 'table' ? (it.payload as TableBlock) : null;
                    const rep = it.kind === 'report' ? (it.payload as ReportDocument) : null;

                    return (
                      <div
                        key={it.id}
                        style={{
                          border: '1px solid #cbd5e1',
                          borderRadius: 8,
                          padding: 12,
                          background: '#ffffff',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            {it.kind === 'table' ? (
                              <TableIcon size={15} color="#0f766e" />
                            ) : (
                              <FileText size={15} color="#1e40af" />
                            )}
                            <span style={{ fontWeight: 700, fontSize: 13.5, color: '#0f172a' }}>{it.name}</span>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                background: '#dbeafe',
                                color: '#1e40af',
                                padding: '2px 7px',
                                borderRadius: 999,
                              }}
                            >
                              {it.className}
                            </span>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 600,
                                background: '#f1f5f9',
                                color: '#475569',
                                padding: '2px 7px',
                                borderRadius: 999,
                              }}
                            >
                              {it.kind === 'table'
                                ? `${tbl?.rows.length ?? 0}×${tbl?.rows[0]?.length ?? 0} Table`
                                : `${rep?.blocks.length ?? 0} Blocks (Report)`}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="tool-btn danger"
                            title="Delete Template"
                            onClick={() => setItems(deleteTemplateFromLibrary(it.id))}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>

                        {it.description && (
                          <div style={{ fontSize: 12, color: '#475569' }}>{it.description}</div>
                        )}

                        {tbl && (
                          <div style={{ fontSize: 11, color: '#334155', background: '#f8fafc', padding: '5px 8px', borderRadius: 5, border: '1px solid #e2e8f0' }}>
                            <strong>Columns:</strong>{' '}
                            {tbl.rows[0]?.map((c) => c.raw || 'Col').join(' | ')}
                          </div>
                        )}

                        {rep && (
                          <div style={{ fontSize: 11, color: '#334155', background: '#f8fafc', padding: '5px 8px', borderRadius: 5, border: '1px solid #e2e8f0' }}>
                            <strong>Sections:</strong>{' '}
                            {rep.blocks
                              .filter((b) => b.type === 'heading' || b.type === 'table')
                              .slice(0, 6)
                              .map((b) =>
                                b.type === 'heading'
                                  ? stripHtmlToText(b.html)
                                  : `[Table: ${(b as TableBlock).caption || 'Data'}]`
                              )
                              .join(' · ')}
                          </div>
                        )}

                        <div style={{ display: 'flex', gap: 8, marginTop: 2, flexWrap: 'wrap' }}>
                          {it.kind === 'table' && tbl && (
                            <button
                              type="button"
                              className="top-btn primary"
                              style={{ padding: '4px 10px', fontSize: 12 }}
                              onClick={() => {
                                onInsertBlock(cloneBlockWithFreshIds(tbl));
                                onClose();
                              }}
                            >
                              <Plus size={13} /> Insert Table into Report
                            </button>
                          )}

                          {it.kind === 'report' && (
                            <>
                              <button
                                type="button"
                                className="top-btn primary"
                                style={{ padding: '4px 10px', fontSize: 12 }}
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
                                Create Next Version ({nextVersionTag})
                              </button>
                              <button
                                type="button"
                                className="tool-btn"
                                style={{ border: '1px solid #cbd5e1' }}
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
                                Load Full Report As-Is
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {(viewMode === 'save-table' || viewMode === 'save-report') && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 12.5, background: '#f0fdf4', border: '1px solid #bbf7d0', padding: 10, borderRadius: 6, color: '#166534' }}>
                {viewMode === 'save-table'
                  ? 'Save the selected table structure, column widths, styling, fixed cells, and Excel formulas to the shared searchable library.'
                  : 'Save the entire report (cover, headings, tables, formulas, page setup) as a classified template. Choose which sections stay Fixed for future report versions.'}
              </div>

              {viewMode === 'save-table' && docTables.length > 0 && (
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                    Select Table from Document (auto-fills main heading below)
                  </label>
                  <select
                    className="tool-select"
                    style={{ width: '100%', height: 32 }}
                    value={activeTargetTable?.id ?? ''}
                    onChange={(e) => {
                      const nextIdVal = e.target.value;
                      setSelectedTableId(nextIdVal);
                      const tbl = docTables.find((t) => t.id === nextIdVal) ?? null;
                      setTmplName(resolveTableMainHeading(currentDoc, tbl));
                    }}
                  >
                    {docTables.map((t, idx) => (
                      <option key={t.id} value={t.id}>
                        Table #{idx + 1}: {resolveTableMainHeading(currentDoc, t)} ({t.rows.length}×{t.rows[0]?.length ?? 0})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                    {viewMode === 'save-table'
                      ? 'Table Name (auto-filled from Table Main Heading) *'
                      : 'Template Name *'}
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
                      <option value="">(Add a class above or enter new below)</option>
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

              {viewMode === 'save-report' && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Lock size={13} /> Select Fixed Blocks (Data Kept Unchanged in Next Version Reports):
                  </div>
                  <div
                    style={{
                      maxHeight: 190,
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
                          ? `Table: ${b.caption || `${b.rows.length}×${b.rows[0]?.length ?? 0} Grid`} (headers, formulas & 🔒 fixed cells always kept)`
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
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="tool-btn" onClick={() => setViewMode('browse')}>
                  Back to Browse
                </button>
                <button
                  type="button"
                  className="top-btn primary"
                  onClick={viewMode === 'save-table' ? handleSaveTableTemplate : handleSaveReportTemplate}
                >
                  {viewMode === 'save-table' ? 'Save Table Template' : 'Save Classified Report Template'}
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
