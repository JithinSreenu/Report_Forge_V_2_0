import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Copy,
  Download,
  Eye,
  FileCode2,
  FolderOpen,
  GripVertical,
  HelpCircle,
  LayoutTemplate,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  Redo2,
  ScanText,
  Scissors,
  Search,
  Sun,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import logoSvg from './assets/reportforge-logo.svg';
import { BatchReportModal } from './components/BatchReportModal';
import { BlockRenderer } from './components/BlockRenderer';
import { CombineTablesModal } from './components/CombineTablesModal';
import { CommentsDrawer } from './components/CommentsDrawer';
import { CoverDesignerModal } from './components/CoverDesignerModal';
import { SpellCheckPanel } from './components/SpellCheckPanel';
import { VersionHistoryModal } from './components/VersionHistoryModal';
import { DocumentImportModal } from './components/DocumentImportModal';
import { FormulaBar } from './components/FormulaBar';
import { MenuBar, type TopMenuDefinition } from './components/MenuBar';
import { PrintPreviewModal, type PrintExecutionOptions } from './components/PrintPreviewModal';
import {
  AboutModal,
  CompleteIndexModal,
  FindReplaceModal,
  FormulaHelpModal,
  ShortcutsModal,
  TemplatesModal,
  UnsavedChangesModal,
  WatermarkModal,
} from './components/Modals';
import { RibbonToolbar, type RibbonTab } from './components/RibbonToolbar';
import type { ActiveCellSelection } from './components/TableBlockView';
import { TemplateLibraryModal } from './components/TemplateLibraryModal';
import { createStandardReportDocument, DEFAULT_PAGE_SETUP, DEFAULT_REPORT_SETTINGS } from './data/defaultReport';
import type {
  CheckState,
  CoverBlock,
  DocBlock,
  ParagraphBlock,
  ReportDocument,
  TableBlock,
  TocBlock,
  TocEntry,
  WatermarkConfig,
} from './types/document';
import {
  exportCsvTables,
  exportExcelWorkbook,
  exportMarkdownReport,
  exportNativeRfg,
  exportProjectJson,
  exportStandaloneReportHtml,
  exportWordDocHtml,
} from './utils/exportHelpers';
import { detectAutoRange } from './utils/formulaCatalog';
import { parseRichClipboardBlocks } from './utils/clipboardRichParser';
import { runOfflineOcrDetailed } from './utils/offlineOcr';
import {
  applySuggestionToBlock,
  autoCorrectBlock,
  autoCorrectDocument,
  loadPersonalDictionary,
  scanDocumentSpellingAndGrammar,
  type SpellGrammarIssue,
  type SpellLang,
} from './utils/spellingGrammar';
import {
  computeHeadingNumbers,
  computePageNumberLabel,
  computeTableAndFigureEntries,
  computeTocEntries,
  detectFreeMoveCollisions,
  getPageDimensionsMm,
  getPageGeometryPx,
  getPageGeometryPxForPage,
  getTocEntriesForBlock,
  getTocPhysicalPages,
  paginateBlocks,
  reorderPagesInBlocks,
  shouldRenderHeaderFooterBand,
  stripHtmlToText,
  type BlockMeasurements,
} from './utils/paginationEngine';
import { applyInlineCommand, clearInlineFormatting } from './utils/richText';
import {
  combineTwoTables,
  createCell,
  createRevisionBlock,
  createStampBlock,
  createTableBlock,
  createTextBoxBlock,
  deleteTableColumn,
  deleteTableRow,
  insertTableColumn,
  insertTableRow,
  insertTableRowAtExactFirst,
  mergeTableCells,
  nextId,
  normalizeCellRange,
  splitTableBlockIntoTwo,
  splitTableCell,
  type CellRangeSelection,
} from './utils/tableOps';
import { resetDocumentVariableValues } from './utils/templateLibrary';
import { saveSnapshot } from './utils/versionHistory';
import './App.css';

const STORAGE_KEY = 'reportforge_doc_v1';
const THEME_STORAGE_KEY = 'reportforge_theme_v1';

function loadInitialDocument(): ReportDocument {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ReportDocument;
      if (parsed && Array.isArray(parsed.blocks) && parsed.pageSetup && parsed.defaults) {
        return parsed;
      }
    }
  } catch {
    // fallback to default
  }
  return createStandardReportDocument();
}

