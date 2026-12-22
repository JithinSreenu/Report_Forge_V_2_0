import type { PageSetup, ReportDefaults, ReportDocument } from '../types/document';
import { createCell, nextId } from '../utils/tableOps';

export const DEFAULT_REPORT_SETTINGS: ReportDefaults = {
  fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
  baseFontSize: 11,
  textColor: '#1e293b',
  lineHeight: 1.45,
  h1FontSize: 18,
  h2FontSize: 14,
  h3FontSize: 12,
  headingColor: '#0f172a',
  accentColor: '#1e40af',
  autoNumberHeadings: true,
  tableHeaderBg: '#1e3a5f',
  tableHeaderColor: '#ffffff',
  tableHeaderFontSize: 10.5,
  tableBodyFontSize: 10,
  enforceUniformTables: false,
  uniformTableFormatLocked: false,
};

export const DEFAULT_PAGE_SETUP: PageSetup = {
  size: 'A4',
  orientation: 'portrait',
  marginPreset: 'normal',
  margins: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 },
  pageNumbers: {
    enabled: true,
    startFromPage: 2,
    endAtPage: null,
    startNumber: 1,
    format: 'page-of',
    position: 'footer-right',
    prefix: '',
    suffix: '',
    excludeIndexPages: true,
  },
  headerFooter: {
    headerEnabled: true,
    headerLeft: 'ReportForge Standard Report',
    headerCenter: '',
    headerRight: 'CONFIDENTIAL',
    headerStartPage: 1,
    headerEndPage: null,
    headerFreeMove: false,
    headerBoxPos: null,
    footerEnabled: true,
    footerLeft: 'Prepared with ReportForge Studio',
    footerCenter: '',
    footerRight: '',
    footerStartPage: 1,
    footerEndPage: null,
    footerFreeMove: false,
    footerBoxPos: null,
    differentFirstPage: true,
    showDividerLine: true,
    fontSize: 9,
    color: '#64748b',
  },
  watermark: {
    enabled: false,
    kind: 'text',
    text: 'CONFIDENTIAL',
    fontSize: 64,
    color: '#64748b',
    rotation: -40,
    opacity: 0.14,
    imageUrl: '',
    imageScale: 55,
    applyScope: 'all',
    startPage: 1,
    endPage: null,
  },
};

