# ReportForge — Standard Report Studio (Web, Standalone HTML & Desktop `.exe`)

Paginated MS Office-style report builder with **Cover Page Design Studio (8 Presets)**, **Print Preview Studio & Pre-Flight Audit**, **Software-Style `Ctrl+A`**, **Rich Copy/Paste & Paste Special (`Keep Source` / `Match Theme` / `Plain Text`)**, **Live Vector SVG Charts** (`Bar` / `Line` / `Pie`), **Offline QR Code & Code 128 Barcode Blocks**, **Auto-Numbered List of Tables & Figures**, **Version History & Crash-Recovery Auto-Backups**, **Non-Printing Review Comments**, Deferred Index Insertion (`Complete & Index`), Numberless Headings & per-heading Index toggles, Mixed Portrait/Landscape page orientations, Optional Uniform Table Format Lock + Exceptions, Draggable Page Reordering, Clean Word (`.doc`) & Excel (`.xls`) Exports, Unsaved Changes Save/Discard Guard, Excel Formulas (including cross-table `=T1.D6`), Tri-state Checkboxes (`✓`/`✗`/`☐`), Resizable Text Boxes, Draggable Figures/Stamps, Drawable Signatures, Classified Template Library (`C32`, `C25`, `CUSCE`, `CUSCE-FT`), Batch Report Generation, and 100% Offline Vision OCR & PDF Extraction.

## Download Windows Installer
- See [DOWNLOAD.md](./DOWNLOAD.md) or download directly: [ReportForge-Setup-2026-12-27.exe (Google Drive)](https://drive.google.com/file/d/1BZCgSaq-f5TqcpoYKgq_dX39alHN4KeI/view?usp=drivesdk)

## Quick Scripts
- `npm run dev` — Run local development server
- `npm run build` — Typecheck and build web assets to `dist/`
- `npm run build:html` — Build standalone offline single-file HTML ([ReportForge.html](./ReportForge.html))
- `npm test` — Run Vitest unit tests
- `npm run lint` — Run Oxlint checks

## Windows Desktop `.exe` Packaging (Electron)
```bash
npm install --save-dev electron electron-builder
npm run build:exe
npm run build:installer
```
This builds `dist/`, wraps [electron/main.cjs](./electron/main.cjs) and [electron/preload.cjs](./electron/preload.cjs), registers `.rfg` file associations, supports direct `printToPDF`, and enables native LAN/USB shared folder template auto-sync.
