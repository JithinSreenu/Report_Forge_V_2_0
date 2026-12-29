import { describe, expect, it } from 'vitest';
import { convertHtmlToBlocks, convertRawTextToBlocks } from '../documentImporter';
import { detectAutoRange, extractReferencedCellKeys, filterFormulaCatalog } from '../formulaCatalog';
import { evaluateCellValidation, evaluateTable, shiftFormulaReferences } from '../formulaEngine';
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
} from '../paginationEngine';
import { buildTableFromVisionGrid, cluster1DLines, reconstructMixedLayoutWithVisionGrid } from '../visionTableOcr';
import { normalizeEngineeringSymbols } from '../offlineOcr';
import {
  applySuggestionToBlock,
  autoCorrectDocument,
  autoCorrectHtml,
  autoCorrectText,
  scanDocumentSpellingAndGrammar,
  scanTextForIssues,
  suggestSimilarWords,
} from '../spellingGrammar';
import { instantiateBatchDocument } from '../batchGenerator';
import {
  parseClipboardTableData,
  parseTesseractTsvToTokens,
  reconstructBlocksFromSpatialTokens,
} from '../spatialTableParser';
import {
  combineTwoTables,
  createCell,
  createRevisionBlock,
  createTableBlock,
  deleteTableRow,
  fillDownTableColumn,
  findNextVisibleCell,
  getEffectiveHeaderRowCount,
  insertTableColumn,
  insertTableRow,
  isTableHeaderRow,
  mergeTableCells,
  moveTableColumn,
  moveTableRow,
  promoteRowToFirstHeading,
  shiftTableCell,
  splitTableBlockIntoTwo,
  splitTableCell,
  swapTableCells,
  toggleTableHeaderRow,
} from '../tableOps';
import { createPureBlankPageDocument, createStandardReportDocument } from '../../data/defaultReport';
import {
  parseRichClipboardBlocks,
  parseRichClipboardTable,
  serializeTableSelectionToRichHtml,
} from '../clipboardRichParser';
import { buildExcelWorkbookXml } from '../exportHelpers';
import { parsePageRange, runPreFlightChecks } from '../printHelpers';
import { encodeCode128B } from '../code128';
import {
  DEFAULT_TEMPLATE_CLASSES,
  addTemplateClass,
  instantiateReportFromTemplate,
  loadTemplateClasses,
  removeTemplateClass,
  resetDocumentVariableValues,
  resolveTableMainHeading,
} from '../templateLibrary';

describe('Excel-like Formula Engine', () => {
  it('evaluates arithmetic, SUM, AVERAGE, IF, and percentage formats', () => {
    const table = createTableBlock(4, 4, {
      headers: ['Item', 'Qty', 'Price', 'Total'],
    });
    table.rows[1][1].raw = '3';
    table.rows[1][2].raw = '100';
    table.rows[1][3].raw = '=B2*C2';

    table.rows[2][1].raw = '2';
    table.rows[2][2].raw = '250';
    table.rows[2][3].raw = '=B3*C3';

    table.rows[3][1].raw = '=SUM(B2:B3)';
    table.rows[3][2].raw = '=AVERAGE(C2:C3)';
    table.rows[3][3].raw = '=SUM(D2:D3)';

    const ev = evaluateTable(table.rows);
    expect(ev[1][3].value).toBe(300);
    expect(ev[2][3].value).toBe(500);
    expect(ev[3][1].value).toBe(5);
    expect(ev[3][2].value).toBe(175);
    expect(ev[3][3].value).toBe(800);
  });

  it('evaluates CHECKED, CROSSED, and PASSRATE over checkbox cells', () => {
    const rows = [
      [createCell({ raw: 'Check' }), createCell({ raw: 'Stat' })],
      [createCell({ kind: 'checkbox', checkState: 'checked' }), createCell({ raw: '' })],
      [createCell({ kind: 'checkbox', checkState: 'checked' }), createCell({ raw: '' })],
      [createCell({ kind: 'checkbox', checkState: 'crossed' }), createCell({ raw: '' })],
      [createCell({ kind: 'checkbox', checkState: 'unchecked' }), createCell({ raw: '' })],
      [createCell({ raw: '=CHECKED(A2:A5)' }), createCell({ raw: '=PASSRATE(A2:A5)' })],
    ];
    rows[5][1].numberFormat = 'percent';
    const ev = evaluateTable(rows);
    expect(ev[5][0].value).toBe(2);
    expect(ev[5][1].display).toBe('66.67%');
  });

  it('detects cyclic references and division by zero', () => {
    const rows = [
      [createCell({ raw: '=B1' }), createCell({ raw: '=A1' }), createCell({ raw: '=10/0' })],
    ];
    const ev = evaluateTable(rows);
    expect(ev[0][0].error).toBe('#CYCLE!');
    expect(ev[0][2].error).toBe('#DIV/0!');
  });
});

describe('Table Row/Column Insertion & Formula Reference Shifting', () => {
  it('shifts formula references when inserting intermediate, first, and last rows/columns', () => {
    expect(shiftFormulaReferences('=SUM(B2:B4)', 'row', 2, 1)).toBe('=SUM(B2:B5)');
    expect(shiftFormulaReferences('=B2*C2', 'col', 1, 1)).toBe('=C2*D2');

    let tbl = createTableBlock(4, 3, { headers: ['Name', 'Val', 'Double'] });
    tbl.rows[1][1].raw = '10';
    tbl.rows[1][2].raw = '=B2*2';
    tbl.rows[2][1].raw = '20';
    tbl.rows[2][2].raw = '=B3*2';
    tbl.rows[3][1].raw = '=SUM(B2:B3)';
    tbl.rows[3][2].raw = '=SUM(C2:C3)';

    // Insert intermediate row below row index 1 (at index 2)
    tbl = insertTableRow(tbl, 'below', 1);
    expect(tbl.rows.length).toBe(5);
    expect(tbl.rows[4][1].raw).toBe('=SUM(B2:B4)');

    // Insert column at first (index 0)
    tbl = insertTableColumn(tbl, 'first', 0);
    expect(tbl.rows[0].length).toBe(4);
    expect(tbl.rows[4][2].raw).toBe('=SUM(C2:C4)');

    // Delete intermediate row
    tbl = deleteTableRow(tbl, 2);
    expect(tbl.rows.length).toBe(4);
    expect(tbl.rows[3][2].raw).toBe('=SUM(C2:C3)');
  });
});