export function createStandardReportDocument(): ReportDocument {
  const today = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return {
    id: nextId('doc'),
    title: 'Annual Operations & Quality Assessment Report',
    updatedAt: new Date().toISOString(),
    indexAfterPage: 1,
    defaults: { ...DEFAULT_REPORT_SETTINGS },
    pageSetup: structuredClone(DEFAULT_PAGE_SETUP),
    blocks: [
      {
        id: nextId('cover'),
        type: 'cover',
        badge: 'STANDARD FORMAL REPORT',
        title: 'Annual Operations & Quality Assessment Report',
        subtitle: 'Comprehensive Financial Summary, Compliance Verification & Operational Sign-Off',
        organization: 'Enterprise Operations Division',
        author: 'Prepared by: Operations & QA Team',
        date: today,
        docId: 'RPT-2026-001',
        version: 'v1.0',
        accentColor: '#1e40af',
      },
      {
        id: nextId('pb'),
        type: 'pagebreak',
      },
      {
        id: nextId('h'),
        type: 'heading',
        level: 1,
        html: 'Executive Summary',
        align: 'left',
      },
      {
        id: nextId('p'),
        type: 'paragraph',
        html: 'This report presents a standardized operational and financial review prepared using the <b>Standard Report Layout</b>. All headings are automatically indexed in the Table of Contents above, and page numbering starts cleanly from Page 2.',
        align: 'justify',
        listType: 'none',
        indent: 0,
      },
      {
        id: nextId('callout'),
        type: 'callout',
        variant: 'info',
        title: 'Quick Tip — Live Excel Formulas & Checkboxes',
        html: 'Click any cell in the tables below to edit values or enter Excel formulas such as <code>=SUM(D2:D5)</code>, <code>=B2*C2</code>, or <code>=CHECKED(C2:C5)</code>. Click checkboxes to cycle between <b>Unchecked (☐)</b>, <b>Pass (✓)</b>, and <b>Fail (✗)</b>.',
      },
      {
        id: nextId('h'),
        type: 'heading',
        level: 1,
        html: 'Financial & Resource Breakdown',
        align: 'left',
      },
      {
        id: nextId('p'),
        type: 'paragraph',
        html: 'Table 1 summarizes the quarterly resource allocation. Column D automatically calculates line totals (<code>=B2*C2</code>) and the footer row computes total cost, average unit price, and status.',
        align: 'left',
        listType: 'none',
        indent: 0,
      },
      {
        id: nextId('tbl'),
        type: 'table',
        caption: 'Table 1: Quarterly Resource Allocation & Cost Calculation',
        hasHeaderRow: true,
        striped: true,
        showGridLines: true,
        colWidths: [34, 14, 18, 20, 14],
        rows: [
          [
            createCell({ raw: 'Item / Category', bold: true, align: 'left' }),
            createCell({ raw: 'Qty', bold: true, align: 'right' }),
            createCell({ raw: 'Unit Cost', bold: true, align: 'right' }),
            createCell({ raw: 'Line Total', bold: true, align: 'right' }),
            createCell({ raw: 'Within Cap', bold: true, align: 'center' }),
          ],
          [
            createCell({ raw: 'Cloud Infrastructure & Hosting', align: 'left' }),
            createCell({ raw: '12', align: 'right', numberFormat: 'integer' }),
            createCell({ raw: '450', align: 'right', numberFormat: 'currency-usd' }),
            createCell({ raw: '=B2*C2', align: 'right', numberFormat: 'currency-usd', bold: true }),
            createCell({ raw: '=IF(D2<=6000,"Yes","Review")', align: 'center' }),
          ],
          [
            createCell({ raw: 'Quality Assurance & Testing', align: 'left' }),
            createCell({ raw: '8', align: 'right', numberFormat: 'integer' }),
            createCell({ raw: '620', align: 'right', numberFormat: 'currency-usd' }),
            createCell({ raw: '=B3*C3', align: 'right', numberFormat: 'currency-usd', bold: true }),
            createCell({ raw: '=IF(D3<=6000,"Yes","Review")', align: 'center' }),
          ],
          [
            createCell({ raw: 'Hardware & Field Equipment', align: 'left' }),
            createCell({ raw: '5', align: 'right', numberFormat: 'integer' }),
            createCell({ raw: '1350', align: 'right', numberFormat: 'currency-usd' }),
            createCell({ raw: '=B4*C4', align: 'right', numberFormat: 'currency-usd', bold: true }),
            createCell({ raw: '=IF(D4<=6000,"Yes","Review")', align: 'center' }),
          ],
          [
            createCell({ raw: 'Security Audit & Compliance', align: 'left' }),
            createCell({ raw: '4', align: 'right', numberFormat: 'integer' }),
            createCell({ raw: '800', align: 'right', numberFormat: 'currency-usd' }),
            createCell({ raw: '=B5*C5', align: 'right', numberFormat: 'currency-usd', bold: true }),
            createCell({ raw: '=IF(D5<=6000,"Yes","Review")', align: 'center' }),
          ],
          [
            createCell({ raw: 'TOTAL / AVERAGE', bold: true, align: 'left', bgColor: '#f1f5f9' }),
            createCell({ raw: '=SUM(B2:B5)', bold: true, align: 'right', numberFormat: 'integer', bgColor: '#f1f5f9' }),
            createCell({ raw: '=AVERAGE(C2:C5)', bold: true, align: 'right', numberFormat: 'currency-usd', bgColor: '#f1f5f9' }),
            createCell({ raw: '=SUM(D2:D5)', bold: true, align: 'right', numberFormat: 'currency-usd', bgColor: '#e0f2fe', color: '#0369a1' }),
            createCell({ raw: '=COUNTIF(E2:E5,"Yes") & "/4 OK"', bold: true, align: 'center', bgColor: '#f1f5f9' }),
          ],
        ],
      },
      {
        id: nextId('h'),
        type: 'heading',
        level: 1,
        html: 'Quality & Compliance Inspection',
        align: 'left',
      },
      {
        id: nextId('h'),
        type: 'heading',
        level: 2,
        html: 'Verification Matrix (Check & Cross Marks)',
        align: 'left',
      },
      {
        id: nextId('p'),
        type: 'paragraph',
        html: 'Each verification criterion supports three states: <b>✓ Pass</b>, <b>✗ Fail</b>, or <b>☐ Pending</b>. Summary metrics below recalculate automatically.',
        align: 'left',
        listType: 'none',
        indent: 0,
      },
      {
        id: nextId('tbl'),
        type: 'table',
        caption: 'Table 2: Compliance & Verification Matrix',
        hasHeaderRow: true,
        striped: true,
        showGridLines: true,
        colWidths: [15, 43, 16, 26],
        rows: [
          [
            createCell({ raw: 'Code', bold: true, align: 'center' }),
            createCell({ raw: 'Inspection Criterion', bold: true, align: 'left' }),
            createCell({ raw: 'Status (✓/✗)', bold: true, align: 'center' }),
            createCell({ raw: 'Inspector Notes', bold: true, align: 'left' }),
          ],
          [
            createCell({ raw: 'QA-01', align: 'center' }),
            createCell({ raw: 'Page Alignment & Margin Tolerance Verified', align: 'left' }),
            createCell({ kind: 'checkbox', checkState: 'checked', align: 'center' }),
            createCell({ raw: 'Meets A4 standard', align: 'left' }),
          ],
          [
            createCell({ raw: 'QA-02', align: 'center' }),
            createCell({ raw: 'Backup Power & Failover Stress Test', align: 'left' }),
            createCell({ kind: 'checkbox', checkState: 'checked', align: 'center' }),
            createCell({ raw: 'Passed 99.98% uptime', align: 'left' }),
          ],
          [
            createCell({ raw: 'QA-03', align: 'center' }),
            createCell({ raw: 'Legacy Firmware Patch Applied on Node B', align: 'left' }),
            createCell({ kind: 'checkbox', checkState: 'crossed', align: 'center' }),
            createCell({ raw: 'Scheduled for next window', align: 'left' }),
          ],
          [
            createCell({ raw: 'QA-04', align: 'center' }),
            createCell({ raw: 'Data Encryption & Access Audit Log', align: 'left' }),
            createCell({ kind: 'checkbox', checkState: 'checked', align: 'center' }),
            createCell({ raw: 'Verified compliant', align: 'left' }),
          ],
          [
            createCell({ raw: 'SUMMARY', bold: true, align: 'center', bgColor: '#f1f5f9' }),
            createCell({ raw: '="Passed: " & CHECKED(C2:C5) & " | Failed: " & CROSSED(C2:C5)', bold: true, align: 'left', bgColor: '#f1f5f9' }),
            createCell({ raw: '=PASSRATE(C2:C5)', bold: true, align: 'center', numberFormat: 'percent', bgColor: '#dcfce7', color: '#15803d' }),
            createCell({ raw: 'Auto-calculated pass rate', italic: true, align: 'left', bgColor: '#f1f5f9' }),
          ],
        ],
      },
      {
        id: nextId('h'),
        type: 'heading',
        level: 2,
        html: 'Action Item Checklist',
        align: 'left',
      },
      {
        id: nextId('chk'),
        type: 'checklist',
        title: 'Pre-Release Sign-off Checklist (Click icon to cycle ☐ / ✓ / ✗)',
        items: [
          { id: nextId('ci'), state: 'checked', text: 'Verify automatic index page numbers match printed output' },
          { id: nextId('ci'), state: 'checked', text: 'Validate all table formulas and currency totals' },
          { id: nextId('ci'), state: 'crossed', text: 'Resolve Node B firmware remediation (QA-03)' },
          { id: nextId('ci'), state: 'unchecked', text: 'Obtain final department head approval signature' },
        ],
      },
      {
        id: nextId('h'),
        type: 'heading',
        level: 1,
        html: 'Conclusion & Approval Sign-Off',
        align: 'left',
      },
      {
        id: nextId('p'),
        type: 'paragraph',
        html: 'Overall operational readiness stands at a satisfactory level with minor remediation scheduled for QA-03. Upon completion of the pending action item, final sign-off is authorized below.',
        align: 'justify',
        listType: 'none',
        indent: 0,
      },
      {
        id: nextId('sig'),
        type: 'signature',
        title: 'Authorized Sign-Off',
        items: [
          { id: nextId('s'), label: 'Prepared By', name: 'Lead Analyst', role: 'Operations & Reporting', date: today },
          { id: nextId('s'), label: 'Reviewed By', name: 'Quality Manager', role: 'Compliance & QA', date: today },
          { id: nextId('s'), label: 'Approved By', name: 'Director', role: 'Executive Sponsor', date: 'Pending' },
        ],
      },
    ],
  };
}

