# ReportForge — Standard Report Studio (Web, Standalone HTML & Desktop `.exe`)

Paginated MS Office-style report builder with Automatic Index (TOC), Page Number & Header/Footer Page Ranges, Excel Formulas (including cross-table `=T1.D6`), Tri-state Checkboxes (`✓`/`✗`/`☐`), Resizable Text Boxes, Draggable Figures/Stamps, Drawable Signatures, Classified Template Library (`C32`, `C25`, `CUSCE`, `CUSCE-FT`), Batch Report Generation, and 100% Offline Intelligent OCR.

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
```
This builds `dist/`, wraps [electron/main.cjs](./electron/main.cjs) and [electron/preload.cjs](./electron/preload.cjs), registers `.rfg` file associations, and enables native LAN/USB shared folder template auto-sync.