describe('Page Numbering Start/End Range', () => {
  it('honors startFromPage, endAtPage, startNumber, and format', () => {
    const cfg = {
      enabled: true,
      startFromPage: 2,
      endAtPage: 4,
      startNumber: 1,
      format: 'page-of' as const,
      position: 'footer-right' as const,
      prefix: '',
      suffix: '',
    };

    expect(computePageNumberLabel(1, 5, cfg)).toBeNull();
    expect(computePageNumberLabel(2, 5, cfg)).toBe('Page 1 of 3');
    expect(computePageNumberLabel(3, 5, cfg)).toBe('Page 2 of 3');
    expect(computePageNumberLabel(4, 5, cfg)).toBe('Page 3 of 3');
    expect(computePageNumberLabel(5, 5, cfg)).toBeNull();
  });
});

describe('Formula Catalog, Autocomplete & AutoSum Range Detection', () => {
  it('filters formulas by prefix and detects vertical/horizontal numeric ranges', () => {
    expect(filterFormulaCatalog('=su').map((f) => f.name)).toContain('SUM');
    expect(filterFormulaCatalog('=pass').map((f) => f.name)).toContain('PASSRATE');

    const tbl = createTableBlock(4, 3);
    tbl.rows[1][1].raw = '10';
    tbl.rows[2][1].raw = '20';
    expect(detectAutoRange(tbl.rows, 3, 1)).toBe('B2:B3');

    const refs = extractReferencedCellKeys('=SUM(B2:B3)+C1');
    expect(refs.has('1:1')).toBe(true);
    expect(refs.has('2:1')).toBe(true);
    expect(refs.has('0:2')).toBe(true);
  });
});

describe('Cell, Row, Column Swap/Shift & Custom Page Sizes', () => {
  it('swaps and shifts individual cells, rows, and columns with formula remapping', () => {
    let tbl = createTableBlock(3, 3, { headers: ['Name', 'Qty', 'Total'] });
    tbl.rows[1][0].raw = 'Alpha';
    tbl.rows[1][1].raw = '10';
    tbl.rows[1][2].raw = '=B2*2';
    tbl.rows[2][0].raw = 'Beta';
    tbl.rows[2][1].raw = '20';
    tbl.rows[2][2].raw = '=B3*2';

    // Swap individual cells A2 and A3
    tbl = swapTableCells(tbl, 1, 0, 2, 0);
    expect(tbl.rows[1][0].raw).toBe('Beta');
    expect(tbl.rows[2][0].raw).toBe('Alpha');

    // Shift cell B2 down (swaps with B3)
    const shifted = shiftTableCell(tbl, 1, 1, 'down');
    expect(shifted.nextRow).toBe(2);
    expect(shifted.table.rows[1][1].raw).toBe('20');
    expect(shifted.table.rows[2][1].raw).toBe('10');

    // Move row 1 down (remaps B2 <-> B3 in formulas)
    const movedRow = moveTableRow(shifted.table, 1, 'down');
    expect(movedRow.nextRow).toBe(2);
    expect(movedRow.table.rows[2][2].raw).toBe('=B3*2');
    expect(movedRow.table.rows[1][2].raw).toBe('=B2*2');

    // Move column 1 right (swaps Qty and Total and remaps B -> C)
    const movedCol = moveTableColumn(movedRow.table, 1, 'right');
    expect(movedCol.nextCol).toBe(2);
    expect(movedCol.table.rows[0][2].raw).toBe('Qty');
    expect(movedCol.table.rows[1][1].raw).toBe('=C2*2');

    // Range SUM(D2:D5) stays D2:D5 when swapping internal rows 1 and 2 (Excel rows 2 and 3)
    const sumTbl = createTableBlock(6, 4);
    sumTbl.rows[5][3].raw = '=SUM(D2:D5)';
    const afterSwapInsideRange = moveTableRow(sumTbl, 1, 'down');
    expect(afterSwapInsideRange.table.rows[5][3].raw).toBe('=SUM(D2:D5)');
  });

  it('computes standard and custom page dimensions accurately', () => {
    expect(getPageDimensionsMm('A5', 'portrait')).toEqual({ widthMm: 148, heightMm: 210 });
    expect(getPageDimensionsMm('A4', 'landscape')).toEqual({ widthMm: 297, heightMm: 210 });
    expect(getPageDimensionsMm('Custom', 'portrait', { width: 190, height: 260 })).toEqual({
      widthMm: 190,
      heightMm: 260,
    });
  });
});

describe('Document & OCR Text/HTML Converter', () => {
  it('converts raw OCR/text with headings, aligned tables, and checklists into editable blocks', () => {
    const sample = `
1. Inspection Overview
All systems checked below.

Item   Status   Score
Motor  ✓        95
Valve  ✗        40

[x] Safety lock engaged
[ ] Final sign-off pending
`;
    const blocks = convertRawTextToBlocks(sample, { mode: 'auto' });
    expect(blocks.some((b) => b.type === 'heading' && b.html.includes('Inspection Overview'))).toBe(true);
    const tbl = blocks.find((b) => b.type === 'table');
    expect(tbl).toBeDefined();
    if (tbl && tbl.type === 'table') {
      expect(tbl.rows.length).toBe(3);
      expect(tbl.rows[1][1].kind).toBe('checkbox');
      expect(tbl.rows[1][1].checkState).toBe('checked');
      expect(tbl.rows[2][1].checkState).toBe('crossed');
    }
    const chk = blocks.find((b) => b.type === 'checklist');
    expect(chk).toBeDefined();
    if (chk && chk.type === 'checklist') {
      expect(chk.items[0].state).toBe('checked');
      expect(chk.items[1].state).toBe('unchecked');
    }
  });

  it('converts HTML tables and headings into editable blocks', () => {
    const html = '<h1>Summary</h1><p>Hello world</p><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>';
    const blocks = convertHtmlToBlocks(html);
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'table']);
  });
});