export function createInspectionTemplate(): ReportDocument {
  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  return {
    id: nextId('doc'),
    title: 'Technical Inspection & QA Report',
    updatedAt: new Date().toISOString(),
    defaults: { ...DEFAULT_REPORT_SETTINGS },
    pageSetup: {
      ...structuredClone(DEFAULT_PAGE_SETUP),
      pageNumbers: { ...DEFAULT_PAGE_SETUP.pageNumbers, startFromPage: 1, format: 'page-of' },
      headerFooter: {
        ...DEFAULT_PAGE_SETUP.headerFooter,
        headerLeft: 'Technical QA Inspection',
        differentFirstPage: false,
      },
    },
    blocks: [
      {
        id: nextId('h'),
        type: 'heading',
        level: 1,
        html: 'Technical Inspection & Quality Audit Report',
        align: 'left',
      },
      {
        id: nextId('p'),
        type: 'paragraph',
        html: `<b>Inspection Date:</b> ${today} &nbsp;|&nbsp; <b>Reference ID:</b> QA-INSP-2026 &nbsp;|&nbsp; <b>Standard:</b> ISO-9001`,
        align: 'left',
        listType: 'none',
        indent: 0,
      },
      {
        id: nextId('h'),
        type: 'heading',
        level: 1,
        html: 'Inspection Summary & Scoring',
        align: 'left',
      },
      {
        id: nextId('tbl'),
        type: 'table',
        caption: 'Inspection Checklist & Score Sheet',
        hasHeaderRow: true,
        striped: true,
        showGridLines: true,
        colWidths: [12, 42, 16, 15, 15],
        rows: [
          [
            createCell({ raw: '#', bold: true, align: 'center' }),
            createCell({ raw: 'Checkpoint', bold: true }),
            createCell({ raw: 'Result (✓/✗)', bold: true, align: 'center' }),
            createCell({ raw: 'Max Score', bold: true, align: 'right' }),
            createCell({ raw: 'Awarded', bold: true, align: 'right' }),
          ],
          [
            createCell({ raw: '1', align: 'center' }),
            createCell({ raw: 'Safety Guards & Interlocks Operational' }),
            createCell({ kind: 'checkbox', checkState: 'checked', align: 'center' }),
            createCell({ raw: '25', align: 'right', numberFormat: 'integer' }),
            createCell({ raw: '=IF(CHECKED(C2:C2)=1, D2, 0)', align: 'right', numberFormat: 'integer' }),
          ],
          [
            createCell({ raw: '2', align: 'center' }),
            createCell({ raw: 'Calibration Certificate Valid' }),
            createCell({ kind: 'checkbox', checkState: 'checked', align: 'center' }),
            createCell({ raw: '25', align: 'right', numberFormat: 'integer' }),
            createCell({ raw: '=IF(CHECKED(C3:C3)=1, D3, 0)', align: 'right', numberFormat: 'integer' }),
          ],
          [
            createCell({ raw: '3', align: 'center' }),
            createCell({ raw: 'Thermal Tolerance Under Load' }),
            createCell({ kind: 'checkbox', checkState: 'crossed', align: 'center' }),
            createCell({ raw: '25', align: 'right', numberFormat: 'integer' }),
            createCell({ raw: '=IF(CHECKED(C4:C4)=1, D4, 0)', align: 'right', numberFormat: 'integer' }),
          ],
          [
            createCell({ raw: '4', align: 'center' }),
            createCell({ raw: 'Documentation & Labeling Complete' }),
            createCell({ kind: 'checkbox', checkState: 'checked', align: 'center' }),
            createCell({ raw: '25', align: 'right', numberFormat: 'integer' }),
            createCell({ raw: '=IF(CHECKED(C5:C5)=1, D5, 0)', align: 'right', numberFormat: 'integer' }),
          ],
          [
            createCell({ raw: 'Total', bold: true, align: 'center', bgColor: '#f1f5f9' }),
            createCell({ raw: '="Passed " & CHECKED(C2:C5) & " of 4"', bold: true, bgColor: '#f1f5f9' }),
            createCell({ raw: '=PASSRATE(C2:C5)', bold: true, align: 'center', numberFormat: 'percent', bgColor: '#f1f5f9' }),
            createCell({ raw: '=SUM(D2:D5)', bold: true, align: 'right', numberFormat: 'integer', bgColor: '#f1f5f9' }),
            createCell({ raw: '=SUM(E2:E5)', bold: true, align: 'right', numberFormat: 'integer', bgColor: '#e0f2fe', color: '#0369a1' }),
          ],
        ],
      },
      {
        id: nextId('h'),
        type: 'heading',
        level: 1,
        html: 'Corrective Actions Required',
        align: 'left',
      },
      {
        id: nextId('p'),
        type: 'paragraph',
        html: 'Re-test thermal tolerance after cooling fan replacement and update row 3 checkbox to ✓ before final release.',
        align: 'left',
        listType: 'none',
        indent: 0,
      },
    ],
  };
}