export function App() {
  const [history, setHistory] = useState<{
    past: ReportDocument[];
    present: ReportDocument;
    future: ReportDocument[];
  }>(() => ({
    past: [],
    present: loadInitialDocument(),
    future: [],
  }));
  const doc = history.present;
  const past = history.past;
  const future = history.future;
  const [blockClipboard, setBlockClipboard] = useState<DocBlock | null>(null);
  const [activeTab, setActiveTab] = useState<RibbonTab>('home');
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [activeCell, setActiveCell] = useState<ActiveCellSelection | null>(null);
  const [selectedRange, setSelectedRange] = useState<CellRangeSelection | null>(null);
  const [swapPendingCell, setSwapPendingCell] = useState<ActiveCellSelection | null>(null);
  const [formulaDraft, setFormulaDraft] = useState('');
  const [isFormulaFocused, setIsFormulaFocused] = useState(false);

  const [zoom, setZoom] = useState<number>(1);
  const [showSidebar, setShowSidebar] = useState<boolean>(true);
  const [showRibbon, setShowRibbon] = useState<boolean>(true);
  const [showMarginGuides, setShowMarginGuides] = useState<boolean>(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });
  const [saveBadge, setSaveBadge] = useState<string>('Auto-saved');

  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [showWatermarkModal, setShowWatermarkModal] = useState(false);
  const [showFormulaHelp, setShowFormulaHelp] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [showDocImport, setShowDocImport] = useState(false);
  const [externalImportFile, setExternalImportFile] = useState<File | null>(null);
  const [showBatchGenerator, setShowBatchGenerator] = useState(false);
  const [showCompleteIndex, setShowCompleteIndex] = useState(false);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [showCoverDesigner, setShowCoverDesigner] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [showCommentsDrawer, setShowCommentsDrawer] = useState(false);
  const [showSpellCheck, setShowSpellCheck] = useState(false);
  const [combineTablesInitId, setCombineTablesInitId] = useState<string | null>(null);
  const [showCombineTables, setShowCombineTables] = useState(false);
  const [pasteSpecialState, setPasteSpecialState] = useState<{
    blockIds: string[];
    rawHtml: string;
    rawPlain: string;
  } | null>(null);
  const [selectedBlockIds, setSelectedBlockIds] = useState<string[]>([]);
  const [activePrintOpts, setActivePrintOpts] = useState<PrintExecutionOptions | null>(null);
  const [activePhysicalPage, setActivePhysicalPage] = useState<number>(1);
  const [draggingPageNum, setDraggingPageNum] = useState<number | null>(null);
  const [dragOverPageNum, setDragOverPageNum] = useState<number | null>(null);
  const [cleanUpdatedAt, setCleanUpdatedAt] = useState<string>(() => history.present.updatedAt);
  const [pendingDiscardAction, setPendingDiscardAction] = useState<{
    label: string;
    run: () => void;
  } | null>(null);
  const [highlightFixedVar, setHighlightFixedVar] = useState(false);
  const [blockContextMenu, setBlockContextMenu] = useState<{ x: number; y: number; blockId: string } | null>(null);
  const [copiedFormat, setCopiedFormat] = useState<{
    fontFamily?: string;
    fontSize?: number;
    color?: string;
    bgColor?: string;
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    align?: 'left' | 'center' | 'right' | 'justify';
  } | null>(null);
  const blockMenuRef = useRef<HTMLDivElement>(null);
  const [templateLibState, setTemplateLibState] = useState<{
    open: boolean;
    mode: 'browse' | 'save-table' | 'save-report';
    table?: TableBlock | null;
  }>({ open: false, mode: 'browse', table: null });

  const [draggingBlockId, setDraggingBlockId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<{ blockId: string; pos: 'top' | 'bottom' } | null>(null);

  const [measurements, setMeasurements] = useState<BlockMeasurements>({ heights: {}, tables: {} });
  const measureRef = useRef<HTMLDivElement>(null);
  const pagesContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const commitDoc = useCallback((updater: (prev: ReportDocument) => ReportDocument) => {
    setHistory((h) => {
      const next = updater(h.present);
      if (next === h.present) return h;
      return {
        past: [...h.past, h.present],
        present: { ...next, updatedAt: new Date().toISOString() },
        future: [],
      };
    });
  }, []);

  const hasUnsavedChanges = past.length > 0 && doc.updatedAt !== cleanUpdatedAt;

  const replaceDocClean = useCallback((nextDoc: ReportDocument) => {
    const stamped: ReportDocument = {
      ...nextDoc,
      updatedAt: nextDoc.updatedAt || new Date().toISOString(),
    };
    setHistory({ past: [], present: stamped, future: [] });
    setCleanUpdatedAt(stamped.updatedAt);
    setActiveBlockId(null);
    setActiveCell(null);
    setSelectedRange(null);
    setSaveBadge('Ready');
  }, []);

  const handleSaveRfg = useCallback(async (): Promise<boolean> => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
    } catch {
      // Ignore storage restrictions on file://
    }
    if (window.rfgDesktop?.saveFileDialog) {
      const slug =
        (doc.title || 'report')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'report';
      const payload = JSON.stringify(
        {
          format: 'ReportForge',
          version: '2.0',
          savedAt: new Date().toISOString(),
          document: doc,
        },
        null,
        2
      );
      const res = await window.rfgDesktop.saveFileDialog(`${slug}.rfg`, payload);
      if (!res) return false;
    } else {
      exportNativeRfg(doc);
    }
    setCleanUpdatedAt(doc.updatedAt);
    setSaveBadge('Saved .rfg');
    return true;
  }, [doc]);

  const guardUnsavedChanges = useCallback(
    (label: string, run: () => void) => {
      if (!hasUnsavedChanges) {
        run();
        return;
      }
      setPendingDiscardAction({ label, run });
    },
    [hasUnsavedChanges]
  );

  // Sync unsaved state with Electron close guard & Browser beforeunload guard
  useEffect(() => {
    window.rfgDesktop?.setDirtyState?.(hasUnsavedChanges);
    // In Electron, main.cjs handles close confirmation natively with destroy().
    // Attaching beforeunload inside Electron can silently cancel close and freeze the app.
    if (window.rfgDesktop?.isElectron) return;
    if (!hasUnsavedChanges) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedChanges]);

  const handleSaveRfgRef = useRef(handleSaveRfg);
  useEffect(() => {
    handleSaveRfgRef.current = handleSaveRfg;
  }, [handleSaveRfg]);

  // Register Electron close-save listener ONCE with proper unsubscribe cleanup
  // (Prevents listener stacking across edits that caused duplicate save dialogs and crash on Save & Close!)
  useEffect(() => {
    const unsub = window.rfgDesktop?.onSaveBeforeClose?.(async () => {
      try {
        const ok = await handleSaveRfgRef.current();
        if (ok) {
          window.rfgDesktop?.confirmCloseNow?.();
        } else {
          window.rfgDesktop?.cancelClose?.();
        }
      } catch {
        window.rfgDesktop?.cancelClose?.();
      }
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      return {
        past: h.past.slice(0, -1),
        present: previous,
        future: [h.present, ...h.future],
      };
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      return {
        past: [...h.past, h.present],
        present: next,
        future: h.future.slice(1),
      };
    });
  }, []);

  const openAnyExternalFile = useCallback(
    (file: File) => {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.rfg') || lower.endsWith('.json') || lower.endsWith('.rgen.json')) {
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const parsed = JSON.parse(String(reader.result)) as
              | ReportDocument
              | { format?: string; document?: ReportDocument };
            const candidate =
              'document' in parsed && parsed.document ? parsed.document : (parsed as ReportDocument);
            if (candidate && Array.isArray(candidate.blocks)) {
              replaceDocClean(candidate);
            } else {
              window.alert('Invalid .rfg or .rgen.json report file.');
            }
          } catch {
            window.alert('Invalid .rfg or .rgen.json report file.');
          }
        };
        reader.readAsText(file);
        return;
      }
      setExternalImportFile(file);
      setShowDocImport(true);
    },
    [replaceDocClean]
  );

  const openAnyExternalFileRef = useRef(openAnyExternalFile);
  useEffect(() => {
    openAnyExternalFileRef.current = openAnyExternalFile;
  }, [openAnyExternalFile]);

  // Electron OS Open With hooks (.rfg and external PDF/Word/Excel/Image files) — registered once with cleanup
  useEffect(() => {
    const unsub1 = window.rfgDesktop?.onOpenedFile?.(({ content }) => {
      try {
        const parsed = JSON.parse(content) as ReportDocument | { document?: ReportDocument };
        const candidate = 'document' in parsed && parsed.document ? parsed.document : (parsed as ReportDocument);
        if (candidate && Array.isArray(candidate.blocks)) {
          commitDoc(() => candidate);
        }
      } catch {
        // ignore invalid file
      }
    });
    const unsub2 = window.rfgDesktop?.onOpenedExternalFile?.(({ fileName, base64 }) => {
      try {
        const binStr = atob(base64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        const f = new File([bytes], fileName);
        openAnyExternalFileRef.current(f);
      } catch {
        // ignore invalid external payload
      }
    });
    return () => {
      if (typeof unsub1 === 'function') unsub1();
      if (typeof unsub2 === 'function') unsub2();
    };
  }, [commitDoc]);

  // Close universal block right-click context menu on outside click or Escape
  useEffect(() => {
    if (!blockContextMenu) return;
    const onOutside = (e: MouseEvent) => {
      if (blockMenuRef.current && !blockMenuRef.current.contains(e.target as Node)) {
        setBlockContextMenu(null);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBlockContextMenu(null);
    };
    window.addEventListener('mousedown', onOutside, true);
    window.addEventListener('keydown', onEsc, true);
    return () => {
      window.removeEventListener('mousedown', onOutside, true);
      window.removeEventListener('keydown', onEsc, true);
    };
  }, [blockContextMenu]);

  // Auto-save theme preference
  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Auto-save to localStorage
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
        setSaveBadge('Saved locally');
      } catch {
        setSaveBadge('Storage full');
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [doc]);

  const geometry = useMemo(() => getPageGeometryPx(doc.pageSetup), [doc.pageSetup]);

  // Measure blocks cleanly (including Table rows & multi-page TOC Index rows)
  const measureAllBlocks = useCallback(() => {
    const container = measureRef.current;
    if (!container) return;

    const heights: Record<string, number> = {};
    const tables: Record<string, { captionHeight: number; headerHeight: number; rowHeights: number[] }> = {};
    const tocs: Record<string, { titleHeight: number; rowHeights: number[] }> = {};

    const items = container.querySelectorAll<HTMLElement>('[data-measure-block-id]');
    items.forEach((el) => {
      const id = el.dataset.measureBlockId;
      if (!id) return;
      heights[id] = Math.ceil(el.getBoundingClientRect().height);

      const tblWrap = el.querySelector<HTMLElement>('[data-table-block-id]');
      if (tblWrap) {
        const capEl = tblWrap.querySelector<HTMLElement>('[data-table-caption]');
        const captionHeight = capEl ? Math.ceil(capEl.getBoundingClientRect().height) + 6 : 0;
        const rowEls = tblWrap.querySelectorAll<HTMLTableRowElement>('tr[data-table-row-index]');
        const rowHeights: number[] = [];
        rowEls.forEach((tr) => {
          rowHeights.push(Math.ceil(tr.getBoundingClientRect().height));
        });
        const headerHeight = rowHeights[0] ?? 32;
        tables[id] = { captionHeight, headerHeight, rowHeights };
      }

      const tocWrap = el.querySelector<HTMLElement>('[data-toc-block-id]');
      if (tocWrap) {
        const titleEl = tocWrap.querySelector<HTMLElement>('[data-toc-title]');
        const titleHeight = titleEl ? Math.ceil(titleEl.getBoundingClientRect().height) + 10 : 36;
        const rowEls = tocWrap.querySelectorAll<HTMLElement>('[data-toc-entry-index]');
        const rowHeights: number[] = [];
        rowEls.forEach((rowEl) => {
          rowHeights.push(Math.ceil(rowEl.getBoundingClientRect().height) + 2);
        });
        tocs[id] = { titleHeight, rowHeights };
      }
    });

    setMeasurements((prev) => {
      const prevKeys = Object.keys(prev.heights);
      const nextKeys = Object.keys(heights);
      if (prevKeys.length !== nextKeys.length) return { heights, tables, tocs };
      for (let i = 0; i < nextKeys.length; i++) {
        const k = nextKeys[i];
        if (prev.heights[k] !== heights[k]) return { heights, tables, tocs };
        const pt = prev.tables[k];
        const nt = tables[k];
        if (Boolean(pt) !== Boolean(nt)) return { heights, tables, tocs };
        if (pt && nt) {
          if (
            pt.captionHeight !== nt.captionHeight ||
            pt.headerHeight !== nt.headerHeight ||
            pt.rowHeights.length !== nt.rowHeights.length
          ) {
            return { heights, tables, tocs };
          }
          for (let r = 0; r < nt.rowHeights.length; r++) {
            if (pt.rowHeights[r] !== nt.rowHeights[r]) return { heights, tables, tocs };
          }
        }
        const ptoc = prev.tocs?.[k];
        const ntoc = tocs[k];
        if (Boolean(ptoc) !== Boolean(ntoc)) return { heights, tables, tocs };
        if (ptoc && ntoc) {
          if (ptoc.titleHeight !== ntoc.titleHeight || ptoc.rowHeights.length !== ntoc.rowHeights.length) {
            return { heights, tables, tocs };
          }
          for (let r = 0; r < ntoc.rowHeights.length; r++) {
            if (ptoc.rowHeights[r] !== ntoc.rowHeights[r]) return { heights, tables, tocs };
          }
        }
      }
      return prev;
    });
  }, []);

  useLayoutEffect(() => {
    measureAllBlocks();
  }, [doc.blocks, doc.defaults, geometry.contentWidthPx, measureAllBlocks]);

  useEffect(() => {
    const container = measureRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      measureAllBlocks();
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [measureAllBlocks]);

  const pages = useMemo(
    () =>
      paginateBlocks(doc.blocks, measurements, (pg) =>
        getPageGeometryPxForPage(doc.pageSetup, pg).contentHeightPx
      ),
    [doc.blocks, doc.pageSetup, measurements]
  );

  const effectiveActivePage = useMemo(() => {
    if (activeBlockId) {
      const pg = pages.find((p) => p.slices.some((s) => s.blockId === activeBlockId));
      if (pg) return pg.physicalPage;
    }
    return Math.max(1, Math.min(activePhysicalPage, pages.length));
  }, [activeBlockId, activePhysicalPage, pages]);

  const tocPhysicalPages = useMemo(
    () => getTocPhysicalPages(pages, doc.blocks),
    [doc.blocks, pages]
  );

  const listOfTablesEntries = useMemo(
    () => computeTableAndFigureEntries('tables', doc.blocks, pages, doc.pageSetup.pageNumbers, tocPhysicalPages),
    [doc.blocks, doc.pageSetup.pageNumbers, pages, tocPhysicalPages]
  );

  const listOfFiguresEntries = useMemo(
    () => computeTableAndFigureEntries('figures', doc.blocks, pages, doc.pageSetup.pageNumbers, tocPhysicalPages),
    [doc.blocks, doc.pageSetup.pageNumbers, pages, tocPhysicalPages]
  );

  // Automatic periodic crash-recovery snapshot (every 2 minutes when edits exist)
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const timer = window.setInterval(() => {
      saveSnapshot(doc, `Auto-Backup (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`, 'auto');
    }, 120000);
    return () => window.clearInterval(timer);
  }, [doc, hasUnsavedChanges]);

  const headingNumbers = useMemo(
    () => computeHeadingNumbers(doc.blocks, doc.defaults.autoNumberHeadings),
    [doc.blocks, doc.defaults.autoNumberHeadings]
  );

  const resolvedTocMap = useMemo(() => {
    const map: Record<string, TocEntry[]> = {};
    for (const b of doc.blocks) {
      if (b.type === 'toc') {
        map[b.id] = getTocEntriesForBlock(
          b as TocBlock,
          doc.blocks,
          pages,
          doc.defaults,
          doc.pageSetup.pageNumbers,
          tocPhysicalPages
        );
      }
    }
    return map;
  }, [doc.blocks, doc.defaults, doc.pageSetup.pageNumbers, pages, tocPhysicalPages]);

  const tocEntries = useMemo(() => {
    const firstToc = doc.blocks.find((b) => b.type === 'toc');
    if (firstToc && resolvedTocMap[firstToc.id]) {
      return resolvedTocMap[firstToc.id];
    }
    return computeTocEntries(
      doc.blocks,
      pages,
      doc.defaults,
      doc.pageSetup.pageNumbers,
      3,
      tocPhysicalPages
    );
  }, [doc.blocks, doc.defaults, doc.pageSetup.pageNumbers, pages, resolvedTocMap, tocPhysicalPages]);

  const paragraphNumbers = useMemo(() => {
    const map: Record<string, number> = {};
    let counter = 0;
    for (const b of doc.blocks) {
      if (b.type === 'paragraph' && b.listType === 'numbered') {
        counter += 1;
        map[b.id] = counter;
      } else if (b.type !== 'paragraph' || b.listType !== 'numbered') {
        counter = 0;
      }
    }
    return map;
  }, [doc.blocks]);

  const activeBlock = useMemo(
    () => doc.blocks.find((b) => b.id === activeBlockId) ?? null,
    [activeBlockId, doc.blocks]
  );

  const allTables = useMemo(
    () => doc.blocks.filter((b): b is TableBlock => b.type === 'table'),
    [doc.blocks]
  );

  const freeMoveWarnings = useMemo(
    () => detectFreeMoveCollisions(doc.blocks, doc.pageSetup.headerFooter, geometry),
    [doc.blocks, doc.pageSetup.headerFooter, geometry]
  );

  const activeTable = useMemo(() => {
    if (activeBlock?.type === 'table') return activeBlock as TableBlock;
    if (activeCell) {
      return (doc.blocks.find((b) => b.id === activeCell.blockId && b.type === 'table') as TableBlock) ?? null;
    }
    return null;
  }, [activeBlock, activeCell, doc.blocks]);

  const updateBlock = useCallback(
    (next: DocBlock) => {
      commitDoc((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) => (b.id === next.id ? next : b)),
      }));
    },
    [commitDoc]
  );

  const insertBlockAfterActive = useCallback(
    (newBlock: DocBlock) => {
      commitDoc((prev) => {
        const idx = activeBlockId ? prev.blocks.findIndex((b) => b.id === activeBlockId) : -1;
        const copy = [...prev.blocks];
        if (idx >= 0) copy.splice(idx + 1, 0, newBlock);
        else copy.push(newBlock);
        return { ...prev, blocks: copy };
      });
      setActiveBlockId(newBlock.id);
      if (newBlock.type === 'table') {
        setActiveCell({ blockId: newBlock.id, row: 0, col: 0 });
        setActiveTab('table');
      }
    },
    [activeBlockId, commitDoc]
  );

  const addParagraphAfter = useCallback(
    (blockId: string, initialHtml = '') => {
      const source = doc.blocks.find((b) => b.id === blockId);
      const listType = source?.type === 'paragraph' ? source.listType : 'none';
      const newPara: ParagraphBlock = {
        id: nextId('p'),
        type: 'paragraph',
        html: initialHtml,
        align: 'left',
        listType,
        indent: source?.type === 'paragraph' ? source.indent : 0,
      };
      commitDoc((prev) => {
        const idx = prev.blocks.findIndex((b) => b.id === blockId);
        const copy = [...prev.blocks];
        copy.splice(idx >= 0 ? idx + 1 : copy.length, 0, newPara);
        return { ...prev, blocks: copy };
      });
      setActiveBlockId(newPara.id);
      setTimeout(() => {
        const el = document.querySelector<HTMLElement>(`[data-block-id="${newPara.id}"]`);
        el?.focus();
      }, 20);
    },
    [commitDoc, doc.blocks]
  );

  const insertBlockRelative = useCallback(
    (anchorBlockId: string | null, placement: 'before' | 'after', newBlock: DocBlock) => {
      commitDoc((prev) => {
        const copy = [...prev.blocks];
        if (!anchorBlockId) {
          copy.push(newBlock);
        } else {
          const idx = copy.findIndex((b) => b.id === anchorBlockId);
          if (idx < 0) copy.push(newBlock);
          else copy.splice(placement === 'before' ? idx : idx + 1, 0, newBlock);
        }
        return { ...prev, blocks: copy };
      });
      setActiveBlockId(newBlock.id);
      if (newBlock.type === 'table') {
        setActiveCell({ blockId: newBlock.id, row: 0, col: 0 });
        setActiveTab('table');
      } else if (newBlock.type === 'paragraph' || newBlock.type === 'heading') {
        setTimeout(() => {
          const el = document.querySelector<HTMLElement>(`[data-block-id="${newBlock.id}"]`);
          el?.focus();
        }, 25);
      }
    },
    [commitDoc]
  );

  const splitParagraph = useCallback(
    (blockId: string, beforeHtml: string, afterHtml: string) => {
      const source = doc.blocks.find((b) => b.id === blockId);
      const listType = source?.type === 'paragraph' ? source.listType : 'none';
      const newPara: ParagraphBlock = {
        id: nextId('p'),
        type: 'paragraph',
        html: afterHtml,
        align: source?.type === 'paragraph' ? source.align : 'left',
        fontFamily: source?.type === 'paragraph' ? source.fontFamily : undefined,
        fontSize: source?.type === 'paragraph' ? source.fontSize : undefined,
        color: source?.type === 'paragraph' ? source.color : undefined,
        lineHeight: source?.type === 'paragraph' ? source.lineHeight : undefined,
        listType,
        indent: source?.type === 'paragraph' ? source.indent : 0,
      };
      commitDoc((prev) => {
        const idx = prev.blocks.findIndex((b) => b.id === blockId);
        if (idx < 0) return prev;
        const copy = [...prev.blocks];
        const curr = copy[idx];
        if (curr.type === 'paragraph') {
          copy[idx] = { ...curr, html: beforeHtml };
        }
        copy.splice(idx + 1, 0, newPara);
        return { ...prev, blocks: copy };
      });
      setActiveBlockId(newPara.id);
      setTimeout(() => {
        const el = document.querySelector<HTMLElement>(`[data-block-id="${newPara.id}"]`);
        el?.focus();
      }, 20);
    },
    [commitDoc, doc.blocks]
  );

  const backspaceEmptyBlock = useCallback(
    (blockId: string) => {
      const idx = doc.blocks.findIndex((b) => b.id === blockId);
      if (idx <= 0 || doc.blocks.length <= 1) return;
      const prevBlock = doc.blocks[idx - 1];
      commitDoc((prev) => ({
        ...prev,
        blocks: prev.blocks.filter((b) => b.id !== blockId),
      }));
      setActiveBlockId(prevBlock.id);
      setTimeout(() => {
        const el = document.querySelector<HTMLElement>(`[data-block-id="${prevBlock.id}"]`);
        if (el) {
          el.focus();
          const range = document.createRange();
          range.selectNodeContents(el);
          range.collapse(false);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
        }
      }, 20);
    },
    [commitDoc, doc.blocks]
  );

  const reorderBlock = useCallback(
    (sourceId: string, targetId: string, pos: 'top' | 'bottom') => {
      if (sourceId === targetId) return;
      commitDoc((prev) => {
        const srcIdx = prev.blocks.findIndex((b) => b.id === sourceId);
        if (srcIdx < 0) return prev;
        const copy = [...prev.blocks];
        const [moved] = copy.splice(srcIdx, 1);
        const tgtIdx = copy.findIndex((b) => b.id === targetId);
        if (tgtIdx < 0) {
          copy.push(moved);
        } else {
          copy.splice(pos === 'top' ? tgtIdx : tgtIdx + 1, 0, moved);
        }
        return { ...prev, blocks: copy };
      });
      setActiveBlockId(sourceId);
    },
    [commitDoc]
  );

  const moveBlock = (blockId: string, dir: -1 | 1) => {
    commitDoc((prev) => {
      const idx = prev.blocks.findIndex((b) => b.id === blockId);
      if (idx < 0) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.blocks.length) return prev;
      const copy = [...prev.blocks];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return { ...prev, blocks: copy };
    });
  };

  const deleteBlock = useCallback(
    (blockId: string) => {
      commitDoc((prev) => {
        if (prev.blocks.length <= 1) return prev;
        return { ...prev, blocks: prev.blocks.filter((b) => b.id !== blockId) };
      });
      setActiveBlockId((curr) => (curr === blockId ? null : curr));
      setActiveCell((curr) => (curr?.blockId === blockId ? null : curr));
    },
    [commitDoc]
  );

  const copyBlock = useCallback(
    (blockId: string) => {
      const blk = doc.blocks.find((b) => b.id === blockId);
      if (!blk) return;
      const clone = structuredClone(blk);
      setBlockClipboard(clone);
    },
    [doc.blocks]
  );

  const cutBlock = useCallback(
    (blockId: string) => {
      const blk = doc.blocks.find((b) => b.id === blockId);
      if (!blk || doc.blocks.length <= 1) return;
      setBlockClipboard(structuredClone(blk));
      deleteBlock(blockId);
    },
    [deleteBlock, doc.blocks]
  );

  const pasteBlockRelative = useCallback(
    (anchorBlockId: string | null, placement: 'before' | 'after' = 'after') => {
      if (!blockClipboard) return;
      const clone = structuredClone(blockClipboard);
      clone.id = nextId(clone.type);
      if ('freePosition' in clone) {
        clone.freePosition = false;
        clone.offsetX = 0;
        clone.offsetY = 0;
      }
      insertBlockRelative(anchorBlockId, placement, clone);
    },
    [blockClipboard, insertBlockRelative]
  );

  const moveBlockToPhysicalPage = useCallback(
    (blockId: string, targetPhysicalPage: number, clientY?: number) => {
      const targetPageObj = pages.find((p) => p.physicalPage === targetPhysicalPage);
      if (!targetPageObj) return;
      commitDoc((prev) => {
        const srcIdx = prev.blocks.findIndex((b) => b.id === blockId);
        if (srcIdx < 0) return prev;
        const copy = [...prev.blocks];
        const [rawMoved] = copy.splice(srcIdx, 1);
        const moved: DocBlock =
          'offsetX' in rawMoved ? { ...rawMoved, offsetX: 0, offsetY: 0 } : rawMoved;

        const remainingIdsOnTarget = targetPageObj.slices
          .map((s) => s.blockId)
          .filter((id) => id !== blockId);

        if (remainingIdsOnTarget.length > 0) {
          let insertIdx = copy.findIndex((b) => b.id === remainingIdsOnTarget[remainingIdsOnTarget.length - 1]);
          if (clientY !== undefined) {
            for (const candId of remainingIdsOnTarget) {
              const el = document.querySelector<HTMLElement>(`[data-wrap-block-id="${candId}"]`);
              if (el) {
                const rect = el.getBoundingClientRect();
                if (clientY < rect.top + rect.height / 2) {
                  const foundIdx = copy.findIndex((b) => b.id === candId);
                  if (foundIdx >= 0) {
                    copy.splice(foundIdx, 0, moved);
                    return { ...prev, blocks: copy };
                  }
                }
              }
            }
          }
          if (insertIdx >= 0) {
            copy.splice(insertIdx + 1, 0, moved);
            return { ...prev, blocks: copy };
          }
        }

        // Empty page or boundary page: find blocks belonging to next page
        const nextPageObj = pages.find((p) => p.physicalPage > targetPhysicalPage && p.slices.length > 0);
        if (nextPageObj) {
          const nextFirstId = nextPageObj.slices[0].blockId;
          const nextIdx = copy.findIndex((b) => b.id === nextFirstId);
          if (nextIdx >= 0) {
            copy.splice(nextIdx, 0, moved);
            return { ...prev, blocks: copy };
          }
        }
        copy.push(moved);
        return { ...prev, blocks: copy };
      });
      setActiveBlockId(blockId);
    },
    [commitDoc, pages]
  );

  const transferBlockToPageAtPoint = useCallback(
    (blockId: string, clientX: number, clientY: number): boolean => {
      const currentPageObj = pages.find((p) => p.slices.some((s) => s.blockId === blockId));
      const pageEls = document.querySelectorAll<HTMLElement>('.report-page[data-physical-page]');
      for (const pageEl of pageEls) {
        const rect = pageEl.getBoundingClientRect();
        if (
          clientX >= rect.left &&
          clientX <= rect.right &&
          clientY >= rect.top &&
          clientY <= rect.bottom
        ) {
          const targetPage = Number(pageEl.dataset.physicalPage);
          if (Number.isFinite(targetPage) && targetPage !== currentPageObj?.physicalPage) {
            moveBlockToPhysicalPage(blockId, targetPage, clientY);
            return true;
          }
          return false;
        }
      }
      return false;
    },
    [moveBlockToPhysicalPage, pages]
  );

  const jumpToBlock = (blockId: string) => {
    const el = document.querySelector<HTMLElement>(`[data-wrap-block-id="${blockId}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setActiveBlockId(blockId);
  };

  const jumpToPage = (physicalPage: number) => {
    const el = document.querySelector<HTMLElement>(`[data-physical-page="${physicalPage}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleFindReplace = (findText: string, replaceText: string, replaceAll: boolean): number => {
    let totalCount = 0;
    const escaped = findText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, replaceAll ? 'g' : '');

    commitDoc((prev) => {
      let stopped = false;
      const nextBlocks = prev.blocks.map((block) => {
        if (!replaceAll && stopped) return block;
        if (block.type === 'paragraph' || block.type === 'heading' || block.type === 'callout') {
          const matches = block.html.match(new RegExp(escaped, 'g'));
          if (matches && matches.length > 0) {
            totalCount += replaceAll ? matches.length : 1;
            if (!replaceAll) stopped = true;
            return { ...block, html: block.html.replace(regex, replaceText) };
          }
        } else if (block.type === 'table') {
          let changed = false;
          const nextRows = block.rows.map((row) =>
            row.map((cell) => {
              if (!replaceAll && stopped) return cell;
              if (cell.kind === 'text' && !cell.raw.startsWith('=') && cell.raw.includes(findText)) {
                const m = cell.raw.match(new RegExp(escaped, 'g'));
                totalCount += replaceAll ? (m?.length ?? 1) : 1;
                if (!replaceAll) stopped = true;
                changed = true;
                return { ...cell, raw: cell.raw.replace(regex, replaceText) };
              }
              return cell;
            })
          );
          if (changed) return { ...block, rows: nextRows };
        }
        return block;
      });
      return { ...prev, blocks: nextBlocks };
    });
    return totalCount;
  };

  // Global MS Office, Universal Delete, Block Copy/Cut/Paste & Unlimited Undo/Redo Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ae = document.activeElement as HTMLElement | null;
      const inModal = Boolean(ae?.closest('.modal-backdrop'));
      if (inModal) return;

      const mod = e.ctrlKey || e.metaKey;

      // Escape clears multi-block selection cleanly
      if (e.key === 'Escape' && selectedBlockIds.length > 0) {
        e.preventDefault();
        setSelectedBlockIds([]);
        return;
      }

      // Universal keyboard Delete / Backspace for selected block(s) / object
      if (!mod && !e.altKey && (e.key === 'Delete' || e.key === 'Backspace')) {
        const isNativeTextField =
          ae instanceof HTMLInputElement ||
          ae instanceof HTMLTextAreaElement ||
          ae instanceof HTMLSelectElement ||
          Boolean(ae?.isContentEditable);
        const inTableCell = Boolean(ae?.closest('td.report-cell, th.report-cell'));
        if (!isNativeTextField && !inTableCell) {
          if (selectedBlockIds.length > 0) {
            e.preventDefault();
            const killSet = new Set(selectedBlockIds);
            commitDoc((prev) => {
              const kept = prev.blocks.filter((b) => !killSet.has(b.id));
              return {
                ...prev,
                blocks:
                  kept.length > 0
                    ? kept
                    : [{ id: nextId('p'), type: 'paragraph', html: '', align: 'left', listType: 'none', indent: 0 }],
              };
            });
            setSelectedBlockIds([]);
            setActiveBlockId(null);
            return;
          }
          if (activeBlockId) {
            e.preventDefault();
            deleteBlock(activeBlockId);
            return;
          }
        }
      }

      if (!mod) return;

      const key = e.key.toLowerCase();

      // Software-style Ctrl+A: never select chrome/sidebar like a raw webpage!
      if (key === 'a' && !e.shiftKey && !e.altKey) {
        const isInputField = ae instanceof HTMLInputElement || ae instanceof HTMLTextAreaElement;
        if (isInputField) return; // native select-all inside single field
        if (ae?.isContentEditable) return; // native select-all inside that single text block/textbox
        if (activeTable && activeCell && activeCell.blockId === activeTable.id) {
          const allSelected =
            selectedRange &&
            selectedRange.blockId === activeTable.id &&
            selectedRange.startRow === 0 &&
            selectedRange.startCol === 0 &&
            selectedRange.endRow === activeTable.rows.length - 1 &&
            selectedRange.endCol === (activeTable.rows[0]?.length ?? 1) - 1;
          if (!allSelected) {
            e.preventDefault();
            window.getSelection()?.removeAllRanges();
            setSelectedRange({
              blockId: activeTable.id,
              startRow: 0,
              startCol: 0,
              endRow: activeTable.rows.length - 1,
              endCol: Math.max(0, (activeTable.rows[0]?.length ?? 1) - 1),
            });
            return;
          }
        }
        e.preventDefault();
        window.getSelection()?.removeAllRanges();
        setSelectedBlockIds(doc.blocks.map((b) => b.id));
        return;
      }

      // Ctrl+Delete deletes the entire active block even when inside a cell or text field
      if (e.key === 'Delete' && activeBlockId) {
        e.preventDefault();
        deleteBlock(activeBlockId);
        return;
      }

      // Save / Print / Find
      if (key === 's') {
        e.preventDefault();
        void handleSaveRfg();
        return;
      }
      if (key === 'p') {
        e.preventDefault();
        if (e.shiftKey) {
          setShowPrintPreview(true);
        } else {
          window.print();
        }
        return;
      }
      if (key === 'f' || key === 'h') {
        e.preventDefault();
        setShowFindReplace(true);
        return;
      }

      // Unlimited Doc-Level Undo / Redo across ALL blocks, tables, and text boxes
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
        return;
      }

      // Universal Block Copy / Cut / Paste: Ctrl+Alt+C/X/V OR Ctrl+C/X/V when not selecting text/cell
      const isTextEditorActive =
        ae instanceof HTMLInputElement ||
        ae instanceof HTMLTextAreaElement ||
        Boolean(ae?.isContentEditable) ||
        Boolean(ae?.closest('td.report-cell, th.report-cell'));
      const hasInlineSelection = Boolean(window.getSelection()?.toString());

      if (e.altKey && !e.shiftKey && key === 'c' && activeBlockId) {
        e.preventDefault();
        copyBlock(activeBlockId);
        return;
      }
      if (e.altKey && !e.shiftKey && key === 'x' && activeBlockId) {
        e.preventDefault();
        cutBlock(activeBlockId);
        return;
      }
      if (e.altKey && !e.shiftKey && key === 'v' && blockClipboard) {
        e.preventDefault();
        pasteBlockRelative(activeBlockId, 'after');
        return;
      }

      if (!e.altKey && !e.shiftKey && !isTextEditorActive && !hasInlineSelection) {
        if (key === 'c' && activeBlockId) {
          e.preventDefault();
          copyBlock(activeBlockId);
          return;
        }
        if (key === 'x' && activeBlockId) {
          e.preventDefault();
          cutBlock(activeBlockId);
          return;
        }
        if (key === 'v' && blockClipboard) {
          e.preventDefault();
          pasteBlockRelative(activeBlockId, 'after');
          return;
        }
      }

      // Page Break: Ctrl+Enter (let Shift+Enter inside cell/textarea pass cleanly!)
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        insertBlockAfterActive({ id: nextId('pb'), type: 'pagebreak' });
        return;
      }

      // Inline MS Office formatting (works on TextBoxes, Headings, Paragraphs, Callouts, and Table Cells!)
      if (key === 'b' || key === 'i' || key === 'u') {
        if (activeTable && activeCell && activeCell.blockId === activeTable.id && !(ae?.isContentEditable)) {
          e.preventDefault();
          const norm =
            selectedRange && selectedRange.blockId === activeTable.id
              ? normalizeCellRange(selectedRange)
              : { rMin: activeCell.row, rMax: activeCell.row, cMin: activeCell.col, cMax: activeCell.col };
          const cur = activeTable.rows[activeCell.row]?.[activeCell.col];
          if (cur) {
            const patch =
              key === 'b'
                ? { bold: !cur.bold }
                : key === 'i'
                ? { italic: !cur.italic }
                : { underline: !cur.underline };
            const nextRows = activeTable.rows.map((r, ri) =>
              ri >= norm.rMin && ri <= norm.rMax
                ? r.map((c, ci) => (ci >= norm.cMin && ci <= norm.cMax && !c.mergedInto ? { ...c, ...patch } : c))
                : r
            );
            updateBlock({ ...activeTable, rows: nextRows });
          }
          return;
        }
        e.preventDefault();
        applyInlineCommand(key === 'b' ? 'bold' : key === 'i' ? 'italic' : 'underline');
        return;
      }
      if (e.shiftKey && key === 'x') {
        e.preventDefault();
        applyInlineCommand('strikeThrough');
        return;
      }
      if (key === 'k') {
        e.preventDefault();
        const url = window.prompt('Enter hyperlink URL:', 'https://');
        if (url) applyInlineCommand('createLink', url);
        return;
      }

      // Alignment shortcuts: Ctrl+L, Ctrl+E, Ctrl+R, Ctrl+J (works on TextBox, Table cells, Heading, Paragraph, Callout, Image, Stamp)
      if (['l', 'e', 'r', 'j'].includes(key) && !e.shiftKey && !e.altKey) {
        const align = key === 'l' ? 'left' : key === 'e' ? 'center' : key === 'r' ? 'right' : 'justify';
        if (activeTable && activeCell && activeCell.blockId === activeTable.id) {
          e.preventDefault();
          const cellAlign: 'left' | 'center' | 'right' = align === 'justify' ? 'left' : align;
          const norm =
            selectedRange && selectedRange.blockId === activeTable.id
              ? normalizeCellRange(selectedRange)
              : { rMin: activeCell.row, rMax: activeCell.row, cMin: activeCell.col, cMax: activeCell.col };
          const nextRows = activeTable.rows.map((r, ri) =>
            ri >= norm.rMin && ri <= norm.rMax
              ? r.map((c, ci) =>
                  ci >= norm.cMin && ci <= norm.cMax && !c.mergedInto ? { ...c, align: cellAlign } : c
                )
              : r
          );
          updateBlock({ ...activeTable, rows: nextRows });
          return;
        }
        if (
          activeBlock &&
          (activeBlock.type === 'paragraph' ||
            activeBlock.type === 'heading' ||
            activeBlock.type === 'textbox')
        ) {
          e.preventDefault();
          updateBlock({ ...activeBlock, align });
          return;
        }
        if (activeBlock && (activeBlock.type === 'image' || activeBlock.type === 'stamp')) {
          e.preventDefault();
          const boxAlign: 'left' | 'center' | 'right' = align === 'justify' ? 'center' : align;
          updateBlock({ ...activeBlock, align: boxAlign });
          return;
        }
        return;
      }

      // Bullet list: Ctrl+Shift+L
      if (e.shiftKey && key === 'l') {
        if (activeBlock?.type === 'paragraph') {
          e.preventDefault();
          updateBlock({
            ...activeBlock,
            listType: activeBlock.listType === 'bullet' ? 'none' : 'bullet',
          });
        }
        return;
      }

      // Heading shortcuts: Ctrl+Alt+1 / 2 / 3 / 0 and Ctrl+Shift+N
      if (e.altKey && ['1', '2', '3', '0'].includes(key)) {
        if (activeBlock && (activeBlock.type === 'paragraph' || activeBlock.type === 'heading')) {
          e.preventDefault();
          if (key === '0') {
            updateBlock({
              id: activeBlock.id,
              type: 'paragraph',
              html: activeBlock.html,
              align: activeBlock.align,
              listType: 'none',
              indent: 0,
            });
          } else {
            updateBlock({
              id: activeBlock.id,
              type: 'heading',
              level: Number(key) as 1 | 2 | 3,
              html: activeBlock.html,
              align: activeBlock.align,
            });
          }
        }
        return;
      }

      if (e.shiftKey && key === 'n') {
        if (activeBlock && (activeBlock.type === 'paragraph' || activeBlock.type === 'heading')) {
          e.preventDefault();
          updateBlock({
            id: activeBlock.id,
            type: 'paragraph',
            html: activeBlock.html,
            align: 'left',
            listType: 'none',
            indent: 0,
          });
        }
        return;
      }

      // Line spacing: Ctrl+1, Ctrl+2, Ctrl+5
      if (!e.altKey && !e.shiftKey && ['1', '2', '5'].includes(key)) {
        if (activeBlock?.type === 'paragraph') {
          e.preventDefault();
          const lh = key === '1' ? 1.0 : key === '2' ? 2.0 : 1.5;
          updateBlock({ ...activeBlock, lineHeight: lh });
        }
        return;
      }

      // Font size step: Ctrl+] / Ctrl+[ (Paragraph, Heading, TextBox, Table cells)
      if (e.key === ']' || e.key === '[') {
        if (activeTable && activeCell && activeCell.blockId === activeTable.id) {
          e.preventDefault();
          const norm =
            selectedRange && selectedRange.blockId === activeTable.id
              ? normalizeCellRange(selectedRange)
              : { rMin: activeCell.row, rMax: activeCell.row, cMin: activeCell.col, cMax: activeCell.col };
          const curFs = activeTable.rows[activeCell.row]?.[activeCell.col]?.fontSize ?? doc.defaults.baseFontSize;
          const nextFs = e.key === ']' ? Math.min(48, curFs + 1) : Math.max(7, curFs - 1);
          const nextRows = activeTable.rows.map((r, ri) =>
            ri >= norm.rMin && ri <= norm.rMax
              ? r.map((c, ci) =>
                  ci >= norm.cMin && ci <= norm.cMax && !c.mergedInto ? { ...c, fontSize: nextFs } : c
                )
              : r
          );
          updateBlock({ ...activeTable, rows: nextRows });
          return;
        }
        if (
          activeBlock &&
          (activeBlock.type === 'paragraph' ||
            activeBlock.type === 'heading' ||
            activeBlock.type === 'textbox')
        ) {
          e.preventDefault();
          const curr = activeBlock.fontSize ?? doc.defaults.baseFontSize;
          const next = e.key === ']' ? Math.min(48, curr + 1) : Math.max(7, curr - 1);
          updateBlock({ ...activeBlock, fontSize: next });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeBlock,
    activeBlockId,
    activeCell,
    activeTable,
    blockClipboard,
    commitDoc,
    copyBlock,
    cutBlock,
    deleteBlock,
    doc,
    handleRedo,
    handleSaveRfg,
    handleUndo,
    insertBlockAfterActive,
    pasteBlockRelative,
    selectedBlockIds,
    selectedRange,
    updateBlock,
  ]);

  // Stats for bottom status bar
  const proofIssueCount = useMemo(() => {
    const lang = (doc.defaults.spellLang ?? 'en-US') as SpellLang;
    const ignored = new Set(loadPersonalDictionary());
    return scanDocumentSpellingAndGrammar(doc, lang, ignored).length;
  }, [doc]);

  const stats = useMemo(() => {
    let words = 0;
    let tables = 0;
    let checked = 0;
    let crossed = 0;
    for (const b of doc.blocks) {
      if (b.type === 'paragraph' || b.type === 'heading' || b.type === 'callout') {
        const txt = stripHtmlToText(b.html);
        if (txt) words += txt.split(/\s+/).length;
      } else if (b.type === 'table') {
        tables += 1;
        for (const row of b.rows) {
          for (const cell of row) {
            if (cell.kind === 'checkbox') {
              if (cell.checkState === 'checked') checked++;
              if (cell.checkState === 'crossed') crossed++;
            } else if (cell.raw) {
              words += cell.raw.split(/\s+/).length;
            }
          }
        }
      } else if (b.type === 'checklist') {
        for (const it of b.items) {
          if (it.state === 'checked') checked++;
          if (it.state === 'crossed') crossed++;
          words += it.text.split(/\s+/).filter(Boolean).length;
        }
      }
    }
    return { words, tables, checked, crossed };
  }, [doc.blocks]);

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    openAnyExternalFile(file);
    e.target.value = '';
  };

  const triggerOpenExternalFile = async () => {
    if (window.rfgDesktop?.openExternalFileDialog) {
      const res = await window.rfgDesktop.openExternalFileDialog();
      if (res) {
        const lower = res.fileName.toLowerCase();
        const binStr = atob(res.base64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        const fileObj = new File([bytes], res.fileName);
        if (lower.endsWith('.rfg') || lower.endsWith('.json') || lower.endsWith('.rgen.json')) {
          openAnyExternalFile(fileObj);
        } else {
          setExternalImportFile(fileObj);
          setShowDocImport(true);
        }
      }
      return;
    }
    fileInputRef.current?.click();
  };

  const toggleBlockInManualIndex = useCallback(
    (blockId: string) => {
      const tocBlk = doc.blocks.find((b) => b.type === 'toc') as TocBlock | undefined;
      if (!tocBlk) {
        commitDoc((prev) => {
          const newToc: TocBlock = {
            id: nextId('toc'),
            type: 'toc',
            title: 'Table of Contents (Index)',
            maxLevel: 3,
            showPageNumbers: true,
            dotLeader: true,
            autoUpdate: false,
            locked: false,
            manualBlockIds: [blockId],
          };
          const coverIdx = prev.blocks.findIndex((b) => b.type === 'cover');
          const copy = [...prev.blocks];
          copy.splice(coverIdx >= 0 ? coverIdx + 1 : 0, 0, newToc);
          return { ...prev, blocks: copy };
        });
        return;
      }
      if (tocBlk.locked) {
        window.alert('Index page is locked. Unlock the Index block first to add or remove items.');
        return;
      }
      const curList =
        tocBlk.autoUpdate === false
          ? tocBlk.manualBlockIds ?? []
          : tocEntries.map((ent) => ent.blockId);
      const exists = curList.includes(blockId);
      const nextList = exists ? curList.filter((id) => id !== blockId) : [...curList, blockId];
      updateBlock({
        ...tocBlk,
        autoUpdate: false,
        manualBlockIds: nextList,
      });
    },
    [commitDoc, doc.blocks, tocEntries, updateBlock]
  );

  const finalizeDocumentWithIndex = useCallback(
    (opts: { afterPage: number; autoUpdate: boolean; excludePageNumber: boolean; title: string }) => {
      saveSnapshot(doc, 'Before Complete & Index', 'milestone');
      const tocBlkId = nextId('toc');
      commitDoc((prev) => {
        const cleanBlocks: DocBlock[] = prev.blocks
          .filter((b) => b.type !== 'toc')
          .filter((b, idx, arr) => !(b.type === 'pagebreak' && idx > 0 && arr[idx - 1].type === 'pagebreak'));

        const newToc: TocBlock = {
          id: tocBlkId,
          type: 'toc',
          title: opts.title || 'Table of Contents (Index)',
          maxLevel: 3,
          showPageNumbers: true,
          dotLeader: true,
          autoUpdate: opts.autoUpdate,
          locked: false,
        };

        let nextBlocks: DocBlock[] = [...cleanBlocks];
        if (opts.afterPage <= 0) {
          const suffixPb: DocBlock[] =
            nextBlocks[0]?.type !== 'pagebreak' ? [{ id: nextId('pb'), type: 'pagebreak' }] : [];
          nextBlocks = [newToc, ...suffixPb, ...nextBlocks];
        } else {
          const prePages = paginateBlocks(cleanBlocks, measurements, (pg) =>
            getPageGeometryPxForPage(prev.pageSetup, pg).contentHeightPx
          );
          const clampedPage = Math.min(opts.afterPage, prePages.length);
          const targetPage = prePages.find((p) => p.physicalPage === clampedPage);
          const lastSliceId = targetPage?.slices[targetPage.slices.length - 1]?.blockId;
          const anchorIdx = lastSliceId ? nextBlocks.findIndex((b) => b.id === lastSliceId) : -1;
          const insertIdx = anchorIdx >= 0 ? anchorIdx + 1 : nextBlocks.length;
          const prefixPb: DocBlock[] =
            insertIdx > 0 && nextBlocks[insertIdx - 1]?.type !== 'pagebreak'
              ? [{ id: nextId('pb'), type: 'pagebreak' }]
              : [];
          const suffixPb: DocBlock[] =
            insertIdx < nextBlocks.length && nextBlocks[insertIdx]?.type !== 'pagebreak'
              ? [{ id: nextId('pb'), type: 'pagebreak' }]
              : [];
          nextBlocks.splice(insertIdx, 0, ...prefixPb, newToc, ...suffixPb);
        }

        // Collapse duplicate adjacent pagebreaks cleanly
        nextBlocks = nextBlocks.filter(
          (b, idx, arr) => !(b.type === 'pagebreak' && idx > 0 && arr[idx - 1].type === 'pagebreak')
        );

        return {
          ...prev,
          indexAfterPage: opts.afterPage,
          pageSetup: {
            ...prev.pageSetup,
            pageNumbers: {
              ...prev.pageSetup.pageNumbers,
              excludeIndexPages: opts.excludePageNumber,
            },
          },
          blocks: nextBlocks,
        };
      });
      setActiveBlockId(tocBlkId);
    },
    [commitDoc, doc, measurements]
  );

  const handleSplitTableIntoTwoParts = useCallback(
    (tableId: string, splitAtRowIndex: number) => {
      let secondId: string | null = null;
      commitDoc((prev) => {
        const idx = prev.blocks.findIndex((b) => b.id === tableId && b.type === 'table');
        if (idx < 0) return prev;
        const tbl = prev.blocks[idx] as TableBlock;
        const parts = splitTableBlockIntoTwo(tbl, splitAtRowIndex);
        if (!parts) return prev;
        const [part1, part2] = parts;
        secondId = part2.id;
        const copy = [...prev.blocks];
        copy.splice(idx, 1, part1, { id: nextId('pb'), type: 'pagebreak' }, part2);
        return { ...prev, blocks: copy };
      });
      if (secondId) setActiveBlockId(secondId);
    },
    [commitDoc]
  );

  const handleFlipSinglePageOrientation = useCallback(
    (physicalPage: number) => {
      commitDoc((prev) => {
        const curOverrides = { ...(prev.pageSetup.pageOrientationOverrides ?? {}) };
        const current = curOverrides[physicalPage] ?? prev.pageSetup.orientation;
        const flipped = current === 'portrait' ? 'landscape' : 'portrait';
        if (flipped === prev.pageSetup.orientation) {
          delete curOverrides[physicalPage];
        } else {
          curOverrides[physicalPage] = flipped;
        }
        return {
          ...prev,
          pageSetup: {
            ...prev.pageSetup,
            pageOrientationOverrides: curOverrides,
          },
        };
      });
    },
    [commitDoc]
  );

  const handleReorderPages = useCallback(
    (sourcePage: number, targetPage: number) => {
      if (sourcePage === targetPage) return;
      commitDoc((prev) => ({
        ...prev,
        blocks: reorderPagesInBlocks(prev.blocks, pages, sourcePage, targetPage, () => nextId('pb')),
      }));
    },
    [commitDoc, pages]
  );

  const executePrintWithOptions = useCallback(
    async (opts: PrintExecutionOptions, directPdf?: boolean) => {
      setActivePrintOpts(opts);
      // Allow React to apply print filter classes before invoking Chromium/Electron print
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      const cleanup = () => {
        setActivePrintOpts(null);
        window.removeEventListener('afterprint', cleanup);
      };
      if (directPdf && window.rfgDesktop?.savePdfDirect) {
        const slug =
          (doc.title || 'report')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'report';
        try {
          await window.rfgDesktop.savePdfDirect(`${slug}.pdf`);
        } finally {
          cleanup();
        }
        return;
      }
      window.addEventListener('afterprint', cleanup);
      window.print();
      window.setTimeout(cleanup, 1200);
    },
    [doc.title]
  );

  const captureFormatFromActive = useCallback(() => {
    if (copiedFormat) {
      setCopiedFormat(null);
      return;
    }
    if (activeTable && activeCell && activeCell.blockId === activeTable.id) {
      const c = activeTable.rows[activeCell.row]?.[activeCell.col];
      if (c) {
        setCopiedFormat({
          fontFamily: c.fontFamily,
          fontSize: c.fontSize ?? doc.defaults.tableBodyFontSize,
          color: c.color,
          bgColor: c.bgColor,
          bold: c.bold,
          italic: c.italic,
          underline: c.underline,
          align: c.align,
        });
      }
      return;
    }
    if (activeBlock && (activeBlock.type === 'paragraph' || activeBlock.type === 'heading')) {
      setCopiedFormat({
        fontFamily: activeBlock.fontFamily,
        fontSize: activeBlock.fontSize ?? doc.defaults.baseFontSize,
        color: activeBlock.color,
        align: activeBlock.align,
      });
    } else if (activeBlock?.type === 'textbox') {
      setCopiedFormat({
        fontFamily: activeBlock.fontFamily,
        fontSize: activeBlock.fontSize ?? doc.defaults.baseFontSize,
        color: activeBlock.textColor,
        bgColor: activeBlock.bgColor,
        align: activeBlock.align,
      });
    }
  }, [activeBlock, activeCell, activeTable, copiedFormat, doc.defaults.baseFontSize, doc.defaults.tableBodyFontSize]);

  const applyCopiedFormatToBlock = useCallback(
    (blockId: string) => {
      if (!copiedFormat) return;
      const target = doc.blocks.find((b) => b.id === blockId);
      if (!target) return;
      if (target.type === 'paragraph' || target.type === 'heading') {
        updateBlock({
          ...target,
          fontFamily: copiedFormat.fontFamily ?? target.fontFamily,
          fontSize: copiedFormat.fontSize ?? target.fontSize,
          color: copiedFormat.color ?? target.color,
          align: copiedFormat.align ?? target.align,
        });
      } else if (target.type === 'textbox') {
        updateBlock({
          ...target,
          fontFamily: copiedFormat.fontFamily ?? target.fontFamily,
          fontSize: copiedFormat.fontSize ?? target.fontSize,
          textColor: copiedFormat.color ?? target.textColor,
          bgColor: copiedFormat.bgColor ?? target.bgColor,
          align: copiedFormat.align ?? target.align,
        });
      }
      setCopiedFormat(null);
    },
    [copiedFormat, doc.blocks, updateBlock]
  );

  const activeWatermark: WatermarkConfig =
    doc.pageSetup.watermark ?? DEFAULT_PAGE_SETUP.watermark!;

  const updateWatermark = (nextWm: WatermarkConfig) => {
    commitDoc((prev) => ({
      ...prev,
      pageSetup: { ...prev.pageSetup, watermark: nextWm },
    }));
  };

  const menus: TopMenuDefinition[] = [
    {
      id: 'file',
      label: 'File',
      items: [
        {
          label: 'New Standard Report',
          onClick: () =>
            guardUnsavedChanges('create a New Standard Report', () => {
              replaceDocClean(createStandardReportDocument());
            }),
        },
        {
          label: 'New from Templates...',
          onClick: () => setShowTemplates(true),
        },
        {
          label: 'Version History & Auto-Backups...',
          onClick: () => setShowVersionHistory(true),
        },
        {
          label: 'Classified Template Library (Tables & Reports)...',
          onClick: () => setTemplateLibState({ open: true, mode: 'browse', table: null }),
        },
        {
          label: 'Save Complete Report as Next-Version Template...',
          onClick: () => setTemplateLibState({ open: true, mode: 'save-report', table: null }),
        },
        {
          label: 'Open / Open With External File (.rfg, PDF, Word, Excel, Image)...',
          onClick: () => {
            void triggerOpenExternalFile();
          },
        },
        {
          label: 'Upload & Convert Document / Offline OCR...',
          onClick: () => setShowDocImport(true),
        },
        {
          label: 'Batch Generate Reports (Excel / CSV)...',
          onClick: () => setShowBatchGenerator(true),
        },
        {
          label: 'Reset Only Variable Data (Keep Fixed & Formulas)',
          onClick: () => commitDoc((prev) => resetDocumentVariableValues(prev)),
        },
        { divider: true, label: '' },
        {
          label: 'Save ReportForge (.rfg)',
          shortcut: 'Ctrl+S',
          onClick: () => {
            void handleSaveRfg();
          },
        },
        {
          label: 'Save Raw JSON (.rgen.json)',
          onClick: () => exportProjectJson(doc),
        },
        {
          label: 'Export As',
          submenu: [
            { label: 'PDF / Print (1:1 Alignment)', shortcut: 'Ctrl+P', onClick: () => window.print() },
            { label: 'Microsoft Word (.doc)', onClick: () => exportWordDocHtml(doc, pagesContainerRef.current) },
            { label: 'Microsoft Excel Workbook (.xls)', onClick: () => exportExcelWorkbook(doc) },
            { label: 'CSV Spreadsheet (.csv)', onClick: () => exportCsvTables(doc) },
            { label: 'Standalone Web Report (.html)', onClick: () => exportStandaloneReportHtml(doc, pagesContainerRef.current) },
            { label: 'Markdown Document (.md)', onClick: () => exportMarkdownReport(doc) },
          ],
        },
        { divider: true, label: '' },
        {
          label: 'Page Setup & Numbering',
          onClick: () => {
            setShowRibbon(true);
            setActiveTab('page');
          },
        },
        {
          label: 'Watermark Settings...',
          onClick: () => setShowWatermarkModal(true),
        },
        {
          label: 'Print Preview...',
          shortcut: 'Ctrl+Shift+P',
          onClick: () => setShowPrintPreview(true),
        },
        {
          label: 'Print / Save PDF',
          shortcut: 'Ctrl+P',
          onClick: () => window.print(),
        },
      ],
    },
    {
      id: 'edit',
      label: 'Edit',
      items: [
        { label: 'Undo (Unlimited)', shortcut: 'Ctrl+Z', disabled: past.length === 0, onClick: handleUndo },
        { label: 'Redo (Unlimited)', shortcut: 'Ctrl+Y', disabled: future.length === 0, onClick: handleRedo },
        { divider: true, label: '' },
        {
          label: 'Copy Active Block',
          shortcut: 'Ctrl+Alt+C',
          disabled: !activeBlockId,
          onClick: () => activeBlockId && copyBlock(activeBlockId),
        },
        {
          label: 'Cut Active Block',
          shortcut: 'Ctrl+Alt+X',
          disabled: !activeBlockId || doc.blocks.length <= 1,
          onClick: () => activeBlockId && cutBlock(activeBlockId),
        },
        {
          label: 'Paste Block Here',
          shortcut: 'Ctrl+Alt+V',
          disabled: !blockClipboard,
          onClick: () => pasteBlockRelative(activeBlockId, 'after'),
        },
        {
          label: 'Delete Active Block',
          shortcut: 'Delete',
          disabled: !activeBlockId || doc.blocks.length <= 1,
          onClick: () => activeBlockId && deleteBlock(activeBlockId),
        },
        { divider: true, label: '' },
        { label: 'Find & Replace...', shortcut: 'Ctrl+F', onClick: () => setShowFindReplace(true) },
        { divider: true, label: '' },
        { label: 'Bold', shortcut: 'Ctrl+B', onClick: () => applyInlineCommand('bold') },
        { label: 'Italic', shortcut: 'Ctrl+I', onClick: () => applyInlineCommand('italic') },
        { label: 'Underline', shortcut: 'Ctrl+U', onClick: () => applyInlineCommand('underline') },
        { label: 'Clear Inline Formatting', onClick: clearInlineFormatting },
      ],
    },
    {
      id: 'page',
      label: 'Page',
      items: [
        {
          label: 'Insert Page Break',
          shortcut: 'Ctrl+Enter',
          onClick: () => insertBlockAfterActive({ id: nextId('pb'), type: 'pagebreak' }),
        },
        {
          label: 'Complete & Insert Index Page...',
          onClick: () => setShowCompleteIndex(true),
        },
        {
          label: 'Insert Blank Page',
          onClick: () => {
            const pbId = nextId('pb');
            const pId = nextId('p');
            commitDoc((prev) => {
              const idx = activeBlockId ? prev.blocks.findIndex((b) => b.id === activeBlockId) : prev.blocks.length - 1;
              const copy = [...prev.blocks];
              copy.splice(
                idx >= 0 ? idx + 1 : copy.length,
                0,
                { id: pbId, type: 'pagebreak' },
                { id: pId, type: 'paragraph', html: '', align: 'left', listType: 'none', indent: 0 }
              );
              return { ...prev, blocks: copy };
            });
            setActiveBlockId(pId);
          },
        },
        { divider: true, label: '' },
        {
          label: 'Move Active Block to Previous Page',
          disabled: !activeBlockId,
          onClick: () => {
            if (!activeBlockId) return;
            const cur = pages.find((p) => p.slices.some((s) => s.blockId === activeBlockId));
            if (cur && cur.physicalPage > 1) {
              moveBlockToPhysicalPage(activeBlockId, cur.physicalPage - 1);
            }
          },
        },
        {
          label: 'Move Active Block to Next Page',
          disabled: !activeBlockId,
          onClick: () => {
            if (!activeBlockId) return;
            const cur = pages.find((p) => p.slices.some((s) => s.blockId === activeBlockId));
            if (cur) {
              if (cur.physicalPage < pages.length) {
                moveBlockToPhysicalPage(activeBlockId, cur.physicalPage + 1);
              } else {
                // Insert a page break right before the active block so it moves onto a new next page
                commitDoc((prev) => {
                  const idx = prev.blocks.findIndex((b) => b.id === activeBlockId);
                  if (idx < 0) return prev;
                  const copy = [...prev.blocks];
                  copy.splice(idx, 0, { id: nextId('pb'), type: 'pagebreak' });
                  return { ...prev, blocks: copy };
                });
              }
            }
          },
        },
        { divider: true, label: '' },
        {
          label: 'Page Size',
          submenu: (['A4', 'Letter', 'Legal', 'A5'] as const).map((sz) => ({
            label: sz,
            checked: doc.pageSetup.size === sz,
            onClick: () => commitDoc((p) => ({ ...p, pageSetup: { ...p.pageSetup, size: sz } })),
          })),
        },
        {
          label: 'Orientation',
          submenu: [
            {
              label: 'Portrait',
              checked: doc.pageSetup.orientation === 'portrait',
              onClick: () => commitDoc((p) => ({ ...p, pageSetup: { ...p.pageSetup, orientation: 'portrait' } })),
            },
            {
              label: 'Landscape',
              checked: doc.pageSetup.orientation === 'landscape',
              onClick: () => commitDoc((p) => ({ ...p, pageSetup: { ...p.pageSetup, orientation: 'landscape' } })),
            },
          ],
        },
        {
          label: 'Margins Presets',
          submenu: [
            {
              label: 'Standard (18mm)',
              onClick: () =>
                commitDoc((p) => ({
                  ...p,
                  pageSetup: { ...p.pageSetup, margins: { top: 18, right: 18, bottom: 18, left: 18 } },
                })),
            },
            {
              label: 'Narrow (12mm)',
              onClick: () =>
                commitDoc((p) => ({
                  ...p,
                  pageSetup: { ...p.pageSetup, margins: { top: 12, right: 12, bottom: 12, left: 12 } },
                })),
            },
            {
              label: 'Wide (25mm)',
              onClick: () =>
                commitDoc((p) => ({
                  ...p,
                  pageSetup: { ...p.pageSetup, margins: { top: 25, right: 25, bottom: 25, left: 25 } },
                })),
            },
          ],
        },
        { divider: true, label: '' },
        {
          label: 'Page Numbering & Header/Footer Range...',
          onClick: () => {
            setShowRibbon(true);
            setActiveTab('page');
          },
        },
        {
          label: 'Reset Header / Footer / Page # Offsets',
          onClick: () =>
            commitDoc((prev) => ({
              ...prev,
              pageSetup: {
                ...prev.pageSetup,
                headerFooter: {
                  ...prev.pageSetup.headerFooter,
                  headerBoxPos: null,
                  footerBoxPos: null,
                },
                pageNumbers: {
                  ...prev.pageSetup.pageNumbers,
                  pageNumberBoxPos: null,
                },
              },
            })),
        },
        { label: 'Watermark Settings...', onClick: () => setShowWatermarkModal(true) },
        {
          label: 'Show Page Margin Guides',
          checked: showMarginGuides,
          onClick: () => setShowMarginGuides((g) => !g),
        },
      ],
    },
    {
      id: 'view',
      label: 'View',
      items: [
        { label: 'Dark Mode', checked: darkMode, onClick: () => setDarkMode((d) => !d) },
        { label: 'Automatic Index Sidebar', checked: showSidebar, onClick: () => setShowSidebar((s) => !s) },
        { label: 'Show Ribbon Toolbar', checked: showRibbon, onClick: () => setShowRibbon((r) => !r) },
        { label: 'Page Margin Guides', checked: showMarginGuides, onClick: () => setShowMarginGuides((g) => !g) },
        { label: 'Highlight Fixed / Formula / Variable Cells', checked: highlightFixedVar, onClick: () => setHighlightFixedVar((h) => !h) },
        { divider: true, label: '' },
        { label: 'Zoom In', onClick: () => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2)))) },
        { label: 'Zoom Out', onClick: () => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(2)))) },
        { label: 'Reset Zoom (100%)', onClick: () => setZoom(1) },
      ],
    },
    {
      id: 'insert',
      label: 'Insert',
      items: [
        {
          label: 'Cover Page Designer (8 Presets)...',
          onClick: () => setShowCoverDesigner(true),
        },
        { divider: true, label: '' },
        {
          label: 'Paragraph',
          onClick: () =>
            insertBlockAfterActive({
              id: nextId('p'),
              type: 'paragraph',
              html: '',
              align: 'left',
              listType: 'none',
              indent: 0,
            }),
        },
        {
          label: 'Heading 1',
          shortcut: 'Ctrl+Alt+1',
          onClick: () =>
            insertBlockAfterActive({
              id: nextId('h'),
              type: 'heading',
              level: 1,
              html: 'New Section Heading',
              align: 'left',
            }),
        },
        {
          label: 'Heading 2',
          shortcut: 'Ctrl+Alt+2',
          onClick: () =>
            insertBlockAfterActive({
              id: nextId('h'),
              type: 'heading',
              level: 2,
              html: 'Subsection Heading',
              align: 'left',
            }),
        },
        { divider: true, label: '' },
        { label: 'Resizable Text Box', onClick: () => insertBlockAfterActive(createTextBoxBlock()) },
        { label: 'Official Stamp / Seal', onClick: () => insertBlockAfterActive(createStampBlock('VERIFIED')) },
        { label: 'Document Revision Control Table', onClick: () => insertBlockAfterActive(createRevisionBlock()) },
        {
          label: 'Combine Two Tables...',
          disabled: allTables.length < 2,
          onClick: () => {
            setCombineTablesInitId(activeTable?.id ?? null);
            setShowCombineTables(true);
          },
        },
        { label: 'Saved Table / Template Library...', onClick: () => setTemplateLibState({ open: true, mode: 'browse', table: null }) },
        { label: 'Standard 4×4 Table', onClick: () => insertBlockAfterActive(createTableBlock(4, 4)) },
        {
          label: 'QA Checkbox Table (✓/✗)',
          onClick: () =>
            insertBlockAfterActive(
              createTableBlock(5, 4, {
                caption: 'Verification Checklist Table',
                headers: ['Item', 'Specification', 'Status (✓/✗)', 'Remarks'],
                checkboxCols: [2],
              })
            ),
        },
        {
          label: 'Checklist Block (✓/✗)',
          onClick: () =>
            insertBlockAfterActive({
              id: nextId('chk'),
              type: 'checklist',
              title: 'Verification Checklist',
              items: [
                { id: nextId('ci'), state: 'checked', text: 'Passed item' },
                { id: nextId('ci'), state: 'unchecked', text: 'Pending item' },
              ],
            }),
        },
        { divider: true, label: '' },
        {
          label: 'Automatic Index (TOC)',
          onClick: () =>
            insertBlockAfterActive({
              id: nextId('toc'),
              type: 'toc',
              title: 'Table of Contents (Automatic Index)',
              maxLevel: 3,
              showPageNumbers: true,
              dotLeader: true,
            }),
        },
        {
          label: 'List of Tables (Auto-Numbered)',
          onClick: () =>
            insertBlockAfterActive({
              id: nextId('lot'),
              type: 'list-items',
              kind: 'tables',
              title: 'List of Tables',
              showPageNumbers: true,
              dotLeader: true,
            }),
        },
        {
          label: 'List of Figures & Charts',
          onClick: () =>
            insertBlockAfterActive({
              id: nextId('lof'),
              type: 'list-items',
              kind: 'figures',
              title: 'List of Figures',
              showPageNumbers: true,
              dotLeader: true,
            }),
        },
        {
          label: 'Live SVG Chart (Bar / Line / Pie)',
          onClick: () =>
            insertBlockAfterActive({
              id: nextId('chr'),
              type: 'chart',
              title: 'Data Summary Chart',
              chartKind: 'bar',
              sourceTableId: allTables[0]?.id ?? '',
              labelCol: 0,
              valueCols: [1],
              heightPx: 240,
              palette: 'corporate',
              showValues: true,
              showLegend: true,
              align: 'center',
            }),
        },
        {
          label: 'QR Code / Barcode (Offline)',
          onClick: () =>
            insertBlockAfterActive({
              id: nextId('qr'),
              type: 'qr',
              mode: 'qr',
              value: doc.title || 'REPORTFORGE-DOC',
              caption: 'Scan to verify Document ID',
              sizePx: 112,
              color: '#0f172a',
              bgColor: '#ffffff',
              align: 'center',
              autoFromDoc: true,
            }),
        },
        {
          label: 'Watermark (Text / Image)...',
          onClick: () => setShowWatermarkModal(true),
        },
        {
          label: 'Upload Document / Image (OCR)...',
          onClick: () => setShowDocImport(true),
        },
        {
          label: 'Manual Page Break',
          shortcut: 'Ctrl+Enter',
          onClick: () => insertBlockAfterActive({ id: nextId('pb'), type: 'pagebreak' }),
        },
      ],
    },
    {
      id: 'table',
      label: 'Table',
      items: [
        {
          label: 'Insert Row First (Top)',
          disabled: !activeTable,
          onClick: () => activeTable && updateBlock(insertTableRowAtExactFirst(activeTable)),
        },
        {
          label: 'Insert Row Above',
          disabled: !activeTable,
          onClick: () => activeTable && updateBlock(insertTableRow(activeTable, 'above', activeCell?.row ?? 1)),
        },
        {
          label: 'Insert Row Below',
          disabled: !activeTable,
          onClick: () =>
            activeTable &&
            updateBlock(insertTableRow(activeTable, 'below', activeCell?.row ?? activeTable.rows.length - 1)),
        },
        {
          label: 'Insert Row Last (Bottom)',
          disabled: !activeTable,
          onClick: () => activeTable && updateBlock(insertTableRow(activeTable, 'last', 0)),
        },
        { divider: true, label: '' },
        {
          label: 'Insert Column First',
          disabled: !activeTable,
          onClick: () => activeTable && updateBlock(insertTableColumn(activeTable, 'first', 0)),
        },
        {
          label: 'Insert Column Left',
          disabled: !activeTable,
          onClick: () => activeTable && updateBlock(insertTableColumn(activeTable, 'left', activeCell?.col ?? 0)),
        },
        {
          label: 'Insert Column Right',
          disabled: !activeTable,
          onClick: () => activeTable && updateBlock(insertTableColumn(activeTable, 'right', activeCell?.col ?? 0)),
        },
        {
          label: 'Insert Column Last',
          disabled: !activeTable,
          onClick: () => activeTable && updateBlock(insertTableColumn(activeTable, 'last', 0)),
        },
        {
          label: 'Insert Checkbox Column (✓/✗)',
          disabled: !activeTable,
          onClick: () =>
            activeTable && updateBlock(insertTableColumn(activeTable, 'right', activeCell?.col ?? 0, 'checkbox')),
        },
        { divider: true, label: '' },
        {
          label: 'AutoSum (Σ) Selected Cell',
          disabled: !activeTable || !activeCell,
          onClick: () => {
            if (!activeTable || !activeCell) return;
            const autoRange = detectAutoRange(activeTable.rows, activeCell.row, activeCell.col);
            const raw = autoRange ? `=SUM(${autoRange})` : '=SUM(';
            const nextRows = activeTable.rows.map((r, ri) =>
              ri === activeCell.row
                ? r.map((c, ci) => (ci === activeCell.col ? { ...c, kind: 'text' as const, raw } : c))
                : r
            );
            updateBlock({ ...activeTable, rows: nextRows });
            setFormulaDraft(raw);
          },
        },
        {
          label: 'Merge Drag-Selected Cells',
          disabled:
            !activeTable ||
            !selectedRange ||
            selectedRange.blockId !== activeTable.id ||
            (selectedRange.startRow === selectedRange.endRow && selectedRange.startCol === selectedRange.endCol),
          onClick: () =>
            activeTable &&
            selectedRange &&
            selectedRange.blockId === activeTable.id &&
            updateBlock(mergeTableCells(activeTable, selectedRange)),
        },
        {
          label: 'Split / Unmerge Selected Cell',
          disabled: !activeTable || !activeCell,
          onClick: () =>
            activeTable &&
            activeCell &&
            updateBlock(splitTableCell(activeTable, activeCell.row, activeCell.col)),
        },
        {
          label: 'Toggle Text Wrap in Selected Cell(s)',
          disabled: !activeTable || !activeCell,
          onClick: () => {
            if (!activeTable || !activeCell) return;
            const norm =
              selectedRange && selectedRange.blockId === activeTable.id
                ? normalizeCellRange(selectedRange)
                : { rMin: activeCell.row, rMax: activeCell.row, cMin: activeCell.col, cMax: activeCell.col };
            const cur = activeTable.rows[activeCell.row]?.[activeCell.col]?.wrapText !== false;
            const nextRows = activeTable.rows.map((r, ri) =>
              ri >= norm.rMin && ri <= norm.rMax
                ? r.map((c, ci) => (ci >= norm.cMin && ci <= norm.cMax ? { ...c, wrapText: !cur } : c))
                : r
            );
            updateBlock({ ...activeTable, rows: nextRows });
          },
        },
        {
          label: 'Save Active Table to Template Library...',
          disabled: !activeTable,
          onClick: () => activeTable && setTemplateLibState({ open: true, mode: 'save-table', table: activeTable }),
        },
        { divider: true, label: '' },
        {
          label: 'Delete Selected Row',
          disabled: !activeTable || activeTable.rows.length <= 1,
          onClick: () =>
            activeTable && updateBlock(deleteTableRow(activeTable, activeCell?.row ?? activeTable.rows.length - 1)),
        },
        {
          label: 'Delete Selected Column',
          disabled: !activeTable || (activeTable.rows[0]?.length ?? 0) <= 1,
          onClick: () =>
            activeTable &&
            updateBlock(deleteTableColumn(activeTable, activeCell?.col ?? (activeTable.rows[0]?.length ?? 1) - 1)),
        },
      ],
    },
    {
      id: 'window',
      label: 'Window',
      items: [
        { label: 'Focus Mode (Hide Ribbon & Sidebar)', checked: !showRibbon && !showSidebar, onClick: () => {
          const enterFocus = showRibbon || showSidebar;
          setShowRibbon(!enterFocus);
          setShowSidebar(!enterFocus);
        } },
        { label: 'Reset Workspace Layout', onClick: () => { setShowRibbon(true); setShowSidebar(true); setZoom(1); } },
        { divider: true, label: '' },
        { label: 'Jump to Page 1', onClick: () => jumpToPage(1) },
        { label: 'Jump to Last Page', onClick: () => jumpToPage(pages.length) },
      ],
    },
    {
      id: 'help',
      label: 'Help',
      items: [
        { label: 'MS Office & Universal Shortcuts', onClick: () => setShowShortcuts(true) },
        { label: 'Excel Formula Reference Guide', onClick: () => setShowFormulaHelp(true) },
        { divider: true, label: '' },
        { label: 'About ReportForge Studio', onClick: () => setShowAbout(true) },
      ],
    },
  ];

  const handleInsertFormulaRefFromCanvas = (refStr: string): boolean => {
    if (!isFormulaFocused || !activeTable || !activeCell) return false;
    const next = `${formulaDraft}${refStr}`;
    setFormulaDraft(next);
    const nextRows = activeTable.rows.map((row, ri) =>
      ri === activeCell.row
        ? row.map((cell, ci) => (ci === activeCell.col ? { ...cell, raw: next } : cell))
        : row
    );
    updateBlock({ ...activeTable, rows: nextRows });
    return true;
  };

  const pageNumRangeText = doc.pageSetup.pageNumbers.enabled
    ? `Pg ${doc.pageSetup.pageNumbers.startFromPage} → ${
        doc.pageSetup.pageNumbers.endAtPage ? `Pg ${doc.pageSetup.pageNumbers.endAtPage}` : `End (${pages.length})`
      }`
    : 'Page # Off';

  const selectedCellRaw =
    activeTable && activeCell && activeCell.blockId === activeTable.id
      ? activeTable.rows[activeCell.row]?.[activeCell.col]?.raw ?? ''
      : '';

  return (
    <div
      className={[
        'app-shell',
        darkMode ? 'theme-dark' : '',
        activePrintOpts?.hideWatermark ? 'print-hide-wm' : '',
        activePrintOpts?.hideHeaderFooter ? 'print-hide-hf' : '',
        activePrintOpts?.hidePageNumbers ? 'print-hide-pn' : '',
        activePrintOpts?.grayscale ? 'print-grayscale' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Dynamic Print @page CSS matching mixed Portrait & Landscape page sizes & orientations */}
      <style>
        {(() => {
          const port = getPageDimensionsMm(doc.pageSetup.size, 'portrait', doc.pageSetup.customSizeMm);
          const land = getPageDimensionsMm(doc.pageSetup.size, 'landscape', doc.pageSetup.customSizeMm);
          return `@media print {
            @page { margin: 0; }
            @page rfg_portrait { size: ${port.widthMm}mm ${port.heightMm}mm; margin: 0; }
            @page rfg_landscape { size: ${land.widthMm}mm ${land.heightMm}mm; margin: 0; }
          }`;
        })()}
      </style>

      {/* Top Application Bar */}
      <header className="top-bar no-print">
        <div className="top-bar-left">
          <div className="brand-badge">
            <img src={logoSvg} alt="ReportForge Logo" style={{ width: 22, height: 22, borderRadius: 5 }} />
            <span>ReportForge</span>
          </div>
          <input
            type="text"
            className="doc-title-input"
            value={doc.title}
            onChange={(e) => commitDoc((prev) => ({ ...prev, title: e.target.value }))}
            title="Report Title"
          />
          <span className="save-pill">{hasUnsavedChanges ? 'Unsaved *' : saveBadge}</span>
        </div>

        <div className="top-bar-actions">
          <button type="button" className="top-btn" onClick={handleUndo} disabled={past.length === 0} title="Undo (Ctrl+Z)">
            <Undo2 size={14} />
          </button>
          <button type="button" className="top-btn" onClick={handleRedo} disabled={future.length === 0} title="Redo (Ctrl+Y)">
            <Redo2 size={14} />
          </button>
          <button type="button" className="top-btn" onClick={() => setShowTemplates(true)} title="Standard Report Starters">
            <LayoutTemplate size={14} /> Templates
          </button>
          <button
            type="button"
            className="top-btn"
            style={{ background: '#ecfdf5', color: '#065f46', borderColor: '#6ee7b7', fontWeight: 700 }}
            onClick={() => setShowCompleteIndex(true)}
            title="Finalize report & insert Index Page at chosen page position"
          >
            <CheckCircle2 size={14} /> Complete &amp; Index
          </button>
          <button
            type="button"
            className="top-btn"
            onClick={() => setTemplateLibState({ open: true, mode: 'browse', table: null })}
            title="Classified Shared Library: Search & Insert Saved Tables or Full Report Versions"
          >
            <BookMarked size={14} /> Library
          </button>
          <button type="button" className="top-btn" onClick={() => setShowFindReplace(true)} title="Find & Replace (Ctrl+F)">
            <Search size={14} /> Find
          </button>
          <button type="button" className="top-btn" onClick={() => void triggerOpenExternalFile()} title="Open .rfg or Open With External PDF / Word / Excel / Image">
            <FolderOpen size={14} /> Open / With
          </button>
          <button
            type="button"
            className="top-btn"
            onClick={() => setShowDocImport(true)}
            title="Upload PDF, Word (.docx), Excel (.xlsx), or Scanned Image (OCR) to convert to editable report"
          >
            <ScanText size={14} /> Upload / OCR
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".rfg,.json,.rgen.json,.pdf,.docx,.xlsx,.xls,.csv,.tsv,.png,.jpg,.jpeg,.webp,.txt,.md,.html"
            hidden
            onChange={handleImportJson}
          />
          <button type="button" className="top-btn" onClick={() => void handleSaveRfg()} title="Save Native ReportForge File (.rfg) (Ctrl+S)">
            <FileCode2 size={14} /> Save .RFG
          </button>
          <button
            type="button"
            className="top-btn"
            onClick={() => exportExcelWorkbook(doc)}
            title="Export Tables to Microsoft Excel (.xls)"
          >
            <Download size={14} /> Excel
          </button>
          <button
            type="button"
            className="top-btn"
            onClick={() => exportWordDocHtml(doc, pagesContainerRef.current)}
            title="Export Word-compatible .doc"
          >
            <Download size={14} /> Word
          </button>
          <button
            type="button"
            className="top-btn"
            onClick={() => setShowPrintPreview(true)}
            title="Print Preview & Pre-Flight Audit (Ctrl+Shift+P)"
          >
            <Eye size={14} /> Preview
          </button>
          <button type="button" className="top-btn primary" onClick={() => window.print()} title="Print / Save PDF (Ctrl+P)">
            <Printer size={14} /> Print / PDF
          </button>
          <button
            type="button"
            className="top-btn"
            onClick={() => setDarkMode((d) => !d)}
            title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {darkMode ? <Sun size={14} /> : <Moon size={14} />}
          </button>
          <button
            type="button"
            className="top-btn"
            onClick={() => setShowVersionHistory(true)}
            title="Version History & Crash-Recovery Auto-Backups"
          >
            <Clock size={14} /> History
          </button>
          <button
            type="button"
            className={`top-btn ${showSpellCheck ? 'primary' : ''}`}
            onClick={() => setShowSpellCheck((v) => !v)}
            title="Spelling & Grammar Checker (US / UK English) + Auto-Edit"
          >
            <CheckCircle2 size={14} /> Proofing
            {proofIssueCount > 0 ? (
              <span
                style={{
                  marginLeft: 3,
                  background: '#ef4444',
                  color: '#ffffff',
                  borderRadius: 999,
                  fontSize: 10,
                  fontWeight: 700,
                  padding: '0 5px',
                  lineHeight: '15px',
                }}
              >
                {proofIssueCount}
              </span>
            ) : null}
            {doc.defaults.autoCorrectEnabled ? (
              <span
                style={{
                  marginLeft: 2,
                  background: '#10b981',
                  color: '#ffffff',
                  borderRadius: 4,
                  fontSize: 9,
                  fontWeight: 700,
                  padding: '0 3px',
                }}
                title="Auto-Edit is ON"
              >
                AUTO
              </span>
            ) : null}
          </button>
          <button
            type="button"
            className="top-btn"
            onClick={() => setShowCommentsDrawer((v) => !v)}
            title="Toggle Non-Printing Review Comments Panel"
          >
            <MessageSquare size={14} />
            {(doc.comments ?? []).filter((c) => !c.resolved).length > 0
              ? ` ${(doc.comments ?? []).filter((c) => !c.resolved).length}`
              : ''}
          </button>
          <button type="button" className="top-btn" onClick={() => setShowShortcuts(true)} title="MS Office & Universal Shortcuts">
            <HelpCircle size={14} />
          </button>
        </div>
      </header>

      {/* Classic Office Menu Bar (File, Edit, View, Insert, Table, Window, Help) */}
      <MenuBar menus={menus} />

      {/* MS-Office Style Ribbon */}
      {showRibbon && (
        <RibbonToolbar
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          doc={doc}
          onChangeDoc={commitDoc}
          activeBlock={activeBlock}
          activeCell={activeCell}
          selectedRange={selectedRange}
          onInsertBlock={insertBlockAfterActive}
          onUpdateActiveBlock={updateBlock}
          onResetStandardDefaults={() =>
            commitDoc((prev) => ({
              ...prev,
              defaults: { ...DEFAULT_REPORT_SETTINGS },
            }))
          }
          showMarginGuides={showMarginGuides}
          onToggleMarginGuides={() => setShowMarginGuides((g) => !g)}
          onOpenWatermark={() => setShowWatermarkModal(true)}
          onOpenDocImport={() => setShowDocImport(true)}
          onOpenCoverDesigner={() => setShowCoverDesigner(true)}
          onOpenBatchGenerator={() => setShowBatchGenerator(true)}
          onResetVariableData={() => commitDoc((prev) => resetDocumentVariableValues(prev))}
          highlightFixedVar={highlightFixedVar}
          onToggleHighlightFixedVar={() => setHighlightFixedVar((h) => !h)}
          onOpenTemplateLibrary={(mode = 'browse') =>
            setTemplateLibState({
              open: true,
              mode,
              table: mode === 'save-table' ? activeTable : null,
            })
          }
          onSaveTableTemplate={(tbl) => setTemplateLibState({ open: true, mode: 'save-table', table: tbl })}
          onOpenCombineTables={(tblId) => {
            setCombineTablesInitId(tblId);
            setShowCombineTables(true);
          }}
          onSelectCell={(sel) => {
            setActiveCell(sel);
            const tbl = doc.blocks.find((b) => b.id === sel.blockId) as TableBlock | undefined;
            const c = tbl?.rows[sel.row]?.[sel.col];
            if (c) setFormulaDraft(c.raw);
          }}
          swapPendingCell={swapPendingCell}
          onSetSwapPendingCell={setSwapPendingCell}
          formatPainterActive={Boolean(copiedFormat)}
          onToggleFormatPainter={captureFormatFromActive}
          totalPagesCount={pages.length}
          activePhysicalPage={effectiveActivePage}
          onInsertFormulaSnippet={(fnPrefix) => {
            if (!activeTable || !activeCell) return;
            const autoRange = detectAutoRange(activeTable.rows, activeCell.row, activeCell.col);
            const fnName = fnPrefix.replace(/^=/, '').replace(/\($/, '');
            const canAuto = autoRange && ['SUM', 'AVERAGE', 'COUNT', 'MIN', 'MAX'].includes(fnName);
            const nextRaw = canAuto ? `${fnPrefix}${autoRange})` : `${fnPrefix})`;
            const nextRows = activeTable.rows.map((r, ri) =>
              ri === activeCell.row
                ? r.map((c, ci) => (ci === activeCell.col ? { ...c, kind: 'text' as const, raw: nextRaw } : c))
                : r
            );
            updateBlock({ ...activeTable, rows: nextRows });
            setFormulaDraft(nextRaw);
            setIsFormulaFocused(true);
          }}
        />
      )}

      {/* Excel-style Formula Bar (always keeps height stable so drag-selecting first cell never jumps!) */}
      {activeTable && activeCell && activeCell.blockId === activeTable.id ? (
        <FormulaBar
          table={activeTable}
          selection={activeCell}
          selectedRange={selectedRange}
          formulaDraft={isFormulaFocused ? formulaDraft : selectedCellRaw}
          isFormulaFocused={isFormulaFocused}
          onFocusFormula={(focused) => {
            if (focused) setFormulaDraft(selectedCellRaw);
            setIsFormulaFocused(focused);
          }}
          onChangeFormulaDraft={(val) => setFormulaDraft(val)}
          onCommitFormula={(val) => {
            const nextRows = activeTable.rows.map((r, ri) =>
              ri === activeCell.row
                ? r.map((c, ci) => (ci === activeCell.col ? { ...c, raw: val } : c))
                : r
            );
            updateBlock({ ...activeTable, rows: nextRows });
          }}
          onUpdateCellMode={(kind, checkState?: CheckState) => {
            const norm =
              selectedRange && selectedRange.blockId === activeTable.id
                ? normalizeCellRange(selectedRange)
                : { rMin: activeCell.row, rMax: activeCell.row, cMin: activeCell.col, cMax: activeCell.col };
            const nextRows = activeTable.rows.map((r, ri) =>
              ri >= norm.rMin && ri <= norm.rMax
                ? r.map((c, ci) =>
                    ci >= norm.cMin && ci <= norm.cMax
                      ? {
                          ...c,
                          kind,
                          align: kind === 'checkbox' ? 'center' : c.align,
                          checkState: checkState ?? c.checkState,
                        }
                      : c
                  )
                : r
            );
            updateBlock({ ...activeTable, rows: nextRows });
          }}
        />
      ) : (
        <div className="formula-bar no-print" style={{ minHeight: 39, color: '#64748b', fontSize: 12 }}>
          <span className="cell-ref-badge" style={{ opacity: 0.55 }}>—</span>
          <span className="fx-badge" style={{ opacity: 0.55 }}>fx</span>
          <span>Click or drag-select table cells to edit Excel formulas, bulk-format ranges, or toggle ✓/✗ checkboxes.</span>
        </div>
      )}

      {/* Main Workspace */}
      <div className="workspace-body">
        {/* Left Outline & Page Navigator */}
        {showSidebar ? (
          <aside className="outline-sidebar no-print">
            <div className="sidebar-header">
              <span>Automatic Index</span>
              <button type="button" className="tool-btn" onClick={() => setShowSidebar(false)} title="Collapse Sidebar">
                <PanelLeftClose size={14} />
              </button>
            </div>
            <div className="sidebar-scroll">
              {tocEntries.length === 0 ? (
                <div style={{ fontSize: 12, color: '#64748b', padding: 8 }}>
                  No headings yet. Add Heading 1/2/3 to build the automatic index.
                </div>
              ) : (
                tocEntries.map((entry) => (
                  <button
                    key={entry.blockId}
                    type="button"
                    className={`outline-item lvl-${entry.level}`}
                    onClick={() => jumpToBlock(entry.blockId)}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {entry.numberLabel ? `${entry.numberLabel} ` : ''}
                      {entry.text}
                    </span>
                    <span className="outline-page-pill">{entry.displayPage}</span>
                  </button>
                ))
              )}
            </div>

            <div className="sidebar-pages-section">
              <div style={{ fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                Pages ({pages.length}) · Drag to Reorder
              </div>
              <div className="page-chip-grid">
                {pages.map((p) => {
                  const num = computePageNumberLabel(
                    p.physicalPage,
                    pages.length,
                    doc.pageSetup.pageNumbers,
                    tocPhysicalPages
                  );
                  const pOrient = doc.pageSetup.pageOrientationOverrides?.[p.physicalPage] ?? doc.pageSetup.orientation;
                  return (
                    <button
                      key={p.physicalPage}
                      type="button"
                      draggable
                      className={`page-chip ${dragOverPageNum === p.physicalPage ? 'drag-over' : ''}`}
                      onClick={() => {
                        setActivePhysicalPage(p.physicalPage);
                        jumpToPage(p.physicalPage);
                      }}
                      onDragStart={(e) => {
                        setDraggingPageNum(p.physicalPage);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(p.physicalPage));
                      }}
                      onDragOver={(e) => {
                        if (draggingPageNum === null || draggingPageNum === p.physicalPage) return;
                        e.preventDefault();
                        setDragOverPageNum(p.physicalPage);
                      }}
                      onDragLeave={() => {
                        if (dragOverPageNum === p.physicalPage) setDragOverPageNum(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (draggingPageNum !== null && draggingPageNum !== p.physicalPage) {
                          handleReorderPages(draggingPageNum, p.physicalPage);
                        }
                        setDraggingPageNum(null);
                        setDragOverPageNum(null);
                      }}
                      onDragEnd={() => {
                        setDraggingPageNum(null);
                        setDragOverPageNum(null);
                      }}
                      title={`Physical Page ${p.physicalPage}${num ? ` (${num})` : ' (Unnumbered)'} · ${pOrient.toUpperCase()} — Drag onto another chip to reorder`}
                    >
                      P{p.physicalPage}
                      {num ? ` · ${num}` : ''}
                      <span style={{ opacity: 0.7, fontSize: 9.5, marginLeft: 3 }}>
                        {pOrient === 'landscape' ? 'L' : 'P'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        ) : (
          <div className="no-print" style={{ padding: 6, background: '#f8fafc', borderRight: '1px solid #cbd5e1' }}>
            <button type="button" className="tool-btn" onClick={() => setShowSidebar(true)} title="Show Outline Sidebar">
              <PanelLeftOpen size={15} />
            </button>
          </div>
        )}

        {/* Paginated Report Canvas (supports direct Ctrl+V screenshot paste & external file drop!) */}
        <main
          className={`canvas-scroll ${showMarginGuides ? 'margin-guides' : ''}`}
          onBlurCapture={(e) => {
            if (!doc.defaults.autoCorrectEnabled) return;
            const target = e.target as HTMLElement | null;
            if (!target) return;
            const blockId =
              target.getAttribute?.('data-block-id') ||
              target.closest?.('[data-block-id]')?.getAttribute('data-block-id') ||
              target.closest?.('[data-table-block-id]')?.getAttribute('data-table-block-id');
            if (!blockId) return;
            const lang = (doc.defaults.spellLang ?? 'en-US') as SpellLang;
            const ignored = new Set(loadPersonalDictionary());
            setTimeout(() => {
              commitDoc((prev) => {
                if (!prev.defaults.autoCorrectEnabled) return prev;
                const found = prev.blocks.find((b) => b.id === blockId);
                if (!found) return prev;
                const res = autoCorrectBlock(found, lang, ignored);
                if (res.fixes === 0) return prev;
                return {
                  ...prev,
                  blocks: prev.blocks.map((b) => (b.id === blockId ? res.block : b)),
                };
              });
            }, 0);
          }}
          onDragOver={(e) => {
            if (e.dataTransfer?.types?.includes('Files')) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
            }
          }}
          onDrop={(e) => {
            const droppedFile = e.dataTransfer?.files?.[0];
            if (droppedFile) {
              e.preventDefault();
              openAnyExternalFile(droppedFile);
            }
          }}
          onPaste={(e) => {
            const target = e.target as HTMLElement;
            if (
              target instanceof HTMLInputElement ||
              target instanceof HTMLTextAreaElement ||
              target.isContentEditable ||
              target.closest('.report-table')
            ) {
              return;
            }
            const html = e.clipboardData?.getData('text/html') || '';
            const plain = e.clipboardData?.getData('text/plain') || '';
            const items = Array.from(e.clipboardData?.items ?? []);
            const imgItem = items.find((it) => it.type.startsWith('image/'));
            if (imgItem && !/<table[\s>]/i.test(html)) {
              const file = imgItem.getAsFile();
              if (file) {
                e.preventDefault();
                const reader = new FileReader();
                reader.onload = () => {
                  if (typeof reader.result === 'string') {
                    insertBlockAfterActive({
                      id: nextId('img'),
                      type: 'image',
                      src: reader.result,
                      alt: 'Pasted Figure',
                      caption: 'Pasted Screenshot / Figure',
                      widthPercent: 75,
                      align: 'center',
                    });
                  }
                };
                reader.readAsDataURL(file);
                return;
              }
            }
            // Rich multi-block paste from Word, Excel, Google Docs, Webpages, or ReportForge!
            const parsedBlocks = parseRichClipboardBlocks(html, plain);
            if (parsedBlocks.length > 0) {
              e.preventDefault();
              commitDoc((prev) => {
                const idx = activeBlockId
                  ? prev.blocks.findIndex((b) => b.id === activeBlockId)
                  : prev.blocks.length - 1;
                const copy = [...prev.blocks];
                copy.splice(idx >= 0 ? idx + 1 : copy.length, 0, ...parsedBlocks);
                return { ...prev, blocks: copy };
              });
              setActiveBlockId(parsedBlocks[0].id);
              if (html) {
                setPasteSpecialState({
                  blockIds: parsedBlocks.map((b) => b.id),
                  rawHtml: html,
                  rawPlain: plain,
                });
                window.setTimeout(() => {
                  setPasteSpecialState((curr) =>
                    curr && curr.blockIds[0] === parsedBlocks[0].id ? null : curr
                  );
                }, 10000);
              }
            }
          }}
        >
          <div
            ref={pagesContainerRef}
            className="page-zoom-wrapper"
            style={{ transform: zoom !== 1 ? `scale(${zoom})` : undefined }}
          >
            {pages.map((page) => {
              const totalPages = pages.length;
              const pageNumLabel = computePageNumberLabel(
                page.physicalPage,
                totalPages,
                doc.pageSetup.pageNumbers,
                tocPhysicalPages
              );
              const hf = doc.pageSetup.headerFooter;
              const pnPos = doc.pageSetup.pageNumbers.position;
              const showHeaderText = shouldRenderHeaderFooterBand(page.physicalPage, hf, 'header');
              const showFooterText = shouldRenderHeaderFooterBand(page.physicalPage, hf, 'footer');

              const startHFDrag = (e: React.MouseEvent, band: 'header' | 'footer') => {
                if ((band === 'header' && !hf.headerFreeMove) || (band === 'footer' && !hf.footerFreeMove)) return;
                e.preventDefault();
                const startX = e.clientX;
                const startY = e.clientY;
                const curPos = (band === 'header' ? hf.headerBoxPos : hf.footerBoxPos) ?? { x: 0, y: 0 };
                const onMove = (me: MouseEvent) => {
                  const nx = Math.round(curPos.x + (me.clientX - startX) / zoom);
                  const ny = Math.round(curPos.y + (me.clientY - startY) / zoom);
                  commitDoc((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      headerFooter: {
                        ...prev.pageSetup.headerFooter,
                        [band === 'header' ? 'headerBoxPos' : 'footerBoxPos']: { x: nx, y: ny },
                      },
                    },
                  }));
                };
                const onUp = () => {
                  window.removeEventListener('mousemove', onMove);
                  window.removeEventListener('mouseup', onUp);
                };
                window.addEventListener('mousemove', onMove);
                window.addEventListener('mouseup', onUp);
              };

              const startPageNumDrag = (e: React.MouseEvent) => {
                if (!doc.pageSetup.pageNumbers.pageNumberFreeMove) return;
                e.preventDefault();
                const startX = e.clientX;
                const startY = e.clientY;
                const curPos = doc.pageSetup.pageNumbers.pageNumberBoxPos ?? { x: 0, y: 0 };
                const onMove = (me: MouseEvent) => {
                  const nx = Math.round(curPos.x + (me.clientX - startX) / zoom);
                  const ny = Math.round(curPos.y + (me.clientY - startY) / zoom);
                  commitDoc((prev) => ({
                    ...prev,
                    pageSetup: {
                      ...prev.pageSetup,
                      pageNumbers: {
                        ...prev.pageSetup.pageNumbers,
                        pageNumberBoxPos: { x: nx, y: ny },
                      },
                    },
                  }));
                };
                const onUp = () => {
                  window.removeEventListener('mousemove', onMove);
                  window.removeEventListener('mouseup', onUp);
                };
                window.addEventListener('mousemove', onMove);
                window.addEventListener('mouseup', onUp);
              };

              const showWatermarkOnPage =
                activeWatermark.enabled &&
                (activeWatermark.applyScope === 'all' ||
                  (activeWatermark.applyScope === 'skip-first' && page.physicalPage > 1) ||
                  (activeWatermark.applyScope === 'range' &&
                    page.physicalPage >= activeWatermark.startPage &&
                    (activeWatermark.endPage === null || page.physicalPage <= activeWatermark.endPage)));

              const pageOrientation =
                doc.pageSetup.pageOrientationOverrides?.[page.physicalPage] ?? doc.pageSetup.orientation;
              const thisPageDimsMm = getPageDimensionsMm(
                doc.pageSetup.size,
                pageOrientation,
                doc.pageSetup.customSizeMm
              );

              return (
                <section
                  key={page.physicalPage}
                  data-physical-page={page.physicalPage}
                  data-page-orientation={pageOrientation}
                  className={`report-page ${
                    activePrintOpts?.includedPages && !activePrintOpts.includedPages.has(page.physicalPage)
                      ? 'print-excluded'
                      : ''
                  }`}
                  style={
                    {
                      width: `${thisPageDimsMm.widthMm}mm`,
                      height: `${thisPageDimsMm.heightMm}mm`,
                      padding: `${doc.pageSetup.margins.top}mm ${doc.pageSetup.margins.right}mm ${doc.pageSetup.margins.bottom}mm ${doc.pageSetup.margins.left}mm`,
                      fontFamily: doc.defaults.fontFamily,
                      color: doc.defaults.textColor,
                      page: pageOrientation === 'landscape' ? 'rfg_landscape' : 'rfg_portrait',
                    } as React.CSSProperties
                  }
                  onMouseDown={() => setActivePhysicalPage(page.physicalPage)}
                  onDragOver={(e) => {
                    if (draggingBlockId) {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                    }
                  }}
                  onDrop={(e) => {
                    if (!draggingBlockId) return;
                    e.preventDefault();
                    moveBlockToPhysicalPage(draggingBlockId, page.physicalPage, e.clientY);
                    setDraggingBlockId(null);
                    setDragOver(null);
                  }}
                >
                  {showWatermarkOnPage && (
                    <div className="page-watermark-layer" aria-hidden="true">
                      {activeWatermark.kind === 'image' && activeWatermark.imageUrl ? (
                        <img
                          src={activeWatermark.imageUrl}
                          alt=""
                          style={{
                            width: `${activeWatermark.imageScale}%`,
                            maxWidth: '90%',
                            maxHeight: '85%',
                            objectFit: 'contain',
                            opacity: activeWatermark.opacity,
                            transform: `rotate(${activeWatermark.rotation}deg)`,
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            fontSize: `${activeWatermark.fontSize}pt`,
                            fontWeight: 800,
                            letterSpacing: '0.08em',
                            color: activeWatermark.color,
                            opacity: activeWatermark.opacity,
                            transform: `rotate(${activeWatermark.rotation}deg)`,
                            whiteSpace: 'nowrap',
                            userSelect: 'none',
                          }}
                        >
                          {activeWatermark.text}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Independent Page Number Band (never shifts when Header/Footer moves!) */}
                  {pageNumLabel !== null && (
                    <div
                      className={`independent-pagenum-band pos-${pnPos} ${
                        doc.pageSetup.pageNumbers.pageNumberFreeMove ? 'pn-free-movable' : ''
                      }`}
                      style={{
                        top: pnPos.startsWith('header-')
                          ? `${Math.max(4, doc.pageSetup.margins.top - 9)}mm`
                          : undefined,
                        bottom: pnPos.startsWith('footer-')
                          ? `${Math.max(4, doc.pageSetup.margins.bottom - 9)}mm`
                          : undefined,
                        left: `${doc.pageSetup.margins.left}mm`,
                        right: `${doc.pageSetup.margins.right}mm`,
                        fontSize: `${hf.fontSize}pt`,
                        color: hf.color,
                        transform:
                          doc.pageSetup.pageNumbers.pageNumberFreeMove && doc.pageSetup.pageNumbers.pageNumberBoxPos
                            ? `translate(${doc.pageSetup.pageNumbers.pageNumberBoxPos.x}px, ${doc.pageSetup.pageNumbers.pageNumberBoxPos.y}px)`
                            : undefined,
                      }}
                    >
                      <span className="pn-inner-box">
                        {doc.pageSetup.pageNumbers.pageNumberFreeMove && (
                          <button
                            type="button"
                            className="pn-drag-handle no-print"
                            title="Drag to move Page Number independently"
                            onMouseDown={startPageNumDrag}
                          >
                            ✥ Pg #
                          </button>
                        )}
                        <span className="pn-text-pill">{pageNumLabel}</span>
                      </span>
                    </div>
                  )}

                  <div className="report-page-badge no-print">
                    Physical Page {page.physicalPage} of {totalPages}
                    {pageNumLabel ? ` (${pageNumLabel})` : ' (No Page #)'}
                    <button
                      type="button"
                      className="page-orient-pill"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleFlipSinglePageOrientation(page.physicalPage);
                      }}
                      title="Flip only this page between Portrait & Landscape"
                    >
                      {pageOrientation === 'landscape' ? 'Landscape ⇄' : 'Portrait ⇄'}
                    </button>
                  </div>

                  {/* Header Band (Inline Editable + Page Range + Optional Free-Move Drag, Independent of Page Number) */}
                  {(hf.headerEnabled || pnPos.startsWith('header-')) && (
                    <div
                      className={`page-header-band ${hf.headerFreeMove ? 'hf-free-movable' : ''}`}
                      style={{
                        fontSize: `${hf.fontSize}pt`,
                        color: hf.color,
                        borderBottom:
                          hf.showDividerLine && showHeaderText && (hf.headerLeft || hf.headerCenter || hf.headerRight)
                            ? '1px solid #e2e8f0'
                            : undefined,
                        minHeight: 20,
                        visibility: showHeaderText ? 'visible' : 'hidden',
                        overflow: 'visible',
                        transform:
                          hf.headerFreeMove && hf.headerBoxPos
                            ? `translate(${hf.headerBoxPos.x}px, ${hf.headerBoxPos.y}px)`
                            : undefined,
                      }}
                    >
                      {hf.headerFreeMove && showHeaderText && (
                        <button
                          type="button"
                          className="hf-drag-handle no-print"
                          title="Drag to move Header freely (Page # stays independent)"
                          onMouseDown={(e) => startHFDrag(e, 'header')}
                        >
                          ✥ Header
                        </button>
                      )}
                      <div className="hf-left">
                        {showHeaderText ? (
                          <input
                            type="text"
                            className="hf-editable-input"
                            value={hf.headerLeft}
                            aria-label="Header Left"
                            style={{ textAlign: 'left', color: hf.color }}
                            placeholder="Header Left..."
                            onChange={(e) =>
                              commitDoc((prev) => ({
                                ...prev,
                                pageSetup: {
                                  ...prev.pageSetup,
                                  headerFooter: { ...prev.pageSetup.headerFooter, headerLeft: e.target.value },
                                },
                              }))
                            }
                          />
                        ) : null}
                      </div>
                      <div className="hf-center">
                        {showHeaderText ? (
                          <input
                            type="text"
                            className="hf-editable-input"
                            value={hf.headerCenter}
                            aria-label="Header Center"
                            style={{ textAlign: 'center', color: hf.color }}
                            onChange={(e) =>
                              commitDoc((prev) => ({
                                ...prev,
                                pageSetup: {
                                  ...prev.pageSetup,
                                  headerFooter: { ...prev.pageSetup.headerFooter, headerCenter: e.target.value },
                                },
                              }))
                            }
                          />
                        ) : null}
                      </div>
                      <div className="hf-right">
                        {showHeaderText ? (
                          <input
                            type="text"
                            className="hf-editable-input"
                            value={hf.headerRight}
                            aria-label="Header Right"
                            style={{ textAlign: 'right', color: hf.color }}
                            placeholder="Header Right..."
                            onChange={(e) =>
                              commitDoc((prev) => ({
                                ...prev,
                                pageSetup: {
                                  ...prev.pageSetup,
                                  headerFooter: { ...prev.pageSetup.headerFooter, headerRight: e.target.value },
                                },
                              }))
                            }
                          />
                        ) : null}
                      </div>
                    </div>
                  )}

                  {/* Page Body Content */}
                  <div
                    className="report-page-content"
                    lang={doc.defaults.spellLang ?? 'en-US'}
                    spellCheck
                  >
                    {page.slices.map((slice, sIdx) => {
                      const block = doc.blocks.find((b) => b.id === slice.blockId);
                      if (!block) return null;
                      const isActive = activeBlockId === block.id;
                      const isDragTop = dragOver?.blockId === block.id && dragOver.pos === 'top';
                      const isDragBottom = dragOver?.blockId === block.id && dragOver.pos === 'bottom';

                      const renderQuickInsert = (placement: 'before' | 'after') => (
                        <div className={`inline-insert-slot slot-${placement} no-print`}>
                          <div className="inline-insert-pill">
                            <button
                              type="button"
                              className="inline-insert-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                insertBlockRelative(block.id, placement, {
                                  id: nextId('p'),
                                  type: 'paragraph',
                                  html: '',
                                  align: 'left',
                                  listType: 'none',
                                  indent: 0,
                                });
                              }}
                            >
                              + Text
                            </button>
                            <button
                              type="button"
                              className="inline-insert-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                insertBlockRelative(block.id, placement, {
                                  id: nextId('h'),
                                  type: 'heading',
                                  level: 1,
                                  html: 'New Heading',
                                  align: 'left',
                                });
                              }}
                            >
                              + H1
                            </button>
                            <button
                              type="button"
                              className="inline-insert-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                insertBlockRelative(block.id, placement, {
                                  id: nextId('h'),
                                  type: 'heading',
                                  level: 2,
                                  html: 'Subheading',
                                  align: 'left',
                                });
                              }}
                            >
                              + H2
                            </button>
                            <button
                              type="button"
                              className="inline-insert-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                insertBlockRelative(block.id, placement, createTableBlock(4, 4));
                              }}
                            >
                              + Table
                            </button>
                            <button
                              type="button"
                              className="inline-insert-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                insertBlockRelative(block.id, placement, {
                                  id: nextId('chk'),
                                  type: 'checklist',
                                  title: 'Checklist',
                                  items: [
                                    { id: nextId('ci'), state: 'checked', text: 'Item 1' },
                                    { id: nextId('ci'), state: 'unchecked', text: 'Item 2' },
                                  ],
                                });
                              }}
                            >
                              + ✓/✗
                            </button>
                            <button
                              type="button"
                              className="inline-insert-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                insertBlockRelative(block.id, placement, createTextBoxBlock());
                              }}
                            >
                              + Text Box
                            </button>
                            <button
                              type="button"
                              className="inline-insert-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                insertBlockRelative(block.id, placement, {
                                  id: nextId('pb'),
                                  type: 'pagebreak',
                                });
                              }}
                            >
                              + Page Break
                            </button>
                            {blockClipboard && (
                              <button
                                type="button"
                                className="inline-insert-btn inline-paste-btn"
                                title="Paste copied/cut block here"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  pasteBlockRelative(block.id, placement);
                                }}
                              >
                                <ClipboardPaste size={11} /> Paste
                              </button>
                            )}
                          </div>
                        </div>
                      );

                      return (
                        <div
                          key={`${slice.blockId}_${sIdx}`}
                          data-wrap-block-id={block.id}
                          className={`doc-block-wrap ${isActive ? 'active-block' : ''} ${
                            selectedBlockIds.includes(block.id) ? 'multi-selected' : ''
                          } ${
                            isDragTop ? 'drag-over-top' : ''
                          } ${isDragBottom ? 'drag-over-bottom' : ''}`}
                          onClick={() => {
                            if (selectedBlockIds.length > 0) setSelectedBlockIds([]);
                            if (copiedFormat && block.type !== 'table') {
                              applyCopiedFormatToBlock(block.id);
                            } else {
                              setActiveBlockId(block.id);
                            }
                          }}
                          onContextMenu={(e) => {
                            if (block.type === 'table' && (e.target as HTMLElement).closest('td, th')) {
                              return; // cell-level menu handles cells
                            }
                            e.preventDefault();
                            e.stopPropagation();
                            setActiveBlockId(block.id);
                            const vw = window.innerWidth;
                            const vh = window.innerHeight;
                            setBlockContextMenu({
                              x: Math.min(vw - 245, Math.max(8, e.clientX)),
                              y: Math.min(vh - 380, Math.max(8, e.clientY)),
                              blockId: block.id,
                            });
                          }}
                          onDragOver={(e) => {
                            if (!draggingBlockId || draggingBlockId === block.id) return;
                            e.preventDefault();
                            const rect = e.currentTarget.getBoundingClientRect();
                            const pos = e.clientY < rect.top + rect.height / 2 ? 'top' : 'bottom';
                            setDragOver({ blockId: block.id, pos });
                          }}
                          onDragLeave={() => {
                            if (dragOver?.blockId === block.id) setDragOver(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (draggingBlockId && draggingBlockId !== block.id) {
                              const rect = e.currentTarget.getBoundingClientRect();
                              const pos = e.clientY < rect.top + rect.height / 2 ? 'top' : 'bottom';
                              reorderBlock(draggingBlockId, block.id, pos);
                            }
                            setDraggingBlockId(null);
                            setDragOver(null);
                          }}
                        >
                          {sIdx === 0 && renderQuickInsert('before')}
                          <div className="block-floating-actions no-print">
                              <div
                                className="block-mini-btn"
                                draggable
                                title="Drag onto any block or any page to move"
                                style={{ cursor: 'grab' }}
                                onDragStart={(e) => {
                                  setDraggingBlockId(block.id);
                                  e.dataTransfer.effectAllowed = 'move';
                                  e.dataTransfer.setData('text/plain', block.id);
                                }}
                                onDragEnd={() => {
                                  setDraggingBlockId(null);
                                  setDragOver(null);
                                }}
                              >
                                <GripVertical size={12} />
                              </div>
                              <button
                                type="button"
                                className="block-mini-btn"
                                title="Move Block Up"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  moveBlock(block.id, -1);
                                }}
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                className="block-mini-btn"
                                title="Move Block Down"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  moveBlock(block.id, 1);
                                }}
                              >
                                <ArrowDown size={12} />
                              </button>
                              <button
                                type="button"
                                className="block-mini-btn"
                                title="Copy Block (Ctrl+Alt+C)"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyBlock(block.id);
                                }}
                              >
                                <Copy size={11} />
                              </button>
                              <button
                                type="button"
                                className="block-mini-btn"
                                title="Cut Block (Ctrl+Alt+X)"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  cutBlock(block.id);
                                }}
                              >
                                <Scissors size={11} />
                              </button>
                              {blockClipboard && (
                                <button
                                  type="button"
                                  className="block-mini-btn"
                                  title="Paste Copied Block Below (Ctrl+Alt+V)"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    pasteBlockRelative(block.id, 'after');
                                  }}
                                >
                                  <ClipboardPaste size={11} />
                                </button>
                              )}
                              <button
                                type="button"
                                className="block-mini-btn del"
                                title="Delete Block (Delete)"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteBlock(block.id);
                                }}
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>

                            <BlockRenderer
                              block={block}
                              defaults={doc.defaults}
                              headingNumber={headingNumbers[block.id]}
                              paragraphNumber={paragraphNumbers[block.id]}
                              tocEntries={block.type === 'toc' ? (resolvedTocMap[block.id] ?? tocEntries) : tocEntries}
                              tocSlice={
                                slice.tocEntryStart !== undefined
                                  ? {
                                      entryStart: slice.tocEntryStart,
                                      entryEnd: slice.tocEntryEnd,
                                      showTitle: slice.tocShowTitle,
                                    }
                                  : undefined
                              }
                              activeBlockId={activeBlockId}
                              activeCell={activeCell}
                              selectedRange={selectedRange}
                              onSelectCell={(sel) => {
                                if (copiedFormat) {
                                  const tbl = doc.blocks.find((b) => b.id === sel.blockId && b.type === 'table') as TableBlock | undefined;
                                  if (tbl) {
                                    const nextRows = tbl.rows.map((r, ri) =>
                                      ri === sel.row
                                        ? r.map((c, ci) =>
                                            ci === sel.col
                                              ? {
                                                  ...c,
                                                  fontFamily: copiedFormat.fontFamily ?? c.fontFamily,
                                                  fontSize: copiedFormat.fontSize ?? c.fontSize,
                                                  color: copiedFormat.color ?? c.color,
                                                  bgColor: copiedFormat.bgColor ?? c.bgColor,
                                                  bold: copiedFormat.bold ?? c.bold,
                                                  italic: copiedFormat.italic ?? c.italic,
                                                  underline: copiedFormat.underline ?? c.underline,
                                                  align:
                                                    copiedFormat.align === 'justify'
                                                      ? 'left'
                                                      : copiedFormat.align ?? c.align,
                                                }
                                              : c
                                          )
                                        : r
                                    );
                                    updateBlock({ ...tbl, rows: nextRows });
                                  }
                                  setCopiedFormat(null);
                                  return;
                                }
                                setActiveCell(sel);
                                const tbl = doc.blocks.find((b) => b.id === sel.blockId) as TableBlock | undefined;
                                const c = tbl?.rows[sel.row]?.[sel.col];
                                if (c) setFormulaDraft(c.raw);
                              }}
                              onSelectRange={setSelectedRange}
                              onFocusBlock={(id) => {
                                setActiveBlockId(id);
                                const blk = doc.blocks.find((b) => b.id === id);
                                if (blk?.type === 'table') {
                                  setActiveTab((curr) => (curr === 'page' ? curr : 'table'));
                                } else {
                                  setActiveCell(null);
                                }
                              }}
                              onUpdateBlock={updateBlock}
                              onJumpToBlock={jumpToBlock}
                              onAddParagraphAfter={addParagraphAfter}
                              onSplitParagraph={splitParagraph}
                              onBackspaceEmptyBlock={backspaceEmptyBlock}
                              tableSlice={
                                slice.tableRowStart !== undefined
                                  ? {
                                      rowStart: slice.tableRowStart,
                                      rowEnd: slice.tableRowEnd,
                                      repeatHeader: slice.repeatTableHeader,
                                    }
                                  : undefined
                              }
                              isFormulaBarSelecting={isFormulaFocused && formulaDraft.trim().startsWith('=')}
                              activeFormulaPreview={isFormulaFocused ? formulaDraft : selectedCellRaw}
                              onInsertFormulaRef={handleInsertFormulaRefFromCanvas}
                              swapPendingCell={swapPendingCell}
                              onSetSwapPendingCell={setSwapPendingCell}
                              onSaveTableTemplate={(tbl) =>
                                setTemplateLibState({ open: true, mode: 'save-table', table: tbl })
                              }
                              allTables={allTables}
                              highlightFixedVar={highlightFixedVar}
                              onUndo={handleUndo}
                              onRedo={handleRedo}
                              onTransferToPageAtPoint={transferBlockToPageAtPoint}
                              onSplitTableIntoTwoParts={handleSplitTableIntoTwoParts}
                              onOpenCoverDesigner={() => setShowCoverDesigner(true)}
                              listOfTablesEntries={listOfTablesEntries}
                              listOfFiguresEntries={listOfFiguresEntries}
                              docMeta={{ title: doc.title, id: doc.id, updatedAt: doc.updatedAt }}
                              onScanImageTableWithOcr={async (imgSrc, blockId) => {
                                const res = await runOfflineOcrDetailed(imgSrc, {
                                  enhanceContrast: true,
                                  forceTable: true,
                                  caption: 'Scanned Figure Table (Offline OCR)',
                                });
                                if (res.blocks.length > 0) {
                                  insertBlockRelative(blockId, 'after', res.blocks[0]);
                                } else {
                                  window.alert('No readable table detected in this figure.');
                                }
                              }}
                            />
                            {renderQuickInsert('after')}
                          </div>
                      );
                    })}

                    {/* Click any empty space on a page to start typing right on that page */}
                    <div
                      className="page-empty-hint no-print"
                      onClick={() => {
                        const lastSlice = page.slices[page.slices.length - 1];
                        const anchorId = lastSlice?.blockId ?? null;
                        const anchorBlock = anchorId ? doc.blocks.find((b) => b.id === anchorId) : null;
                        if (anchorBlock?.type === 'paragraph' && stripHtmlToText(anchorBlock.html) === '') {
                          setActiveBlockId(anchorBlock.id);
                          const el = document.querySelector<HTMLElement>(`[data-block-id="${anchorBlock.id}"]`);
                          el?.focus();
                        } else {
                          insertBlockRelative(anchorId, 'after', {
                            id: nextId('p'),
                            type: 'paragraph',
                            html: '',
                            align: 'left',
                            listType: 'none',
                            indent: 0,
                          });
                        }
                      }}
                    >
                      <span>Click empty page space to write here, or hover between blocks for + Insert</span>
                    </div>
                  </div>

                  {/* Footer Band (Inline Editable + Page Range + Optional Free-Move Drag, Independent of Page Number) */}
                  {(hf.footerEnabled || pnPos.startsWith('footer-')) && (
                    <div
                      className={`page-footer-band ${hf.footerFreeMove ? 'hf-free-movable' : ''}`}
                      style={{
                        fontSize: `${hf.fontSize}pt`,
                        color: hf.color,
                        borderTop:
                          hf.showDividerLine && showFooterText && (hf.footerLeft || hf.footerCenter || hf.footerRight)
                            ? '1px solid #e2e8f0'
                            : undefined,
                        minHeight: 20,
                        visibility: showFooterText ? 'visible' : 'hidden',
                        overflow: 'visible',
                        transform:
                          hf.footerFreeMove && hf.footerBoxPos
                            ? `translate(${hf.footerBoxPos.x}px, ${hf.footerBoxPos.y}px)`
                            : undefined,
                      }}
                    >
                      {hf.footerFreeMove && showFooterText && (
                        <button
                          type="button"
                          className="hf-drag-handle no-print"
                          title="Drag to move Footer freely (Page # stays independent)"
                          onMouseDown={(e) => startHFDrag(e, 'footer')}
                        >
                          ✥ Footer
                        </button>
                      )}
                      <div className="hf-left">
                        {showFooterText ? (
                          <input
                            type="text"
                            className="hf-editable-input"
                            value={hf.footerLeft}
                            aria-label="Footer Left"
                            style={{ textAlign: 'left', color: hf.color }}
                            placeholder="Footer Left..."
                            onChange={(e) =>
                              commitDoc((prev) => ({
                                ...prev,
                                pageSetup: {
                                  ...prev.pageSetup,
                                  headerFooter: { ...prev.pageSetup.headerFooter, footerLeft: e.target.value },
                                },
                              }))
                            }
                          />
                        ) : null}
                      </div>
                      <div className="hf-center">
                        {showFooterText ? (
                          <input
                            type="text"
                            className="hf-editable-input"
                            value={hf.footerCenter}
                            aria-label="Footer Center"
                            style={{ textAlign: 'center', color: hf.color }}
                            onChange={(e) =>
                              commitDoc((prev) => ({
                                ...prev,
                                pageSetup: {
                                  ...prev.pageSetup,
                                  headerFooter: { ...prev.pageSetup.headerFooter, footerCenter: e.target.value },
                                },
                              }))
                            }
                          />
                        ) : null}
                      </div>
                      <div className="hf-right">
                        {showFooterText ? (
                          <input
                            type="text"
                            className="hf-editable-input"
                            value={hf.footerRight}
                            aria-label="Footer Right"
                            style={{ textAlign: 'right', color: hf.color }}
                            placeholder="Footer Right..."
                            onChange={(e) =>
                              commitDoc((prev) => ({
                                ...prev,
                                pageSetup: {
                                  ...prev.pageSetup,
                                  headerFooter: { ...prev.pageSetup.headerFooter, footerRight: e.target.value },
                                },
                              }))
                            }
                          />
                        ) : null}
                      </div>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </main>
        {showSpellCheck && (
          <SpellCheckPanel
            doc={doc}
            lang={(doc.defaults.spellLang ?? 'en-US') as SpellLang}
            autoCorrectEnabled={Boolean(doc.defaults.autoCorrectEnabled)}
            onToggleAutoCorrect={(enabled) =>
              commitDoc((prev) => ({
                ...prev,
                defaults: { ...prev.defaults, autoCorrectEnabled: enabled },
              }))
            }
            onAutoEditAll={(ignoredWords) => {
              const lang = (doc.defaults.spellLang ?? 'en-US') as SpellLang;
              const res = autoCorrectDocument(doc, lang, ignoredWords);
              if (res.fixes > 0) {
                commitDoc(() => res.doc);
              }
              return res.fixes;
            }}
            onChangeLang={(nextLang) =>
              commitDoc((prev) => ({
                ...prev,
                defaults: { ...prev.defaults, spellLang: nextLang },
              }))
            }
            onApplyFix={(issue: SpellGrammarIssue, replacement: string) => {
              commitDoc((prev) => ({
                ...prev,
                blocks: prev.blocks.map((b) =>
                  b.id === issue.blockId ? applySuggestionToBlock(b, issue.word, replacement) : b
                ),
              }));
            }}
            onFixAll={(issuesToFix: SpellGrammarIssue[]) => {
              commitDoc((prev) => {
                const byBlock = new Map<string, SpellGrammarIssue[]>();
                issuesToFix.forEach((iss) => {
                  const arr = byBlock.get(iss.blockId) ?? [];
                  arr.push(iss);
                  byBlock.set(iss.blockId, arr);
                });
                return {
                  ...prev,
                  blocks: prev.blocks.map((b) => {
                    const list = byBlock.get(b.id);
                    if (!list) return b;
                    let cur = b;
                    for (const iss of list) {
                      if (iss.suggestions[0]) {
                        cur = applySuggestionToBlock(cur, iss.word, iss.suggestions[0]);
                      }
                    }
                    return cur;
                  }),
                };
              });
            }}
            onJumpToBlock={(blockId) => {
              setActiveBlockId(blockId);
              const el = document.querySelector(`[data-block-id="${blockId}"]`) as HTMLElement | null;
              el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
            onClose={() => setShowSpellCheck(false)}
          />
        )}
        {showCommentsDrawer && (
          <CommentsDrawer
            comments={doc.comments ?? []}
            activeBlockId={activeBlockId}
            onAddComment={(blockId, author, text) =>
              commitDoc((prev) => ({
                ...prev,
                comments: [
                  {
                    id: nextId('cmt'),
                    blockId,
                    author,
                    text,
                    createdAt: new Date().toISOString(),
                    resolved: false,
                  },
                  ...(prev.comments ?? []),
                ],
              }))
            }
            onToggleResolve={(commentId) =>
              commitDoc((prev) => ({
                ...prev,
                comments: (prev.comments ?? []).map((c) =>
                  c.id === commentId ? { ...c, resolved: !c.resolved } : c
                ),
              }))
            }
            onDeleteComment={(commentId) =>
              commitDoc((prev) => ({
                ...prev,
                comments: (prev.comments ?? []).filter((c) => c.id !== commentId),
              }))
            }
            onJumpToBlock={(blockId) => {
              setActiveBlockId(blockId);
              const el = document.querySelector<HTMLElement>(`[data-wrap-block-id="${blockId}"]`);
              el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }}
            onClose={() => setShowCommentsDrawer(false)}
          />
        )}
      </div>

      {/* Hidden Offscreen Measurement Sandbox for Accurate Pagination */}
      <div
        ref={measureRef}
        className="measure-sandbox"
        style={{
          width: `${geometry.contentWidthPx}px`,
          fontFamily: doc.defaults.fontFamily,
          color: doc.defaults.textColor,
        }}
      >
        {doc.blocks.map((block) => (
          <div key={block.id} data-measure-block-id={block.id}>
            <BlockRenderer
              block={block}
              defaults={doc.defaults}
              headingNumber={headingNumbers[block.id]}
              paragraphNumber={paragraphNumbers[block.id]}
              tocEntries={block.type === 'toc' ? (resolvedTocMap[block.id] ?? tocEntries) : tocEntries}
              activeCell={null}
              allTables={allTables}
              onSelectCell={() => {}}
              onFocusBlock={() => {}}
              onUpdateBlock={() => {}}
              isMeasurement
            />
          </div>
        ))}
      </div>

      {/* Bottom Status Bar */}
      <footer className="status-bar no-print">
        <div className="status-bar-left">
          <span>
            <strong>{pages.length}</strong> {pages.length === 1 ? 'Page' : 'Pages'} ({doc.pageSetup.size}{' '}
            {doc.pageSetup.orientation})
          </span>
          <span>
            <strong>{stats.words}</strong> Words
          </span>
          <span>
            <strong>{stats.tables}</strong> Tables
          </span>
          <span>
            Checkboxes: <strong style={{ color: '#15803d' }}>✓ {stats.checked}</strong> /{' '}
            <strong style={{ color: '#b91c1c' }}>✗ {stats.crossed}</strong>
          </span>
          <span>Numbering: <strong>{pageNumRangeText}</strong></span>
          {freeMoveWarnings.length > 0 && (
            <span style={{ color: '#dc2626', fontWeight: 700 }} title={freeMoveWarnings.join('\n')}>
              ⚠ {freeMoveWarnings[0]}
            </span>
          )}
          {swapPendingCell && (
            <span style={{ color: '#d97706', fontWeight: 700 }}>
              Swap Mode: Click any target cell in the table to swap with it (or click Cancel Swap)
            </span>
          )}
        </div>

        <div className="status-bar-right">
          <button
            type="button"
            className="tool-btn"
            style={{ height: 20 }}
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(2))))}
            title="Zoom Out"
          >
            <ZoomOut size={12} />
          </button>
          <span style={{ minWidth: 38, textAlign: 'center', fontWeight: 600 }}>{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="tool-btn"
            style={{ height: 20 }}
            onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
            title="Zoom In"
          >
            <ZoomIn size={12} />
          </button>
          <button
            type="button"
            className="tool-btn"
            style={{ height: 20 }}
            onClick={() => setZoom(1)}
          >
            100%
          </button>
        </div>
      </footer>

      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}
      {showTemplates && (
        <TemplatesModal
          onSelect={(newDoc) => {
            guardUnsavedChanges('load a new template', () => {
              replaceDocClean(newDoc);
            });
          }}
          onClose={() => setShowTemplates(false)}
        />
      )}
      {selectedBlockIds.length > 0 && (
        <div className="multi-select-banner no-print">
          <span>{selectedBlockIds.length} block(s) selected</span>
          <button
            type="button"
            className="pp-btn"
            style={{ padding: '2px 8px', fontSize: 11 }}
            onClick={() => {
              const first = doc.blocks.find((b) => b.id === selectedBlockIds[0]);
              if (first) copyBlock(first.id);
            }}
          >
            <Copy size={11} /> Copy
          </button>
          <button
            type="button"
            className="pp-btn"
            style={{ padding: '2px 8px', fontSize: 11, background: '#dc2626', borderColor: '#b91c1c', color: '#fff' }}
            onClick={() => {
              const killSet = new Set(selectedBlockIds);
              commitDoc((prev) => {
                const kept = prev.blocks.filter((b) => !killSet.has(b.id));
                return {
                  ...prev,
                  blocks:
                    kept.length > 0
                      ? kept
                      : [{ id: nextId('p'), type: 'paragraph', html: '', align: 'left', listType: 'none', indent: 0 }],
                };
              });
              setSelectedBlockIds([]);
              setActiveBlockId(null);
            }}
          >
            <Trash2 size={11} /> Delete All
          </button>
          <button
            type="button"
            className="pp-btn"
            style={{ padding: '2px 8px', fontSize: 11 }}
            onClick={() => setSelectedBlockIds([])}
          >
            Clear (Esc)
          </button>
        </div>
      )}

      {showCoverDesigner && (
        <CoverDesignerModal
          existingCover={(doc.blocks.find((b) => b.type === 'cover') as CoverBlock | undefined) ?? null}
          defaults={doc.defaults}
          documentTitle={doc.title}
          onApply={(cover, insertAtTop) => {
            commitDoc((prev) => {
              if (insertAtTop) {
                const nextBlocks: DocBlock[] =
                  prev.blocks[0]?.type === 'pagebreak'
                    ? [cover, ...prev.blocks]
                    : [cover, { id: nextId('pb'), type: 'pagebreak' }, ...prev.blocks];
                return { ...prev, blocks: nextBlocks };
              }
              return {
                ...prev,
                blocks: prev.blocks.map((b) => (b.id === cover.id ? cover : b)),
              };
            });
            setActiveBlockId(cover.id);
          }}
          onClose={() => setShowCoverDesigner(false)}
        />
      )}

      {pasteSpecialState && (
        <div className="paste-special-chip no-print">
          <span>Paste Special:</span>
          <button
            type="button"
            className="pp-btn active"
            style={{ padding: '2px 7px', fontSize: 11 }}
            onClick={() => setPasteSpecialState(null)}
          >
            Keep Source
          </button>
          <button
            type="button"
            className="pp-btn"
            style={{ padding: '2px 7px', fontSize: 11 }}
            onClick={() => {
              const idSet = new Set(pasteSpecialState.blockIds);
              commitDoc((prev) => ({
                ...prev,
                blocks: prev.blocks.map((b) => {
                  if (!idSet.has(b.id)) return b;
                  if (b.type === 'paragraph' || b.type === 'heading') {
                    return {
                      ...b,
                      fontFamily: undefined,
                      fontSize: undefined,
                      color: undefined,
                      html: stripHtmlToText(b.html),
                    };
                  }
                  if (b.type === 'table') {
                    return {
                      ...b,
                      hasHeaderRow: true,
                      striped: true,
                      rows: b.rows.map((row) =>
                        row.map((c) => ({
                          ...c,
                          bgColor: undefined,
                          color: undefined,
                          fontFamily: undefined,
                          fontSize: undefined,
                        }))
                      ),
                    };
                  }
                  return b;
                }),
              }));
              setPasteSpecialState(null);
            }}
          >
            Match Theme
          </button>
          <button
            type="button"
            className="pp-btn"
            style={{ padding: '2px 7px', fontSize: 11 }}
            onClick={() => {
              const idSet = new Set(pasteSpecialState.blockIds);
              const plainParas: DocBlock[] = (pasteSpecialState.rawPlain || '')
                .split(/\r?\n\s*\r?\n/)
                .filter((p) => p.trim())
                .map((p) => ({
                  id: nextId('p'),
                  type: 'paragraph' as const,
                  html: p.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\r?\n/g, '<br>'),
                  align: 'left' as const,
                  listType: 'none' as const,
                  indent: 0,
                }));
              if (plainParas.length > 0) {
                commitDoc((prev) => {
                  const firstIdx = prev.blocks.findIndex((b) => idSet.has(b.id));
                  const filtered = prev.blocks.filter((b) => !idSet.has(b.id));
                  filtered.splice(firstIdx >= 0 ? firstIdx : filtered.length, 0, ...plainParas);
                  return { ...prev, blocks: filtered };
                });
              }
              setPasteSpecialState(null);
            }}
          >
            Plain Text
          </button>
          <button
            type="button"
            className="pp-btn"
            style={{ padding: '2px 5px', fontSize: 11 }}
            onClick={() => setPasteSpecialState(null)}
          >
            ×
          </button>
        </div>
      )}

      {showVersionHistory && (
        <VersionHistoryModal
          currentDoc={doc}
          onRestore={(restoredDoc) => commitDoc(() => restoredDoc)}
          onClose={() => setShowVersionHistory(false)}
        />
      )}

      {showPrintPreview && (
        <PrintPreviewModal
          doc={doc}
          pages={pages}
          pagesContainerRef={pagesContainerRef}
          freeMoveWarnings={freeMoveWarnings}
          initialPage={effectiveActivePage}
          onFlipPageOrientation={handleFlipSinglePageOrientation}
          onExecutePrint={(opts, directPdf) => void executePrintWithOptions(opts, directPdf)}
          onExportWord={() => exportWordDocHtml(doc, pagesContainerRef.current)}
          onExportExcel={() => exportExcelWorkbook(doc)}
          onClose={() => setShowPrintPreview(false)}
        />
      )}
      {showCompleteIndex && (
        <CompleteIndexModal
          totalPages={pages.length}
          hasExistingToc={doc.blocks.some((b) => b.type === 'toc')}
          defaultAfterPage={doc.indexAfterPage ?? (doc.blocks[0]?.type === 'cover' ? 1 : 0)}
          indexedHeadingCount={doc.blocks.filter((b) => b.type === 'heading' && b.includeInIndex !== false).length}
          warnings={freeMoveWarnings}
          onConfirm={(opts) => {
            finalizeDocumentWithIndex(opts);
            setShowCompleteIndex(false);
          }}
          onClose={() => setShowCompleteIndex(false)}
        />
      )}
      {pendingDiscardAction && (
        <UnsavedChangesModal
          actionLabel={pendingDiscardAction.label}
          onSaveAndProceed={async () => {
            const ok = await handleSaveRfg();
            if (ok) {
              const fn = pendingDiscardAction.run;
              setPendingDiscardAction(null);
              fn();
            }
          }}
          onDiscardAndProceed={() => {
            const fn = pendingDiscardAction.run;
            setPendingDiscardAction(null);
            fn();
          }}
          onCancel={() => setPendingDiscardAction(null)}
        />
      )}
      {showFindReplace && (
        <FindReplaceModal onFindReplace={handleFindReplace} onClose={() => setShowFindReplace(false)} />
      )}
      {showWatermarkModal && (
        <WatermarkModal
          watermark={activeWatermark}
          totalPages={pages.length}
          onChange={updateWatermark}
          onClose={() => setShowWatermarkModal(false)}
        />
      )}
      {showFormulaHelp && <FormulaHelpModal onClose={() => setShowFormulaHelp(false)} />}
      {showAbout && <AboutModal onClose={() => setShowAbout(false)} />}
      {showDocImport && (
        <DocumentImportModal
          hasActiveTable={Boolean(activeTable)}
          initialExternalFile={externalImportFile}
          onInsertIntoActiveTable={(scannedTable) => {
            if (!activeTable) return;
            const startR = activeCell?.blockId === activeTable.id ? activeCell.row : 0;
            const startC = activeCell?.blockId === activeTable.id ? activeCell.col : 0;
            const neededRows = startR + scannedTable.rows.length;
            const currentCols = activeTable.rows[0]?.length ?? 0;
            const neededCols = Math.max(currentCols, startC + (scannedTable.rows[0]?.length ?? 0));

            const mergedRows = activeTable.rows.map((r) => [...r]);
            while (mergedRows.length < neededRows) {
              mergedRows.push(
                Array.from({ length: neededCols }, () => createCell())
              );
            }
            for (let r = 0; r < mergedRows.length; r++) {
              while (mergedRows[r].length < neededCols) {
                mergedRows[r].push(createCell());
              }
            }
            scannedTable.rows.forEach((sRow, dr) => {
              sRow.forEach((sCell, dc) => {
                mergedRows[startR + dr][startC + dc] = { ...sCell };
              });
            });
            const colWidths =
              neededCols > currentCols
                ? Array.from({ length: neededCols }, () => Number((100 / neededCols).toFixed(2)))
                : activeTable.colWidths;
            updateBlock({ ...activeTable, colWidths, rows: mergedRows });
          }}
          onInsertBlocks={(imported, mode) => {
            if (imported.length === 0) return;
            commitDoc((prev) => {
              if (mode === 'replace') {
                return { ...prev, blocks: imported };
              }
              const idx = activeBlockId ? prev.blocks.findIndex((b) => b.id === activeBlockId) : -1;
              const copy = [...prev.blocks];
              if (idx >= 0) copy.splice(idx + 1, 0, ...imported);
              else copy.push(...imported);
              return { ...prev, blocks: copy };
            });
            setActiveBlockId(imported[0].id);
          }}
          onClose={() => {
            setShowDocImport(false);
            setExternalImportFile(null);
          }}
        />
      )}
      {showBatchGenerator && (
        <BatchReportModal
          currentDoc={doc}
          onLoadSingleBatchDoc={(batchDoc) => {
            commitDoc(() => batchDoc);
            setActiveBlockId(null);
            setActiveCell(null);
            setSelectedRange(null);
          }}
          onClose={() => setShowBatchGenerator(false)}
        />
      )}
      {showCombineTables && (
        <CombineTablesModal
          tables={allTables}
          initialTableAId={combineTablesInitId ?? activeTable?.id ?? null}
          onCombine={({ tableAId, tableBId, mode, caption, includeSubCaptionRow, removeTableB }) => {
            commitDoc((prev) => {
              const tA = prev.blocks.find((b) => b.id === tableAId && b.type === 'table') as TableBlock | undefined;
              const tB = prev.blocks.find((b) => b.id === tableBId && b.type === 'table') as TableBlock | undefined;
              if (!tA || !tB) return prev;
              const combined = combineTwoTables(tA, tB, {
                mode,
                caption,
                includeSubCaptionRow,
              });
              const nextBlocks = prev.blocks
                .filter((b) => !(removeTableB && b.id === tableBId))
                .map((b) => (b.id === tableAId ? combined : b));
              return { ...prev, blocks: nextBlocks };
            });
            setActiveBlockId(tableAId);
            setActiveCell(null);
            setSelectedRange(null);
          }}
          onClose={() => setShowCombineTables(false)}
        />
      )}
      {templateLibState.open && (
        <TemplateLibraryModal
          currentDoc={doc}
          initialSaveMode={templateLibState.mode}
          initialSaveTable={templateLibState.table ?? null}
          onInsertBlock={(blk) => insertBlockAfterActive(blk)}
          onLoadReport={(nextDoc) => {
            commitDoc(() => nextDoc);
            setActiveBlockId(null);
            setActiveCell(null);
            setSelectedRange(null);
          }}
          onClose={() => setTemplateLibState({ open: false, mode: 'browse', table: null })}
        />
      )}

      {/* Universal Right-Click Context Menu for Headings, Paragraphs, Text Boxes, Index (TOC), Figures & All Elements */}
      {blockContextMenu && (() => {
        const ctxBlock = doc.blocks.find((b) => b.id === blockContextMenu.blockId);
        if (!ctxBlock) return null;
        const primaryToc = doc.blocks.find((b) => b.type === 'toc') as TocBlock | undefined;
        const inManualIndex = Boolean(primaryToc?.manualBlockIds?.includes(ctxBlock.id));
        const isTextLike = ctxBlock.type === 'heading' || ctxBlock.type === 'paragraph' || ctxBlock.type === 'textbox';

        return (
          <div
            ref={blockMenuRef}
            className="popover-menu no-print universal-context-menu"
            style={{
              position: 'fixed',
              left: blockContextMenu.x,
              top: blockContextMenu.y,
              width: 240,
              zIndex: 450,
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              maxHeight: '80vh',
              overflowY: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 10.5, fontWeight: 700, color: '#64748b', padding: '2px 6px', textTransform: 'uppercase' }}>
              {ctxBlock.type} Element Actions
            </div>

            {isTextLike && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 3, padding: '2px 4px' }}>
                  <button
                    type="button"
                    className="tool-btn"
                    title="Bold"
                    onClick={() => {
                      applyInlineCommand('bold');
                      setBlockContextMenu(null);
                    }}
                  >
                    <strong>B</strong>
                  </button>
                  <button
                    type="button"
                    className="tool-btn"
                    title="Italic"
                    onClick={() => {
                      applyInlineCommand('italic');
                      setBlockContextMenu(null);
                    }}
                  >
                    <em>I</em>
                  </button>
                  <button
                    type="button"
                    className="tool-btn"
                    title="Font Size +1pt"
                    onClick={() => {
                      const cur = ctxBlock.fontSize ?? doc.defaults.baseFontSize;
                      updateBlock({ ...ctxBlock, fontSize: Math.min(48, cur + 1) });
                      setBlockContextMenu(null);
                    }}
                  >
                    A+
                  </button>
                  <button
                    type="button"
                    className="tool-btn"
                    title="Font Size -1pt"
                    onClick={() => {
                      const cur = ctxBlock.fontSize ?? doc.defaults.baseFontSize;
                      updateBlock({ ...ctxBlock, fontSize: Math.max(7, cur - 1) });
                      setBlockContextMenu(null);
                    }}
                  >
                    A-
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 3, padding: '2px 4px' }}>
                  {(['left', 'center', 'right'] as const).map((al) => (
                    <button
                      key={al}
                      type="button"
                      className={`tool-btn ${ctxBlock.align === al ? 'active' : ''}`}
                      style={{ fontSize: 11 }}
                      onClick={() => {
                        updateBlock({ ...ctxBlock, align: al });
                        setBlockContextMenu(null);
                      }}
                    >
                      {al}
                    </button>
                  ))}
                </div>
              </>
            )}

            {(ctxBlock.type === 'heading' || ctxBlock.type === 'paragraph') && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 2, padding: '2px 4px' }}>
                {([1, 2, 3] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    className={`tool-btn ${ctxBlock.type === 'heading' && ctxBlock.level === lvl ? 'active' : ''}`}
                    style={{ fontSize: 11 }}
                    onClick={() => {
                      updateBlock({
                        id: ctxBlock.id,
                        type: 'heading',
                        level: lvl,
                        html: ctxBlock.html,
                        align: ctxBlock.align,
                        fontFamily: ctxBlock.fontFamily,
                        fontSize: ctxBlock.fontSize,
                        color: ctxBlock.color,
                      });
                      setBlockContextMenu(null);
                    }}
                  >
                    H{lvl}
                  </button>
                ))}
                <button
                  type="button"
                  className={`tool-btn ${ctxBlock.type === 'paragraph' ? 'active' : ''}`}
                  style={{ fontSize: 11 }}
                  onClick={() => {
                    updateBlock({
                      id: ctxBlock.id,
                      type: 'paragraph',
                      html: ctxBlock.html,
                      align: ctxBlock.align,
                      fontFamily: ctxBlock.fontFamily,
                      fontSize: ctxBlock.fontSize,
                      color: ctxBlock.color,
                      listType: 'none',
                      indent: 0,
                    });
                    setBlockContextMenu(null);
                  }}
                >
                  Text
                </button>
              </div>
            )}

            {ctxBlock.type === 'heading' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 3, padding: '2px 4px' }}>
                <button
                  type="button"
                  className={`tool-btn ${ctxBlock.numberless ? 'active' : ''}`}
                  style={{ fontSize: 11 }}
                  onClick={() => {
                    updateBlock({ ...ctxBlock, numberless: !ctxBlock.numberless });
                    setBlockContextMenu(null);
                  }}
                >
                  {ctxBlock.numberless ? '✓ Numberless' : 'No-# Heading'}
                </button>
                <button
                  type="button"
                  className={`tool-btn ${ctxBlock.includeInIndex === false ? 'danger' : ''}`}
                  style={{ fontSize: 11 }}
                  onClick={() => {
                    updateBlock({ ...ctxBlock, includeInIndex: ctxBlock.includeInIndex === false ? true : false });
                    setBlockContextMenu(null);
                  }}
                >
                  {ctxBlock.includeInIndex === false ? '+ Allow Index' : '⊘ Skip Index'}
                </button>
              </div>
            )}

            {(ctxBlock.type === 'heading' || ctxBlock.type === 'paragraph' || ctxBlock.type === 'table') && (
              <button
                type="button"
                className="tool-btn"
                style={{ justifyContent: 'flex-start', fontWeight: 600, color: '#1d4ed8' }}
                onClick={() => {
                  toggleBlockInManualIndex(ctxBlock.id);
                  setBlockContextMenu(null);
                }}
              >
                {primaryToc?.autoUpdate === false && inManualIndex
                  ? '✓ Remove from Index (TOC)'
                  : '+ Add Heading / Item to Index (TOC)'}
              </button>
            )}

            {ctxBlock.type === 'toc' && (
              <>
                <button
                  type="button"
                  className="tool-btn"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    const toc = ctxBlock as TocBlock;
                    if (!toc.locked) {
                      updateBlock({
                        ...toc,
                        locked: true,
                        frozenEntries: resolvedTocMap[toc.id] ?? tocEntries,
                      });
                    } else {
                      updateBlock({ ...toc, locked: false, frozenEntries: undefined });
                    }
                    setBlockContextMenu(null);
                  }}
                >
                  {(ctxBlock as TocBlock).locked ? '🔓 Unlock Index Page' : '🔒 Lock Index Page'}
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  style={{ justifyContent: 'flex-start' }}
                  disabled={Boolean((ctxBlock as TocBlock).locked)}
                  onClick={() => {
                    const toc = ctxBlock as TocBlock;
                    const isAuto = toc.autoUpdate !== false;
                    updateBlock({
                      ...toc,
                      autoUpdate: !isAuto,
                      manualBlockIds:
                        isAuto && (!toc.manualBlockIds || toc.manualBlockIds.length === 0)
                          ? (resolvedTocMap[toc.id] ?? tocEntries).map((ent) => ent.blockId)
                          : toc.manualBlockIds,
                    });
                    setBlockContextMenu(null);
                  }}
                >
                  {(ctxBlock as TocBlock).autoUpdate !== false
                    ? 'Switch Index to Manual Mode'
                    : 'Switch Index to Auto-Update Mode'}
                </button>
                <button
                  type="button"
                  className="tool-btn"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    insertBlockRelative(ctxBlock.id, 'after', { id: nextId('pb'), type: 'pagebreak' });
                    setBlockContextMenu(null);
                  }}
                >
                  + Insert Page Break After Index
                </button>
              </>
            )}

            <hr style={{ width: '100%', border: 'none', borderTop: '1px solid #e2e8f0', margin: '2px 0' }} />

            <button
              type="button"
              className="tool-btn"
              style={{ justifyContent: 'flex-start' }}
              onClick={() => {
                if (copiedFormat) {
                  applyCopiedFormatToBlock(ctxBlock.id);
                } else {
                  setActiveBlockId(ctxBlock.id);
                  captureFormatFromActive();
                }
                setBlockContextMenu(null);
              }}
            >
              {copiedFormat ? '🖌 Apply Copied Format Here' : '🖌 Copy Style (Format Painter)'}
            </button>
            <button
              type="button"
              className="tool-btn"
              style={{ justifyContent: 'flex-start' }}
              onClick={() => {
                copyBlock(ctxBlock.id);
                setBlockContextMenu(null);
              }}
            >
              Copy Block (Ctrl+Alt+C)
            </button>
            <button
              type="button"
              className="tool-btn"
              style={{ justifyContent: 'flex-start' }}
              disabled={doc.blocks.length <= 1}
              onClick={() => {
                cutBlock(ctxBlock.id);
                setBlockContextMenu(null);
              }}
            >
              Cut Block (Ctrl+Alt+X)
            </button>
            {blockClipboard && (
              <button
                type="button"
                className="tool-btn"
                style={{ justifyContent: 'flex-start', color: '#1d4ed8', fontWeight: 600 }}
                onClick={() => {
                  pasteBlockRelative(ctxBlock.id, 'after');
                  setBlockContextMenu(null);
                }}
              >
                Paste Copied Block Below
              </button>
            )}
            <button
              type="button"
              className="tool-btn"
              style={{ justifyContent: 'flex-start' }}
              onClick={() => {
                setActiveBlockId(ctxBlock.id);
                setShowCommentsDrawer(true);
                setBlockContextMenu(null);
              }}
            >
              + Add Review Comment
            </button>
            <button
              type="button"
              className="tool-btn"
              style={{ justifyContent: 'flex-start' }}
              onClick={() => {
                const cur = pages.find((p) => p.slices.some((s) => s.blockId === ctxBlock.id));
                if (cur && cur.physicalPage < pages.length) {
                  moveBlockToPhysicalPage(ctxBlock.id, cur.physicalPage + 1);
                } else {
                  insertBlockRelative(ctxBlock.id, 'before', { id: nextId('pb'), type: 'pagebreak' });
                }
                setBlockContextMenu(null);
              }}
            >
              Move Element to Next Page →
            </button>
            <button
              type="button"
              className="tool-btn danger"
              style={{ justifyContent: 'flex-start' }}
              disabled={doc.blocks.length <= 1}
              onClick={() => {
                deleteBlock(ctxBlock.id);
                setBlockContextMenu(null);
              }}
            >
              Delete Element (Delete)
            </button>
          </div>
        );
      })()}
    </div>
  );
}

export default App;