describe('Merge/Split Cells, Spatial Table Scan & Aligned Copy/Paste', () => {
  it('merges rectangular cell ranges, skips merged slaves during navigation & formulas, and splits cleanly', () => {
    let tbl = createTableBlock(3, 3, { headers: ['A', 'B', 'C'] });
    tbl.rows[1][0].raw = '10';
    tbl.rows[1][1].raw = '20';
    tbl.rows[2][0].raw = '30';
    tbl.rows[2][2].raw = '=SUM(A2:B3)';

    tbl = mergeTableCells(tbl, {
      blockId: tbl.id,
      startRow: 1,
      startCol: 0,
      endRow: 2,
      endCol: 1,
    });

    expect(tbl.rows[1][0].rowSpan).toBe(2);
    expect(tbl.rows[1][0].colSpan).toBe(2);
    expect(tbl.rows[1][1].mergedInto).toEqual({ r: 1, c: 0 });
    expect(tbl.rows[2][0].mergedInto).toEqual({ r: 1, c: 0 });
    expect(tbl.rows[2][1].mergedInto).toEqual({ r: 1, c: 0 });

    // Navigation right from (1,0) skips merged (1,1) and lands at (1,2)
    expect(findNextVisibleCell(tbl, 1, 0, 'right')).toEqual({ row: 1, col: 2 });

    // Formula engine counts anchor cell (10) once and ignores mergedInto slaves
    const ev = evaluateTable(tbl.rows);
    expect(ev[2][2].value).toBe(10);

    // Unmerge back to 1x1 cells
    tbl = splitTableCell(tbl, 1, 0);
    expect(tbl.rows[1][0].rowSpan).toBeUndefined();
    expect(tbl.rows[1][1].mergedInto).toBeUndefined();
  });

  it('reconstructs exact-column OCR/spatial tables with empty cells and parses aligned clipboard data', () => {
    const tsv = [
      'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
      '5\t1\t1\t1\t1\t1\t20\t20\t45\t14\t95\tItem',
      '5\t1\t1\t1\t1\t2\t180\t20\t55\t14\t95\tStatus',
      '5\t1\t1\t1\t1\t3\t320\t20\t50\t14\t95\tAmount',
      '5\t1\t1\t1\t2\t1\t20\t50\t60\t14\t95\tPump',
      // middle cell intentionally empty on row 2
      '5\t1\t1\t1\t2\t2\t320\t50\t45\t14\t95\t450.00',
      '5\t1\t1\t1\t3\t1\t20\t80\t50\t14\t95\tValve',
      '5\t1\t1\t1\t3\t2\t180\t80\t18\t14\t95\t✓',
      '5\t1\t1\t1\t3\t3\t320\t80\t45\t14\t95\t120.00',
    ].join('\n');

    const tokens = parseTesseractTsvToTokens(tsv);
    const blocks = reconstructBlocksFromSpatialTokens(tokens, { forceTable: true });
    expect(blocks.length).toBe(1);
    const tbl = blocks[0];
    expect(tbl.type).toBe('table');
    if (tbl.type === 'table') {
      expect(tbl.rows.length).toBe(3);
      expect(tbl.rows[0].length).toBe(3);
      expect(tbl.rows[1][0].raw).toBe('Pump');
      expect(tbl.rows[1][1].raw).toBe(''); // Empty middle column preserved!
      expect(tbl.rows[1][2].raw).toBe('450.00');
      expect(tbl.rows[2][1].kind).toBe('checkbox');
      expect(tbl.rows[2][1].checkState).toBe('checked');
    }

    expect(parseClipboardTableData('', 'A\tB\n10\t20')).toEqual([
      ['A', 'B'],
      ['10', '20'],
    ]);
    expect(parseClipboardTableData('', 'Col1,Col2\n1,2')).toEqual([
      ['Col1', 'Col2'],
      ['1', '2'],
    ]);
  });
});

describe('Header/Footer Page Ranges & Next-Version Template Instantiation', () => {
  it('filters header/footer visibility per physical page range', () => {
    const hf = {
      headerEnabled: true,
      headerStartPage: 2,
      headerEndPage: 4,
      headerLeft: 'H',
      headerCenter: '',
      headerRight: '',
      footerEnabled: true,
      footerStartPage: 3,
      footerEndPage: null,
      footerLeft: 'F',
      footerCenter: '',
      footerRight: '',
      differentFirstPage: false,
      showDividerLine: true,
      fontSize: 9,
      color: '#475569',
    };
    expect(shouldRenderHeaderFooterBand(1, hf, 'header')).toBe(false);
    expect(shouldRenderHeaderFooterBand(2, hf, 'header')).toBe(true);
    expect(shouldRenderHeaderFooterBand(4, hf, 'header')).toBe(true);
    expect(shouldRenderHeaderFooterBand(5, hf, 'header')).toBe(false);
    expect(shouldRenderHeaderFooterBand(2, hf, 'footer')).toBe(false);
    expect(shouldRenderHeaderFooterBand(3, hf, 'footer')).toBe(true);
  });

  it('retains fixed blocks/cells/formulas and clears variable values for Next-Version reports', () => {
    const doc = createStandardReportDocument();
    const tbl = doc.blocks.find((b) => b.type === 'table');
    expect(tbl).toBeDefined();
    if (tbl && tbl.type === 'table') {
      tbl.rows[1][0].lockedFixed = true;
    }
    const nextDoc = instantiateReportFromTemplate(
      {
        id: 'tmpl_test',
        name: 'Next Ver Test',
        className: 'QA',
        kind: 'report',
        description: '',
        tags: [],
        searchText: '',
        createdAt: new Date().toISOString(),
        fixedBlockIds: doc.blocks.filter((b) => b.type === 'heading').map((b) => b.id),
        payload: doc,
      },
      { clearVariableValues: true, newVersionLabel: 'v2.0' }
    );
    expect(nextDoc).not.toBeNull();
    const nextTbl = nextDoc!.blocks.find((b) => b.type === 'table');
    if (nextTbl && nextTbl.type === 'table') {
      // Fixed cell retained
      expect(nextTbl.rows[1][0].raw).not.toBe('');
      // Formulas retained in summary/calculated columns
      expect(nextTbl.rows[1][4].raw.startsWith('=')).toBe(true);
      // Variable numeric input cleared
      expect(nextTbl.rows[1][2].raw).toBe('');
    }
    const cover = nextDoc!.blocks.find((b) => b.type === 'cover');
    if (cover && cover.type === 'cover') {
      expect(cover.version).toBe('v2.0');
    }
  });

  it('uses C32, C25, CUSCE, CUSCE-FT classes, supports add/remove classes, and auto-fills table main heading', () => {
    expect(DEFAULT_TEMPLATE_CLASSES).toEqual(['C32', 'C25', 'CUSCE', 'CUSCE-FT']);
    expect(loadTemplateClasses()).toEqual(['C32', 'C25', 'CUSCE', 'CUSCE-FT']);

    const added = addTemplateClass('C40-SP');
    expect(added).toContain('C40-SP');
    const removed = removeTemplateClass('C25');
    expect(removed).not.toContain('C25');
    expect(removed).toContain('CUSCE-FT');

    // Table with caption uses caption as main heading
    const doc = createStandardReportDocument();
    const firstTbl = doc.blocks.find((b) => b.type === 'table');
    expect(firstTbl).toBeDefined();
    if (firstTbl && firstTbl.type === 'table') {
      expect(resolveTableMainHeading(doc, firstTbl)).toContain('Quarterly Resource Allocation');
      // Table without caption uses preceding main heading above the table
      const captionless = { ...firstTbl, caption: '' };
      doc.blocks = doc.blocks.map((b) => (b.id === firstTbl.id ? captionless : b));
      expect(resolveTableMainHeading(doc, captionless)).toBe('Financial & Resource Breakdown');
    }
  });
});