export function createBlankStandardReport(): ReportDocument {
  return {
    id: nextId('doc'),
    title: 'Untitled Standard Report',
    updatedAt: new Date().toISOString(),
    indexAfterPage: 0,
    defaults: { ...DEFAULT_REPORT_SETTINGS },
    pageSetup: {
      ...structuredClone(DEFAULT_PAGE_SETUP),
      pageNumbers: { ...DEFAULT_PAGE_SETUP.pageNumbers, startFromPage: 1, endAtPage: null, format: 'page-of' },
      headerFooter: { ...DEFAULT_PAGE_SETUP.headerFooter, differentFirstPage: false },
    },
    blocks: [
      {
        id: nextId('h'),
        type: 'heading',
        level: 1,
        html: 'Report Title & Overview',
        align: 'left',
      },
      {
        id: nextId('p'),
        type: 'paragraph',
        html: 'Begin typing your report here. When finished, click <b>Complete &amp; Index</b> in the top bar to generate and place the Index page at any position.',
        align: 'left',
        listType: 'none',
        indent: 0,
      },
    ],
  };
}

export function createPureBlankPageDocument(): ReportDocument {
  return {
    id: nextId('doc'),
    title: 'Blank Document',
    updatedAt: new Date().toISOString(),
    indexAfterPage: 0,
    defaults: { ...DEFAULT_REPORT_SETTINGS },
    pageSetup: {
      ...structuredClone(DEFAULT_PAGE_SETUP),
      pageNumbers: { ...DEFAULT_PAGE_SETUP.pageNumbers, startFromPage: 1, endAtPage: null, format: 'page-of' },
      headerFooter: { ...DEFAULT_PAGE_SETUP.headerFooter, differentFirstPage: false, headerLeft: '', headerRight: '', footerLeft: '' },
    },
    blocks: [
      {
        id: nextId('p'),
        type: 'paragraph',
        html: '',
        align: 'left',
        listType: 'none',
        indent: 0,
      },
    ],
  };
}

