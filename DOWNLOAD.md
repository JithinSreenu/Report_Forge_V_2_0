# ReportForge Studio v2.0 — Installer Download

Download the latest Windows single-file setup installer (`ReportForge-Setup-2026-12-27.exe`, anyone with the link can view/download) from Google Drive:

- **Google Drive Download**: [ReportForge-Setup-2026-12-27.exe (Google Drive)](https://drive.google.com/file/d/1BZCgSaq-f5TqcpoYKgq_dX39alHN4KeI/view?usp=drivesdk)

Direct URL:

https://drive.google.com/file/d/1BZCgSaq-f5TqcpoYKgq_dX39alHN4KeI/view?usp=drivesdk

## Latest Build Highlights
- **Fixed Save & Close Crash** (Electron IPC listener cleanup + re-entrancy guards on save dialog/close + deferred safe `destroy()`, fixing stacked save dialogs on exit).
- **Offline Grammar, Spelling & Fuzzy Suggestions Engine (US / UK English)** (`en-US` / `en-GB` variants, Damerau-Levenshtein typo suggestions with zero false positives on valid plurals/inflections, expanded grammar rules, custom fix input, live badge count, and native Electron right-click spelling suggestions).
- **Auto-Edit (Auto-Correct) Enable / Disable Toggle** (`Auto-Edit: ON / OFF` switch + 1-click `Run Now` button; safely auto-fixes on blur when enabled without altering HTML tags or formulas, with full `Ctrl+Z` undo).
- **Box Space Adjustment** (line spacing, letter spacing, space before/after, and inner padding on Headings, Paragraphs, Text Boxes, and Callouts).
- **Stronger Offline OCR Engine** (`Auto`, `Precision Table Grid`, `Symbols & Math` normalizing `Ω`, `π`, `µ`, `°`, `±`, `≤`, `≥`, `Δ`, `√`, `∞`, and multi-pass `Handwriting / Faint Ink`).
- **Merged-Header Table Split Alignment & `Repeat Hdr` Toggle** (preserves multi-row `colSpan`/`rowSpan` merges cleanly across splits, with optional heading-only-on-first-split mode).
- **Fixed Table Cell Copy / Cut / Paste** & **Resizable Table Caption Box** (`resize: both` + inline styling).
- **Upgraded Table & Report Template Library** (left Class sidebar, visual tile cards with mini previews & badges, plus Save Table interactive preview with bulk Constant/Variable selection and Upper/Lower/Range/Pass-Fail value limits).
- **Previously Included:** Cover Page Design Studio (8 presets), smart `Ctrl+A`, rich Copy/Paste + Paste Special chip, Live SVG Charts, Offline QR/Code 128 Barcode, List of Tables/Figures, Version History, Review Comments, Print Preview Studio (`Ctrl+Shift+P`), and dark-mode-proof PDF/Word/Excel exports.
- **Updated:** 2026-12-27