describe('Cross-Table Formulas, Spec Validation, Fill Down, Revision History & Batch Reports', () => {
  it('evaluates cross-table references (T1.B2, SUM(T1.B2:B3)), spec tolerances, and Ctrl+D Fill Down', () => {
    const t1 = createTableBlock(3, 2, { headers: ['Item', 'Val'] });
    t1.rows[1][1].raw = '25';
    t1.rows[2][1].raw = '35';

    let t2 = createTableBlock(4, 3, { headers: ['Metric', 'A', 'B'] });
    t2.rows[1][0].raw = 'Sum T1';
    t2.rows[1][1].raw = '=SUM(T1.B2:B3)';
    t2.rows[1][2].raw = '=B2*2';
    t2.rows[2][1].raw = '15';
    t2.rows[3][1].raw = '80';

    // Fill down formula from C2 (=B2*2) into C3 (=B3*2) and C4 (=B4*2)
    t2 = fillDownTableColumn(t2, {
      blockId: t2.id,
      startRow: 1,
      startCol: 2,
      endRow: 3,
      endCol: 2,
    });
    expect(t2.rows[2][2].raw).toBe('=B3*2');
    expect(t2.rows[3][2].raw).toBe('=B4*2');

    const ev2 = evaluateTable(t2.rows, [t1, t2]);
    expect(ev2[1][1].value).toBe(60);
    expect(ev2[1][2].value).toBe(120);
    expect(ev2[2][2].value).toBe(30);
    expect(ev2[3][2].value).toBe(160);

    // Conditional Spec Validation
    expect(evaluateCellValidation(ev2[2][2], { mode: 'range', min: 10, max: 50 })).toBe('pass');
    expect(evaluateCellValidation(ev2[3][2], { mode: 'range', min: 10, max: 50 })).toBe('fail');
    expect(
      evaluateCellValidation({ display: 'PASS', value: 'PASS', isFormula: false }, { mode: 'passfail' })
    ).toBe('pass');
  });

  it('appends revision history on next-version templates, resets variable values, and batch-instantiates Excel rows', () => {
    const doc = createStandardReportDocument();
    doc.blocks.push(createRevisionBlock());
    const tbl = doc.blocks.find((b) => b.type === 'table');
    if (tbl && tbl.type === 'table') {
      tbl.rows[1][0].lockedFixed = true;
    }

    const reset = resetDocumentVariableValues(doc);
    const rTbl = reset.blocks.find((b) => b.type === 'table');
    if (rTbl && rTbl.type === 'table') {
      expect(rTbl.rows[1][0].raw).not.toBe('');
      expect(rTbl.rows[1][2].raw).toBe('');
      expect(rTbl.rows[1][3].raw).toBe('=B2*C2');
    }

    const nextVer = instantiateReportFromTemplate(
      {
        id: 't_rev',
        name: 'Controlled C32',
        className: 'C32',
        kind: 'report',
        description: '',
        tags: [],
        searchText: '',
        createdAt: new Date().toISOString(),
        fixedBlockIds: [],
        payload: doc,
      },
      { clearVariableValues: true, newVersionLabel: 'v2.0' }
    );
    const revBlk = nextVer?.blocks.find((b) => b.type === 'revision');
    expect(revBlk && revBlk.type === 'revision' ? revBlk.entries.length : 0).toBe(2);

    const batchDoc = instantiateBatchDocument(doc, { DocID: 'UNIT-99', Title: 'Turbine #99', Author: 'Alex' }, 0);
    expect(batchDoc.title).toContain('Turbine #99');
    const cover = batchDoc.blocks.find((b) => b.type === 'cover');
    if (cover && cover.type === 'cover') {
      expect(cover.docId).toBe('UNIT-99');
      expect(cover.author).toBe('Alex');
    }
  });
});