export function createProjectMilestoneTemplate(): ReportDocument {
  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  return {
    id: nextId('doc'),
    title: 'Project Progress & Milestone Executive Report',
    updatedAt: new Date().toISOString(),
    indexAfterPage: 1,
    defaults: { ...DEFAULT_REPORT_SETTINGS },
    pageSetup: {
      ...structuredClone(DEFAULT_PAGE_SETUP),
      pageNumbers: { ...DEFAULT_PAGE_SETUP.pageNumbers, startFromPage: 2, format: 'page-of' },
    },
    blocks: [
      {
        id: nextId('cover'),
        type: 'cover',
        badge: 'PROJECT STATUS REPORT',
        title: 'Project Delivery & Milestone Review',
        subtitle: 'Schedule Progress, Deliverable Checkpoints, Risks & Sign-Off',
        organization: 'Engineering & PMO',
        author: 'Project Manager',
        date: today,
        docId: 'PMO-2026-Q4',
        version: 'v1.0',
        accentColor: '#0f766e',
      },
      { id: nextId('pb'), type: 'pagebreak' },
      { id: nextId('h'), type: 'heading', level: 1, html: 'Milestone Tracker', align: 'left' },
      {
        id: nextId('tbl'),
        type: 'table',
        caption: 'Phase Deliverable Progress Matrix',
        hasHeaderRow: true,
        striped: true,
        showGridLines: true,
        keepOnSinglePage: true,
        colWidths: [14, 38, 18, 14, 16],
        rows: [
          [
            createCell({ raw: 'Phase', bold: true }),
            createCell({ raw: 'Deliverable', bold: true }),
            createCell({ raw: 'Target Date', bold: true, align: 'center' }),
            createCell({ raw: 'Status', bold: true, align: 'center' }),
            createCell({ raw: '% Complete', bold: true, align: 'right' }),
          ],
          [
            createCell({ raw: 'P1' }),
            createCell({ raw: 'Requirements & Architecture Spec' }),
            createCell({ raw: 'Week 2', align: 'center' }),
            createCell({ kind: 'checkbox', checkState: 'checked', align: 'center' }),
            createCell({ raw: '100%', align: 'right' }),
          ],
          [
            createCell({ raw: 'P2' }),
            createCell({ raw: 'Core Assembly & Unit Validation' }),
            createCell({ raw: 'Week 6', align: 'center' }),
            createCell({ kind: 'checkbox', checkState: 'checked', align: 'center' }),
            createCell({ raw: '100%', align: 'right' }),
          ],
          [
            createCell({ raw: 'P3' }),
            createCell({ raw: 'Field Trial & Acceptance Sign-Off' }),
            createCell({ raw: 'Week 10', align: 'center' }),
            createCell({ kind: 'checkbox', checkState: 'unchecked', align: 'center' }),
            createCell({ raw: '65%', align: 'right' }),
          ],
        ],
      },
      { id: nextId('h'), type: 'heading', level: 1, html: 'Key Risks & Mitigations', align: 'left' },
      {
        id: nextId('callout'),
        type: 'callout',
        variant: 'warning',
        title: 'Schedule Watch Item',
        html: 'Vendor component lead time tracked weekly; backup stock reserved for critical test units.',
      },
    ],
  };
}

