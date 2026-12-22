# ReportForge — Standard Report Studio (Web, Standalone HTML & Desktop `.exe`)

Paginated MS Office-style report builder with **Print Preview Studio & Pre-Flight Audit**, Deferred Index Insertion (`Complete & Index`), Numberless Headings & per-heading Index toggles, Mixed Portrait/Landscape page orientations, Optional Uniform Table Format Lock + Exceptions, Independently Movable Split Tables, Draggable Page Reordering, Clean Word (`.doc`) & Excel (`.xls`) Exports, Unsaved Changes Save/Discard Guard, Excel Formulas (including cross-table `=T1.D6`), Tri-state Checkboxes (`✓`/`✗`/`☐`), Resizable Text Boxes, Draggable Figures/Stamps, Drawable Signatures, Classified Template Library (`C32`, `C25`, `CUSCE`, `CUSCE-FT`), Batch Report Generation, and 100% Offline Vision OCR & PDF Extraction.

## Download Windows Installer
- See [DOWNLOAD.md](./DOWNLOAD.md) or download directly: [ReportForge-Setup.exe (Google Drive)](https://drive.google.com/file/d/1EgzNl8uJRmKEyl4cVWHguBOMZVoL8KdM/view?usp=drivesdk)

## Quick Scripts
- `npm run dev` — Run local development server
- `npm run build` — Typecheck and build web assets to `dist/`
- `npm run build:html` — Build standalone offline single-file HTML ([ReportForge.html](./ReportForge.html))
- `npm test` — Run Vitest unit tests
- `npm run lint` — Run Oxlint checks

## Windows Desktop `.exe` Packaging (Electron)
To package the offline `.exe` installer and portable executable (when `electron` & `electron-builder` are installed):
```bash
npm install --save-dev electron electron-builder
npm run build:exe
npm run build:installer
```
This builds `dist/`, wraps [electron/main.cjs](./electron/main.cjs) and [electron/preload.cjs](./electron/preload.cjs), registers `.rfg` file associations, supports direct `printToPDF`, and enables native LAN/USB shared folder template auto-sync.