describe('Vision Table Grid Reconstruction & Free-Move Collision Detection', () => {
  it('clusters 1D gridline peaks and reconstructs bordered tables with empty cells, multi-line text, checkboxes, and dark header styling', () => {
    expect(cluster1DLines([10, 11, 12, 50, 51, 120])).toEqual([11, 51, 120]);

    const grid = {
      colBounds: [
        [20, 140],
        [140, 260],
        [260, 380],
      ] as [number, number][],
      rowBounds: [
        [10, 50],
        [50, 100],
        [100, 140],
      ] as [number, number][],
      headerBgHex: '#1e3a8a',
    };

    const tokens = [
      // Row 0 headers
      { text: 'Parameter', x0: 30, y0: 22, x1: 90, y1: 36, conf: 95 },
      { text: 'Status', x0: 170, y0: 22, x1: 210, y1: 36, conf: 95 },
      { text: 'Limit', x0: 325, y0: 22, x1: 360, y1: 36, conf: 95 },
      // Row 1 multi-line in col 0, empty col 1, right-aligned number in col 2
      { text: 'Voltage', x0: 30, y0: 58, x1: 75, y1: 70, conf: 94 },
      { text: 'Tolerance', x0: 30, y0: 76, x1: 85, y1: 88, conf: 94 },
      { text: '24.5', x0: 342, y0: 64, x1: 368, y1: 76, conf: 96 },
      // Row 2 with checkbox
      { text: 'Insulation', x0: 30, y0: 112, x1: 90, y1: 124, conf: 95 },
      { text: '✓', x0: 192, y0: 112, x1: 206, y1: 126, conf: 98 },
      { text: '100', x0: 345, y0: 112, x1: 368, y1: 124, conf: 96 },
    ];

    const table = buildTableFromVisionGrid(tokens, grid, 'Vision Scanned Spec');
    expect(table.caption).toBe('Vision Scanned Spec');
    expect(table.rows.length).toBe(3);
    expect(table.rows[0][0].raw).toBe('Parameter');
    expect(table.rows[0][0].bgColor).toBe('#1e3a8a');
    expect(table.rows[0][0].color).toBe('#ffffff');
    expect(table.rows[1][0].raw).toBe('Voltage\nTolerance');
    expect(table.rows[1][1].raw).toBe('');
    expect(table.rows[2][1].kind).toBe('checkbox');
    expect(table.rows[2][1].checkState).toBe('checked');
    expect(table.rows[1][2].align).toBe('right');
    const widthSum = table.colWidths.reduce((a, b) => a + b, 0);
    expect(Math.abs(widthSum - 100)).toBeLessThan(0.5);
  });

  it('detects out-of-bounds free-move offsets for tables as well as textboxes/images/stamps', () => {
    const doc = createStandardReportDocument();
    const tbl = createTableBlock(2, 2);
    tbl.freePosition = true;
    tbl.offsetX = -150;
    doc.blocks.push(tbl);
    const warnings = detectFreeMoveCollisions(
      doc.blocks,
      doc.pageSetup.headerFooter,
      getPageGeometryPx(doc.pageSetup)
    );
    expect(warnings.some((w) => w.includes('Free-moved table offset'))).toBe(true);
  });

  it('defers TOC creation on initial report, keeps single-page tables intact, breaks long TOC across pages, and supports manual/locked Index', () => {
    const doc = createStandardReportDocument();
    const toc = doc.blocks.find((b) => b.type === 'toc');
    expect(toc).toBeUndefined();

    // 1. Single-page table keep test: paragraph (500px) + table (300px, fits in 700px full page) -> table moves intact to page 2 without splitting
    const pBig = {
      id: 'p_tall',
      type: 'paragraph' as const,
      html: 'Tall section',
      align: 'left' as const,
      listType: 'none' as const,
      indent: 0,
    };
    const tbl = createTableBlock(5, 3);
    tbl.keepOnSinglePage = true;
    const pagesSingle = paginateBlocks(
      [pBig, tbl],
      {
        heights: { p_tall: 500, [tbl.id]: 300 },
        tables: { [tbl.id]: { captionHeight: 24, headerHeight: 36, rowHeights: [36, 52, 52, 52, 52] } },
      },
      700
    );
    expect(pagesSingle.length).toBe(2);
    expect(pagesSingle[1].slices[0].blockId).toBe(tbl.id);
    expect(pagesSingle[1].slices[0].tableRowStart).toBeUndefined();

    // 2. Multi-page TOC auto-break + Index page number suppression
    const tocId = 'toc_long';
    const tocBlk = {
      id: tocId,
      type: 'toc' as const,
      title: 'Index',
      maxLevel: 3 as const,
      showPageNumbers: true,
      dotLeader: true,
      autoUpdate: false,
      locked: false,
      manualBlockIds: ['h1_target'],
    };
    const h1 = { id: 'h1_target', type: 'heading' as const, level: 1 as const, html: 'Selected Manual Heading', align: 'left' as const };
    const h2 = { id: 'h2_excluded', type: 'heading' as const, level: 2 as const, html: 'Excluded Heading', align: 'left' as const };
    const pagesToc = paginateBlocks(
      [tocBlk, h1, h2],
      {
        heights: { [tocId]: 450, h1_target: 40, h2_excluded: 36 },
        tables: {},
        tocs: { [tocId]: { titleHeight: 40, rowHeights: Array.from({ length: 12 }, () => 34) } },
      },
      260
    );
    expect(pagesToc.filter((p) => p.slices.some((s) => s.blockId === tocId)).length).toBeGreaterThan(1);

    const tocPgSet = getTocPhysicalPages(pagesToc, [tocBlk, h1, h2]);
    const pgConfig = { ...doc.pageSetup.pageNumbers, enabled: true, startFromPage: 1, excludeIndexPages: true };
    expect(computePageNumberLabel(1, pagesToc.length, pgConfig, tocPgSet)).toBeNull();

    const manualEntries = getTocEntriesForBlock(tocBlk, [tocBlk, h1, h2], pagesToc, doc.defaults, pgConfig, tocPgSet);
    expect(manualEntries.map((e) => e.blockId)).toEqual(['h1_target']);

    // 3. Mixed layout Vision reconstruction (heading above + bordered grid table with cellOverride + paragraph below)
    const grid = {
      colBounds: [
        [20, 140],
        [140, 260],
      ] as [number, number][],
      rowBounds: [
        [100, 140],
        [140, 180],
      ] as [number, number][],
      headerBgHex: '#1e3a5f',
    };
    const mixed = reconstructMixedLayoutWithVisionGrid(
      [
        { text: '1. Summary Results', x0: 20, y0: 20, x1: 200, y1: 42 },
        { text: 'Metric', x0: 30, y0: 112, x1: 80, y1: 126 },
        { text: 'Score', x0: 160, y0: 112, x1: 200, y1: 126 },
        { text: 'Torque', x0: 30, y0: 152, x1: 80, y1: 166 },
        // intentionally omit col 1 so cellOverride supplies it!
        { text: 'Verified by lab inspector.', x0: 20, y0: 210, x1: 220, y1: 224 },
      ],
      grid,
      { '1:1': '98.5' }
    );
    expect(mixed.map((b) => b.type)).toEqual(['heading', 'table', 'paragraph']);
    if (mixed[1].type === 'table') {
      expect(mixed[1].rows[1][1].raw).toBe('98.5');
    }
  });

  it('supports numberless headings, per-heading index exclusion, mixed page orientations, split table separation, page reorder, and pure blank template', () => {
    const blank = createPureBlankPageDocument();
    expect(blank.blocks.some((b) => b.type === 'toc')).toBe(false);
    expect(blank.blocks.length).toBe(1);

    const h1 = { id: 'h_num1', type: 'heading' as const, level: 1 as const, html: 'Numbered One', align: 'left' as const };
    const hNoNum = {
      id: 'h_nonum',
      type: 'heading' as const,
      level: 1 as const,
      html: 'Unnumbered Preamble',
      align: 'left' as const,
      numberless: true,
      includeInIndex: false,
    };
    const h2 = { id: 'h_num2', type: 'heading' as const, level: 1 as const, html: 'Numbered Two', align: 'left' as const };
    const nums = computeHeadingNumbers([h1, hNoNum, h2], true);
    expect(nums['h_num1']).toBe('1.');
    expect(nums['h_nonum']).toBeUndefined();
    expect(nums['h_num2']).toBe('2.');

    const doc = createStandardReportDocument();
    doc.pageSetup.pageOrientationOverrides = { 2: 'landscape' };
    const g1 = getPageGeometryPxForPage(doc.pageSetup, 1);
    const g2 = getPageGeometryPxForPage(doc.pageSetup, 2);
    expect(g2.widthPx).toBeGreaterThan(g2.heightPx);
    expect(g1.heightPx).toBeGreaterThan(g1.widthPx);

    const pagesMix = paginateBlocks(
      [h1, { id: 'pb1', type: 'pagebreak' as const }, hNoNum, h2],
      { heights: { h_num1: 40, h_nonum: 40, h_num2: 40 }, tables: {} },
      (pg) => getPageGeometryPxForPage(doc.pageSetup, pg).contentHeightPx
    );
    expect(pagesMix.length).toBe(2);

    const tocAuto = computeTocEntries([h1, hNoNum, h2], pagesMix, doc.defaults, doc.pageSetup.pageNumbers);
    expect(tocAuto.map((e) => e.blockId)).toEqual(['h_num1', 'h_num2']);

    // Split a 5-row table cleanly into two independent tables preserving header row
    const tbl = createTableBlock(5, 3, { caption: 'Main Matrix', headers: ['ColA', 'ColB', 'ColC'] });
    tbl.rows[1][0].raw = 'R1';
    tbl.rows[3][0].raw = 'R3';
    const parts = splitTableBlockIntoTwo(tbl, 3);
    expect(parts).not.toBeNull();
    if (parts) {
      expect(parts[0].rows.length).toBe(3); // Header + R1, R2
      expect(parts[1].rows.length).toBe(3); // Repeated Header + R3, R4
      expect(parts[1].rows[0][0].raw).toBe('ColA');
      expect(parts[1].rows[1][0].raw).toBe('R3');
    }

    // Reorder Page 2 before Page 1
    const reordered = reorderPagesInBlocks(
      [h1, { id: 'pb_re', type: 'pagebreak' as const }, h2],
      [
        { pageIndex: 0, physicalPage: 1, slices: [{ blockId: 'h_num1' }] },
        { pageIndex: 1, physicalPage: 2, slices: [{ blockId: 'h_num2' }] },
      ],
      2,
      1,
      () => 'pb_new'
    );
    const nonPbIds = reordered.filter((b) => b.type !== 'pagebreak').map((b) => b.id);
    expect(nonPbIds).toEqual(['h_num2', 'h_num1']);
  });

  it('parses custom print ranges, audits pre-flight issues, and exports merged/captioned Excel XML', () => {
    expect(parsePageRange('', 5)).toBeNull();
    expect(Array.from(parsePageRange('1, 3-4, 99', 5) ?? [])).toEqual([1, 3, 4]);
    expect(Array.from(parsePageRange('4-2', 5) ?? [])).toEqual([2, 3, 4]);

    const doc = createPureBlankPageDocument();
    doc.pageSetup.pageOrientationOverrides = { 2: 'landscape' };
    const h1 = { id: 'pf_h1', type: 'heading' as const, level: 1 as const, html: 'Sec A', align: 'left' as const };
    const h2 = { id: 'pf_h2', type: 'heading' as const, level: 1 as const, html: 'Sec B', align: 'left' as const };
    const tbl = createTableBlock(3, 3, { caption: 'Budget: Q4/2026' });
    tbl.rows[1][0].raw = '10';
    tbl.rows[1][1].raw = '=1/0';
    const merged = mergeTableCells(tbl, { blockId: tbl.id, startRow: 2, startCol: 0, endRow: 2, endCol: 1 });
    doc.blocks.push(h1, h2, merged);

    const issues = runPreFlightChecks(
      doc,
      [
        { pageIndex: 0, physicalPage: 1, slices: [{ blockId: doc.blocks[0].id }] },
        { pageIndex: 1, physicalPage: 2, slices: [{ blockId: 'pf_h1' }, { blockId: 'pf_h2' }, { blockId: merged.id }] },
      ],
      ['Header near top edge']
    );
    expect(issues.some((i) => i.severity === 'error' && i.title.includes('Formula error'))).toBe(true);
    expect(issues.some((i) => i.severity === 'warning' && i.title.includes('appears blank'))).toBe(true);
    expect(issues.some((i) => i.id === 'missing-toc')).toBe(true);
    expect(issues.some((i) => i.id === 'mixed-orient')).toBe(true);

    const xml = buildExcelWorkbookXml(doc);
    expect(xml).not.toBeNull();
    expect(xml).toContain('ss:Name="Budget Q42026"');
    expect(xml).toContain('ss:MergeAcross="1"');
    expect(xml).toContain('ss:StyleID="Header"');
  });

  it('serializes rich inline-styled clipboard tables and parses TSV/paragraph fallbacks in Node (HTML DOMParser tested in Playwright)', () => {
    const tbl = createTableBlock(2, 3, { headers: ['Metric', 'Results', 'Check'] });
    tbl.rows[0][0].bgColor = '#1e3a5f';
    tbl.rows[0][0].color = '#ffffff';
    tbl.rows[1][0].raw = 'Torque';
    tbl.rows[1][1].raw = '42.5';
    tbl.rows[1][1].bgColor = '#fef3c7';
    tbl.rows[1][2] = { ...tbl.rows[1][2], kind: 'checkbox', checkState: 'checked' };
    const merged = mergeTableCells(tbl, { blockId: tbl.id, startRow: 0, startCol: 1, endRow: 0, endCol: 2 });

    const outHtml = serializeTableSelectionToRichHtml(
      merged,
      evaluateTable(merged.rows, [merged]),
      0,
      1,
      0,
      2
    );
    expect(outHtml).toContain('background-color:#1e3a5f');
    expect(outHtml).toContain('colspan="2"');
    expect(outHtml).toContain('background-color:#fef3c7');
    expect(outHtml).toContain('✓');

    // Fallback TSV table paste & plain multi-paragraph paste work without DOMParser
    const tsvTbl = parseRichClipboardTable('', 'Item\tQty\nMotor\t5');
    expect(tsvTbl?.rows.length).toBe(2);
    expect(tsvTbl?.rows[1][0].raw).toBe('Motor');
    const plainBlocks = parseRichClipboardBlocks('', 'First paragraph\n\nSecond paragraph');
    expect(plainBlocks.length).toBe(2);
    expect(plainBlocks.every((b) => b.type === 'paragraph')).toBe(true);
  });

  it('encodes Code 128B barcodes offline and computes auto-numbered List of Tables / Figures', () => {
    const bc = encodeCode128B('RPT-2026-001');
    expect(bc.bars.length).toBeGreaterThan(20);
    expect(bc.totalModules).toBeGreaterThan(100);

    const doc = createStandardReportDocument();
    const chart = {
      id: 'chr_1',
      type: 'chart' as const,
      title: 'Quarterly Revenue Chart',
      chartKind: 'bar' as const,
      sourceTableId: '',
      labelCol: 0,
      valueCols: [1],
      heightPx: 220,
      palette: 'corporate' as const,
      showValues: true,
      showLegend: true,
      align: 'center' as const,
    };
    const blocks = [...doc.blocks, chart];
    const pages = paginateBlocks(blocks, { heights: {}, tables: {} }, 900);
    const lot = computeTableAndFigureEntries('tables', blocks, pages, doc.pageSetup.pageNumbers);
    const lof = computeTableAndFigureEntries('figures', blocks, pages, doc.pageSetup.pageNumbers);
    expect(lot.length).toBeGreaterThanOrEqual(1);
    expect(lot[0].numberLabel).toBe('Table 1:');
    expect(lof.some((e) => e.text === 'Quarterly Revenue Chart')).toBe(true);
  });
});