export function createLabSopTemplate(): ReportDocument {
  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  return {
    id: nextId('doc'),
    title: 'Laboratory Test Protocol & Verification Report',
    updatedAt: new Date().toISOString(),
    indexAfterPage: 0,
    defaults: { ...DEFAULT_REPORT_SETTINGS },
    pageSetup: {
      ...structuredClone(DEFAULT_PAGE_SETUP),
      pageNumbers: { ...DEFAULT_PAGE_SETUP.pageNumbers, startFromPage: 1, format: 'page-of' },
      headerFooter: { ...DEFAULT_PAGE_SETUP.headerFooter, headerLeft: 'SOP Test Protocol', differentFirstPage: false },
    },
    blocks: [
      { id: nextId('h'), type: 'heading', level: 1, html: 'SOP Laboratory Verification Protocol', align: 'left', numberless: true },
      {
        id: nextId('p'),
        type: 'paragraph',
        html: `<b>Protocol ID:</b> SOP-LAB-09 &nbsp;|&nbsp; <b>Test Date:</b> ${today} &nbsp;|&nbsp; <b>Standard:</b> IEC / ISO`,
        align: 'left',
        listType: 'none',
        indent: 0,
      },
      { id: nextId('h'), type: 'heading', level: 1, html: 'Apparatus & Environmental Conditions', align: 'left' },
      {
        id: nextId('tbl'),
        type: 'table',
        caption: 'Calibration & Measurement Summary',
        hasHeaderRow: true,
        striped: true,
        showGridLines: true,
        keepOnSinglePage: true,
        colWidths: [28, 20, 18, 18, 16],
        rows: [
          [
            createCell({ raw: 'Parameter', bold: true }),
            createCell({ raw: 'Spec Range', bold: true, align: 'center' }),
            createCell({ raw: 'Measured', bold: true, align: 'right' }),
            createCell({ raw: 'Pass / Fail', bold: true, align: 'center' }),
            createCell({ raw: 'Remarks', bold: true }),
          ],
          [
            createCell({ raw: 'Input Voltage (V)' }),
            createCell({ raw: '23.5 – 24.5', align: 'center' }),
            createCell({ raw: '24.1', align: 'right', validation: { mode: 'range', min: 23.5, max: 24.5 } }),
            createCell({ kind: 'checkbox', checkState: 'checked', align: 'center' }),
            createCell({ raw: 'Nominal' }),
          ],
          [
            createCell({ raw: 'Load Current (A)' }),
            createCell({ raw: '0.5 – 2.0', align: 'center' }),
            createCell({ raw: '1.42', align: 'right', validation: { mode: 'range', min: 0.5, max: 2.0 } }),
            createCell({ kind: 'checkbox', checkState: 'checked', align: 'center' }),
            createCell({ raw: 'Stable' }),
          ],
        ],
      },
      {
        id: nextId('sig'),
        type: 'signature',
        title: 'Test Engineer & Witness Sign-Off',
        items: [
          { id: nextId('s'), label: 'Tested By', name: 'Test Engineer', role: 'Lab Operations', date: today },
          { id: nextId('s'), label: 'Witnessed By', name: 'QA Inspector', role: 'Quality Assurance', date: today },
        ],
      },
    ],
  };
}