describe('Merged-Header Table Split, Spelling/Grammar Engine & Engineering Symbol OCR', () => {
  it('preserves multi-row merged headers and alignment on split, and supports omitting repeat heading', () => {
    let tbl = createTableBlock(5, 4, {
      headers: ['Parameter', 'Limits', '', 'Result'],
    });
    // Row 0-1 form a 2-row merged header: A1:A2 (rowSpan 2), B1:C1 (colSpan 2), D1:D2 (rowSpan 2)
    tbl.rows[1][0].raw = '';
    tbl.rows[1][1].raw = 'Min';
    tbl.rows[1][2].raw = 'Max';
    tbl.rows[1][3].raw = '';
    tbl.rows[2] = [createCell({ raw: 'Voltage' }), createCell({ raw: '220' }), createCell({ raw: '240' }), createCell({ raw: '230' })];
    tbl.rows[3] = [createCell({ raw: 'Current' }), createCell({ raw: '1' }), createCell({ raw: '5' }), createCell({ raw: '3.2' })];
    tbl.rows[4] = [createCell({ raw: 'Power' }), createCell({ raw: '220' }), createCell({ raw: '1200' }), createCell({ raw: '736' })];

    tbl = mergeTableCells(tbl, { blockId: tbl.id, startRow: 0, startCol: 0, endRow: 1, endCol: 0 });
    tbl = mergeTableCells(tbl, { blockId: tbl.id, startRow: 0, startCol: 1, endRow: 0, endCol: 2 });
    tbl = mergeTableCells(tbl, { blockId: tbl.id, startRow: 0, startCol: 3, endRow: 1, endCol: 3 });

    expect(getEffectiveHeaderRowCount(tbl)).toBe(2);

    // Split WITH repeated merged header
    const resRepeat = splitTableBlockIntoTwo(tbl, 3, { repeatHeader: true });
    expect(resRepeat).not.toBeNull();
    const [topRepeat, botRepeat] = resRepeat!;
    expect(topRepeat.rows.length).toBe(3); // rows 0,1,2
    expect(botRepeat.rows.length).toBe(4); // repeated header rows 0,1 + body rows 3,4
    expect(topRepeat.rows[0][0].rowSpan).toBe(2);
    expect(topRepeat.rows[0][1].colSpan).toBe(2);
    expect(botRepeat.rows[0][0].rowSpan).toBe(2);
    expect(botRepeat.rows[1][0].mergedInto).toEqual({ r: 0, c: 0 });
    expect(botRepeat.rows[0][1].colSpan).toBe(2);
    expect(botRepeat.rows[0][2].mergedInto).toEqual({ r: 0, c: 1 });
    expect(botRepeat.rows[2][0].raw).toBe('Current');

    // Split WITHOUT repeated header (heading only on first split)
    const resOnce = splitTableBlockIntoTwo(tbl, 3, { repeatHeader: false });
    expect(resOnce).not.toBeNull();
    const [topOnce, botNoHdr] = resOnce!;
    expect(topOnce.rows.length).toBe(3);
    expect(botNoHdr.hasHeaderRow).toBe(false);
    expect(botNoHdr.rows.length).toBe(2); // body rows 3,4 only
    expect(botNoHdr.rows[0][0].raw).toBe('Current');
    expect(botNoHdr.rows[1][0].raw).toBe('Power');
  });

  it('detects typos, grammar mistakes, and US vs UK English variants', () => {
    const sample = 'Teh colour of the the sensor shows a apple reading. seperate values.';
    const usIssues = scanTextForIssues(sample, 'b1', 'en-US', new Set());
    expect(usIssues.some((i) => i.word.toLowerCase() === 'teh' && i.suggestions.includes('The'))).toBe(true);
    expect(usIssues.some((i) => i.word.toLowerCase() === 'colour' && i.kind === 'variant' && i.suggestions[0] === 'color')).toBe(true);
    expect(usIssues.some((i) => i.kind === 'grammar' && i.message.toLowerCase().includes('repeated'))).toBe(true);
    expect(usIssues.some((i) => i.kind === 'grammar' && i.suggestions.includes('an apple'))).toBe(true);
    expect(usIssues.some((i) => i.word.toLowerCase() === 'seperate')).toBe(true);

    const ukIssues = scanTextForIssues('Verify color and analyze optimize results.', 'b2', 'en-GB', new Set());
    expect(ukIssues.some((i) => i.word === 'color' && i.suggestions[0] === 'colour')).toBe(true);
    expect(ukIssues.some((i) => i.word === 'analyze' && i.suggestions[0] === 'analyse')).toBe(true);

    const doc = createStandardReportDocument();
    doc.blocks.push({
      id: 'spell_test_p',
      type: 'paragraph',
      html: 'Check teh colour value.',
      align: 'left',
      listType: 'none',
      indent: 0,
    });
    const docIssues = scanDocumentSpellingAndGrammar(doc, 'en-US', new Set());
    const tehIssue = docIssues.find((i) => i.blockId === 'spell_test_p' && i.word === 'teh');
    expect(tehIssue).toBeDefined();
    const fixedBlock = applySuggestionToBlock(
      doc.blocks[doc.blocks.length - 1],
      tehIssue!.word,
      tehIssue!.suggestions[0]
    );
    expect(fixedBlock.type === 'paragraph' && fixedBlock.html).toContain('the');
  });

  it('normalizes engineering & mathematical symbols for offline OCR', () => {
    expect(normalizeEngineeringSymbols('R = 100 ohm, R2 = 4.7 kohm, C = 10 uF')).toBe(
      'R = 100 Ω, R2 = 4.7 kΩ, C = 10 µF'
    );
    expect(normalizeEngineeringSymbols('Temp: 25 degC +/- 2 degC')).toBe('Temp: 25 °C ± 2 °C');
    expect(normalizeEngineeringSymbols('Val <= 10 and >= 2, pi * sqrt(4)')).toBe(
      'Val ≤ 10 and ≥ 2, π * √(4)'
    );
  });

  it('provides fuzzy spelling suggestions, expanded grammar rules, and safe Auto-Edit', () => {
    expect(suggestSimilarWords('documnt', 'en-US')).toContain('document');
    expect(suggestSimilarWords('engneer', 'en-US')).toContain('engineer');
    expect(suggestSimilarWords('voltag', 'en-US')).toContain('voltage');

    const grammarSample = 'We could of checked an report , and they was very unique. i agree.';
    const gIssues = scanTextForIssues(grammarSample, 'g1', 'en-US', new Set());
    expect(gIssues.some((i) => i.suggestions.includes('could have'))).toBe(true);
    expect(gIssues.some((i) => i.suggestions.includes('a report'))).toBe(true);
    expect(gIssues.some((i) => i.suggestions.includes('report,'))).toBe(true);
    expect(gIssues.some((i) => i.suggestions.includes('they were'))).toBe(true);
    expect(gIssues.some((i) => i.suggestions.includes('unique'))).toBe(true);
    expect(gIssues.some((i) => i.suggestions.some((s) => s.includes('I')))).toBe(true);

    // Safe auto-correct fixes typos/grammar/US-UK without touching formulas or HTML tags
    const autoText = autoCorrectText('teh colour of the the sensor could of failed.', 'en-US');
    expect(autoText.fixes).toBeGreaterThanOrEqual(4);
    expect(autoText.text).toBe('the color of the sensor could have failed.');

    expect(autoCorrectText('=SUM(B2:B5)', 'en-US').text).toBe('=SUM(B2:B5)');
    const autoHtml = autoCorrectHtml('<b>teh</b> <span style="color:red">colour</span>', 'en-US');
    expect(autoHtml.html).toBe('<b>the</b> <span style="color:red">color</span>');

    const doc = createStandardReportDocument();
    doc.blocks.push({
      id: 'auto_p',
      type: 'paragraph',
      html: 'Verify teh colour value.',
      align: 'left',
      listType: 'none',
      indent: 0,
    });
    const res = autoCorrectDocument(doc, 'en-US');
    expect(res.fixes).toBeGreaterThanOrEqual(2);
    const fixed = res.doc.blocks.find((b) => b.id === 'auto_p');
    expect(fixed?.type === 'paragraph' && fixed.html).toBe('Verify the color value.');
  });

  it('supports arbitrary heading rows, promoting row to first heading, combining 2 tables, and multi-grid OCR layout', () => {
    const tA = createTableBlock(3, 2, { headers: ['Item', 'Qty'] });
    tA.caption = 'Part A';
    tA.rows[1] = [createCell({ raw: 'Bolt' }), createCell({ raw: '10' })];
    tA.rows[2] = [createCell({ raw: 'Nut' }), createCell({ raw: '20' })];

    // Toggle row 2 as an additional heading row (not restricted to row 0!)
    const toggled = toggleTableHeaderRow(tA, 2);
    expect(isTableHeaderRow(toggled, 0)).toBe(true);
    expect(isTableHeaderRow(toggled, 1)).toBe(false);
    expect(isTableHeaderRow(toggled, 2)).toBe(true);

    // Promote row 2 to row 0 as the heading
    const promoted = promoteRowToFirstHeading(tA, 2);
    expect(promoted.rows[0][0].raw).toBe('Nut');
    expect(isTableHeaderRow(promoted, 0)).toBe(true);
    expect(isTableHeaderRow(promoted, 2)).toBe(false);

    // Combine 2 tables with different column counts & formula shifting
    const tB = createTableBlock(3, 3, { headers: ['Item', 'Qty', 'Note'] });
    tB.caption = 'Part B';
    tB.rows[1] = [createCell({ raw: 'Washer' }), createCell({ raw: '30' }), createCell({ raw: 'SS' })];
    tB.rows[2] = [createCell({ raw: 'Total B' }), createCell({ raw: '=B2*2' }), createCell({ raw: '' })];

    const singleHdr = combineTwoTables(tA, tB, { mode: 'single-heading', caption: 'All Parts' });
    expect(singleHdr.caption).toBe('All Parts');
    expect(singleHdr.rows.length).toBe(5); // 3 from A + 2 body rows from B
    expect(singleHdr.rows[0].length).toBe(3); // padded cleanly
    expect(singleHdr.rows[3][0].raw).toBe('Washer');
    expect(singleHdr.rows[4][1].raw).toBe('=B4*2'); // shifted down from row 2 to row 4

    const bothHdrs = combineTwoTables(tA, tB, {
      mode: 'keep-both-headings',
      includeSubCaptionRow: true,
    });
    expect(bothHdrs.rows.length).toBe(7); // 3 from A + 1 banner + 3 from B
    expect(bothHdrs.headerRowIndices).toEqual([0, 3, 4]);
    expect(isTableHeaderRow(bothHdrs, 0)).toBe(true);
    expect(isTableHeaderRow(bothHdrs, 3)).toBe(true); // Part B banner
    expect(isTableHeaderRow(bothHdrs, 4)).toBe(true); // Part B header row

    // Extended engineering symbols normalization
    expect(normalizeEngineeringSymbols('R = 50 0hm, theta = 45 deg, a != b, t = 10 us, x -> y')).toBe(
      'R = 50 Ω, θ = 45°, a ≠ b, t = 10 µs, x → y'
    );

    // Multi-table stacked Vision grid layout reconstruction keeps headings between tables
    const g1 = { rowBounds: [[60, 90], [90, 120]] as [number, number][], colBounds: [[20, 140], [140, 260]] as [number, number][] };
    const g2 = { rowBounds: [[200, 230], [230, 260]] as [number, number][], colBounds: [[20, 140], [140, 260]] as [number, number][] };
    const tokens = [
      { text: 'Table 1 Title', x0: 20, x1: 120, y0: 20, y1: 38, fontSize: 18 },
      { text: 'A', x0: 30, x1: 50, y0: 66, y1: 82 },
      { text: 'B', x0: 150, x1: 170, y0: 66, y1: 82 },
      { text: '1', x0: 30, x1: 42, y0: 96, y1: 112 },
      { text: '2', x0: 150, x1: 162, y0: 96, y1: 112 },
      { text: 'Middle Heading', x0: 20, x1: 150, y0: 150, y1: 168, fontSize: 16 },
      { text: 'C', x0: 30, x1: 50, y0: 206, y1: 222 },
      { text: 'D', x0: 150, x1: 170, y0: 206, y1: 222 },
      { text: '3', x0: 30, x1: 42, y0: 236, y1: 252 },
      { text: '4', x0: 150, x1: 162, y0: 236, y1: 252 },
    ];
    const multiBlocks = reconstructMixedLayoutWithVisionGrid(tokens, [g1, g2]);
    const tablesFound = multiBlocks.filter((b) => b.type === 'table');
    expect(tablesFound.length).toBe(2);
    expect(multiBlocks.length).toBeGreaterThanOrEqual(4); // heading + tbl1 + middle heading + tbl2
  });
});