export function createFinancialAuditTemplate(): ReportDocument {
  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  return {
    id: nextId('doc'),
    title: 'Financial Budget & Variance Audit Report',
    updatedAt: new Date().toISOString(),
    indexAfterPage: 1,
    defaults: { ...DEFAULT_REPORT_SETTINGS },
    pageSetup: {
      ...structuredClone(DEFAULT_PAGE_SETUP),
      pageNumbers: { ...DEFAULT_PAGE_SETUP.pageNumbers, startFromPage: 2, format: 'page-of' },
    },
    blocks: [
      {
        id: nextId('cover'),
        type: 'cover',
        badge: 'FINANCIAL AUDIT REPORT',
        title: 'Annual Department Budget & Variance Audit',
        subtitle: 'Planned vs. Actual Expenditure, Variance Ratios & Executive Approval',
        organization: 'Finance & Accounting',
        author: 'Finance Audit Committee',
        date: today,
        docId: 'FIN-AUD-2026',
        version: 'v1.0',
        accentColor: '#1e3a5f',
      },
      { id: nextId('pb'), type: 'pagebreak' },
      { id: nextId('h'), type: 'heading', level: 1, html: 'Budget Variance Breakdown', align: 'left' },
      {
        id: nextId('tbl'),
        type: 'table',
        caption: 'Cost Center Budget Comparison',
        hasHeaderRow: true,
        striped: true,
        showGridLines: true,
        keepOnSinglePage: true,
        colWidths: [34, 22, 22, 22],
        rows: [
          [
            createCell({ raw: 'Cost Category', bold: true }),
            createCell({ raw: 'Planned ($)', bold: true, align: 'right' }),
            createCell({ raw: 'Actual ($)', bold: true, align: 'right' }),
            createCell({ raw: 'Variance ($)', bold: true, align: 'right' }),
          ],
          [
            createCell({ raw: 'Equipment & Tooling' }),
            createCell({ raw: '45000', align: 'right', numberFormat: 'currency-usd' }),
            createCell({ raw: '42800', align: 'right', numberFormat: 'currency-usd' }),
            createCell({ raw: '=B2-C2', align: 'right', numberFormat: 'currency-usd' }),
          ],
          [
            createCell({ raw: 'Software & Licensing' }),
            createCell({ raw: '18000', align: 'right', numberFormat: 'currency-usd' }),
            createCell({ raw: '17500', align: 'right', numberFormat: 'currency-usd' }),
            createCell({ raw: '=B3-C3', align: 'right', numberFormat: 'currency-usd' }),
          ],
          [
            createCell({ raw: 'Total', bold: true, bgColor: '#f1f5f9' }),
            createCell({ raw: '=SUM(B2:B3)', bold: true, align: 'right', numberFormat: 'currency-usd', bgColor: '#f1f5f9' }),
            createCell({ raw: '=SUM(C2:C3)', bold: true, align: 'right', numberFormat: 'currency-usd', bgColor: '#f1f5f9' }),
            createCell({ raw: '=SUM(D2:D3)', bold: true, align: 'right', numberFormat: 'currency-usd', bgColor: '#e0f2fe', color: '#0369a1' }),
          ],
        ],
      },
    ],
  };
}
