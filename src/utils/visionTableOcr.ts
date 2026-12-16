import type { CellAlign, DocBlock, TableBlock, TableCell } from '../types/document';
import { reconstructBlocksFromSpatialTokens, type SpatialToken } from './spatialTableParser';
import { createCell, nextId } from './tableOps';

export interface VisionGridGeometry {
  colBounds: [number, number][]; // inclusive [x0, x1] per detected column
  rowBounds: [number, number][]; // inclusive [y0, y1] per detected row
  headerBgHex?: string;
}

export interface VisionPreprocessResult {
  ocrCanvas: HTMLCanvasElement;
  grid: VisionGridGeometry | null;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Groups sorted 1D indices (e.g. horizontal or vertical border lines) into crisp line bands.
 */
export function cluster1DLines(indices: number[], maxGap = 4): number[] {
  if (indices.length === 0) return [];
  const sorted = [...indices].sort((a, b) => a - b);
  const centers: number[] = [];
  let sum = sorted[0];
  let count = 1;
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const v = sorted[i];
    if (v - prev <= maxGap) {
      sum += v;
      count++;
    } else {
      centers.push(Math.round(sum / count));
      sum = v;
      count = 1;
    }
    prev = v;
  }
  centers.push(Math.round(sum / count));
  return centers;
}

/**
 * Pure pixel-level Computer Vision preprocessor + border line detector:
 * 1) Upscales small screenshots cleanly for LSTM sharpness
 * 2) Detects & inverts dark/navy colored header bands so white header text becomes black-on-white
 * 3) Runs fast 2D integral adaptive thresholding to crush shadows & gray paper gradients
 * 4) Detects horizontal & vertical table border lines using longest continuous dark runs
 * 5) Gently erases thin border rules on the OCR copy so characters never fuse with table lines
 */
export function analyzeAndPrepareVisionCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  enhanceContrast = true
): VisionPreprocessResult {
  const srcW = source instanceof HTMLCanvasElement ? source.width : source.naturalWidth || source.width;
  const srcH = source instanceof HTMLCanvasElement ? source.height : source.naturalHeight || source.height;
  const targetScale = srcW < 1750 ? Math.min(2.6, Math.max(1.2, 1800 / Math.max(1, srcW))) : 1;

  const w = Math.max(1, Math.round(srcW * targetScale));
  const h = Math.max(1, Math.round(srcH * targetScale));

  const ocrCanvas = document.createElement('canvas');
  ocrCanvas.width = w;
  ocrCanvas.height = h;
  const ctx = ocrCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { ocrCanvas, grid: null };

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);

  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const origCopy = new Uint8ClampedArray(data); // preserve original RGB for header fill sampling

  // Step 1: Grayscale luminance + per-row average brightness to detect dark/colored table headers
  const gray = new Uint8Array(w * h);
  const rowMean = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let sumY = 0;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const p = (rowOff + x) * 4;
      const lum = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
      gray[rowOff + x] = lum;
      sumY += lum;
    }
    rowMean[y] = sumY / w;
  }

  // Invert horizontal dark-header bands (mean luminance < 118 where light text sits on dark navy/slate fill)
  let bandStart = -1;
  for (let y = 0; y <= h; y++) {
    const isDarkRow = y < h && rowMean[y] < 118;
    if (isDarkRow && bandStart === -1) {
      bandStart = y;
    } else if (!isDarkRow && bandStart !== -1) {
      const bandH = y - bandStart;
      // Only invert real header strips (not 1-3px horizontal border rules!)
      if (bandH >= Math.max(12, Math.round(10 * targetScale)) && bandH <= h * 0.25) {
        for (let yy = bandStart; yy < y; yy++) {
          const rowOff = yy * w;
          for (let xx = 0; xx < w; xx++) {
            gray[rowOff + xx] = 255 - gray[rowOff + xx];
          }
        }
      }
      bandStart = -1;
    }
  }

  // Step 1b: Subtle 3x3 luminance sharpening kernel so small letters/digits never blur when upscaled
  const sharpGray = new Uint8Array(gray);
  for (let y = 1; y < h - 1; y++) {
    const off = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = off + x;
      const val =
        5 * gray[idx] -
        gray[idx - 1] -
        gray[idx + 1] -
        gray[idx - w] -
        gray[idx + w];
      sharpGray[idx] = Math.max(0, Math.min(255, val));
    }
  }
  gray.set(sharpGray);

  // Step 2: Detect border lines directly on edge contrast / non-background pixels (handles light-gray Office borders too)
  const isEdgeInk = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    isEdgeInk[i] = gray[i] < 208 ? 1 : 0;
  }

  const hLineCandidates: number[] = [];
  const minHRun = Math.max(38, Math.round(w * 0.30));
  for (let y = 1; y < h - 1; y++) {
    let run = 0;
    let maxRun = 0;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      if (isEdgeInk[rowOff + x] || gray[rowOff + x] < 192) {
        run++;
        if (run > maxRun) maxRun = run;
      } else {
        run = 0;
      }
    }
    if (maxRun >= minHRun) hLineCandidates.push(y);
  }
  const hLines = cluster1DLines(hLineCandidates, Math.max(4, Math.round(3 * targetScale)));

  // Scan vertical grid lines within vertical extent of table (or entire image)
  const yTop = hLines.length >= 2 ? Math.max(0, hLines[0] - 4) : 0;
  const yBot = hLines.length >= 2 ? Math.min(h - 1, hLines[hLines.length - 1] + 4) : h - 1;
  const spanH = Math.max(20, yBot - yTop);
  const minVRun = Math.max(28, Math.round(spanH * 0.34));

  const vLineCandidates: number[] = [];
  for (let x = 1; x < w - 1; x++) {
    let run = 0;
    let maxRun = 0;
    for (let y = yTop; y <= yBot; y++) {
      if (isEdgeInk[y * w + x] || gray[y * w + x] < 192) {
        run++;
        if (run > maxRun) maxRun = run;
      } else {
        run = 0;
      }
    }
    if (maxRun >= minVRun) vLineCandidates.push(x);
  }
  const vLines = cluster1DLines(vLineCandidates, Math.max(4, Math.round(3 * targetScale)));

  // Step 3: Build adaptive thresholded grayscale OCR canvas & erase thin gridlines so text reads crisply
  if (enhanceContrast) {
    // 2D integral image for fast local neighborhood thresholding
    const stride = w + 1;
    const integral = new Int32Array((w + 1) * (h + 1));
    for (let y = 1; y <= h; y++) {
      let rowSum = 0;
      const gOff = (y - 1) * w;
      const iOff = y * stride;
      const pOff = (y - 1) * stride;
      for (let x = 1; x <= w; x++) {
        rowSum += gray[gOff + (x - 1)];
        integral[iOff + x] = integral[pOff + x] + rowSum;
      }
    }

    const rad = Math.max(10, Math.round(12 * targetScale));
    for (let y = 0; y < h; y++) {
      const y1 = Math.max(0, y - rad);
      const y2 = Math.min(h - 1, y + rad);
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const x1 = Math.max(0, x - rad);
        const x2 = Math.min(w - 1, x + rad);
        const area = (x2 - x1 + 1) * (y2 - y1 + 1);
        const sum =
          integral[(y2 + 1) * stride + (x2 + 1)] -
          integral[y1 * stride + (x2 + 1)] -
          integral[(y2 + 1) * stride + x1] +
          integral[y1 * stride + x1];
        const localMean = sum / area;
        const val = gray[rowOff + x];
        // Boost dark text sharply against local background while keeping smooth antialiasing
        const cleaned =
          val < localMean - 11
            ? Math.max(0, Math.round((val / Math.max(1, localMean)) * 42))
            : val < localMean - 5
            ? Math.min(255, Math.round(val * 0.85))
            : 255;

        const p = (rowOff + x) * 4;
        data[p] = cleaned;
        data[p + 1] = cleaned;
        data[p + 2] = cleaned;
        data[p + 3] = 255;
      }
    }

    // Gently erase detected horizontal & vertical grid lines (leave glyph strokes crossing gaps untouched)
    const eraseThick = Math.max(2, Math.round(2 * targetScale));
    for (const ly of hLines) {
      for (let dy = -eraseThick; dy <= eraseThick; dy++) {
        const yy = ly + dy;
        if (yy < 1 || yy >= h - 1) continue;
        for (let x = 0; x < w; x++) {
          const p = (yy * w + x) * 4;
          const aboveP = ((Math.max(0, ly - eraseThick - 2)) * w + x) * 4;
          const belowP = ((Math.min(h - 1, ly + eraseThick + 2)) * w + x) * 4;
          if (data[aboveP] > 210 && data[belowP] > 210) {
            data[p] = 255;
            data[p + 1] = 255;
            data[p + 2] = 255;
          }
        }
      }
    }
    for (const lx of vLines) {
      for (let dx = -eraseThick; dx <= eraseThick; dx++) {
        const xx = lx + dx;
        if (xx < 1 || xx >= w - 1) continue;
        for (let y = yTop; y <= yBot; y++) {
          const p = (y * w + xx) * 4;
          const leftP = (y * w + Math.max(0, lx - eraseThick - 2)) * 4;
          const rightP = (y * w + Math.min(w - 1, lx + eraseThick + 2)) * 4;
          if (data[leftP] > 210 && data[rightP] > 210) {
            data[p] = 255;
            data[p + 1] = 255;
            data[p + 2] = 255;
          }
        }
      }
    }

    ctx.putImageData(img, 0, 0);
  }

  // Build VisionGridGeometry if valid horizontal & vertical grid rules were discovered
  let grid: VisionGridGeometry | null = null;
  if (hLines.length >= 2 && vLines.length >= 2) {
    const minBandSize = Math.max(10, Math.round(8 * targetScale));
    const rowBounds: [number, number][] = [];
    for (let i = 0; i < hLines.length - 1; i++) {
      if (hLines[i + 1] - hLines[i] >= minBandSize) {
        rowBounds.push([hLines[i], hLines[i + 1]]);
      }
    }
    const colBounds: [number, number][] = [];
    for (let i = 0; i < vLines.length - 1; i++) {
      if (vLines[i + 1] - vLines[i] >= minBandSize) {
        colBounds.push([vLines[i], vLines[i + 1]]);
      }
    }

    if (rowBounds.length >= 2 && colBounds.length >= 2) {
      // Sample original Row 0 background color from corners inside first header cell
      let headerBgHex: string | undefined;
      const sampleX = Math.min(w - 1, Math.round((colBounds[0][0] + colBounds[0][1]) / 2));
      const sampleY = Math.min(h - 1, rowBounds[0][0] + 5);
      const sp = (sampleY * w + sampleX) * 4;
      const r = origCopy[sp];
      const g = origCopy[sp + 1];
      const b = origCopy[sp + 2];
      // Record tint if distinct from plain pure white (#f8fafc..#ffffff)
      if (r < 240 || g < 240 || b < 240) {
        headerBgHex = rgbToHex(r, g, b);
      }
      grid = { rowBounds, colBounds, headerBgHex };
    }
  }

  return { ocrCanvas, grid };
}

/**
 * Renders a crisp padded white-bordered crop canvas for a single table cell inside a detected grid,
 * scaling small cells upward so LSTM recognizes isolated digits, short words, and checkboxes cleanly.
 */
export function renderVisionCellCropCanvas(
  ocrCanvas: HTMLCanvasElement,
  grid: VisionGridGeometry,
  rowIdx: number,
  colIdx: number
): HTMLCanvasElement | null {
  const [x0, x1] = grid.colBounds[colIdx];
  const [y0, y1] = grid.rowBounds[rowIdx];
  const padInset = 3;
  const sx = Math.max(0, x0 + padInset);
  const sy = Math.max(0, y0 + padInset);
  const sw = Math.max(1, x1 - padInset - sx);
  const sh = Math.max(1, y1 - padInset - sy);
  if (sw < 6 || sh < 6) return null;

  const scaleUp = sh < 44 ? 2.2 : sw < 90 ? 1.8 : 1.35;
  const whiteMargin = 18;
  const crop = document.createElement('canvas');
  crop.width = Math.round(sw * scaleUp + whiteMargin * 2);
  crop.height = Math.round(sh * scaleUp + whiteMargin * 2);
  const ctx = crop.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, crop.width, crop.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(
    ocrCanvas,
    sx,
    sy,
    sw,
    sh,
    whiteMargin,
    whiteMargin,
    Math.round(sw * scaleUp),
    Math.round(sh * scaleUp)
  );
  return crop;
}

export function mapTokensToVisionCells(
  tokens: SpatialToken[],
  grid: VisionGridGeometry
): {
  buckets: SpatialToken[][][];
  outsideAbove: SpatialToken[];
  outsideBelow: SpatialToken[];
} {
  const rowCount = grid.rowBounds.length;
  const colCount = grid.colBounds.length;
  const gridTop = grid.rowBounds[0]?.[0] ?? 0;
  const gridBottom = grid.rowBounds[rowCount - 1]?.[1] ?? Infinity;

  const buckets: SpatialToken[][][] = Array.from({ length: rowCount }, () =>
    Array.from({ length: colCount }, () => [])
  );
  const outsideAbove: SpatialToken[] = [];
  const outsideBelow: SpatialToken[] = [];

  for (const tok of tokens) {
    const cx = (tok.x0 + tok.x1) / 2;
    const cy = (tok.y0 + tok.y1) / 2;

    if (cy < gridTop - 10) {
      outsideAbove.push(tok);
      continue;
    }
    if (cy > gridBottom + 10) {
      outsideBelow.push(tok);
      continue;
    }

    let rIdx = grid.rowBounds.findIndex(([y0, y1]) => cy >= y0 - 4 && cy <= y1 + 4);
    if (rIdx < 0) {
      let bestDist = Infinity;
      grid.rowBounds.forEach(([y0, y1], idx) => {
        const d = Math.abs(cy - (y0 + y1) / 2);
        if (d < bestDist && d < 36) {
          bestDist = d;
          rIdx = idx;
        }
      });
    }
    if (rIdx < 0) continue;

    let cIdx = grid.colBounds.findIndex(([x0, x1]) => cx >= x0 - 4 && cx <= x1 + 4);
    if (cIdx < 0) {
      let bestDist = Infinity;
      grid.colBounds.forEach(([x0, x1], idx) => {
        const d = Math.abs(cx - (x0 + x1) / 2);
        if (d < bestDist && d < 40) {
          bestDist = d;
          cIdx = idx;
        }
      });
    }
    if (cIdx < 0) continue;

    buckets[rIdx][cIdx].push(tok);
  }

  return { buckets, outsideAbove, outsideBelow };
}

/**
 * Maps spatially located OCR tokens (plus optional high-accuracy per-cell crop overrides)
 * directly onto Vision-detected table grid cells, preserving exact columns, empty cells,
 * multi-line cells, alignments, proportional widths, and header styling.
 */
export function buildTableFromVisionGrid(
  tokens: SpatialToken[],
  grid: VisionGridGeometry,
  caption = '',
  cellOverrides?: Record<string, string>
): TableBlock {
  const rowCount = grid.rowBounds.length;
  const { buckets: cellTokenBuckets } = mapTokensToVisionCells(tokens, grid);

  const colPixelWidths = grid.colBounds.map(([x0, x1]) => Math.max(12, x1 - x0));
  const totalW = colPixelWidths.reduce((a, b) => a + b, 0) || 100;
  const colWidths = colPixelWidths.map((cw) => Number(((cw / totalW) * 100).toFixed(2)));

  const rows: TableCell[][] = cellTokenBuckets.map((rowBuckets, rIdx) => {
    const isHeader = rIdx === 0 && rowCount > 1;
    let headerTextColor: string | undefined;
    if (isHeader && grid.headerBgHex && grid.headerBgHex.length === 7) {
      const hr = parseInt(grid.headerBgHex.slice(1, 3), 16);
      const hg = parseInt(grid.headerBgHex.slice(3, 5), 16);
      const hb = parseInt(grid.headerBgHex.slice(5, 7), 16);
      const lum = 0.299 * hr + 0.587 * hg + 0.114 * hb;
      if (lum < 140) headerTextColor = '#ffffff';
    }
    return rowBuckets.map((bucket, cIdx) => {
      const overrideVal = cellOverrides?.[`${rIdx}:${cIdx}`];
      if (bucket.length === 0 && !overrideVal) {
        return createCell({
          raw: '',
          bold: isHeader,
          bgColor: isHeader ? grid.headerBgHex : undefined,
          color: isHeader ? headerTextColor : undefined,
        });
      }

      let raw = '';
      if (overrideVal !== undefined && overrideVal.trim() !== '') {
        raw = overrideVal.trim();
      } else {
        // Group bucket tokens by Y line inside the cell to preserve multi-line content
        const sorted = [...bucket].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
        const subLines: SpatialToken[][] = [];
        for (const tok of sorted) {
          const tMidY = (tok.y0 + tok.y1) / 2;
          const lastLine = subLines[subLines.length - 1];
          if (lastLine) {
            const avgMidY =
              lastLine.reduce((acc, s) => acc + (s.y0 + s.y1) / 2, 0) / lastLine.length;
            const avgH = Math.max(8, lastLine[0].y1 - lastLine[0].y0);
            if (Math.abs(tMidY - avgMidY) <= avgH * 0.6) {
              lastLine.push(tok);
              continue;
            }
          }
          subLines.push([tok]);
        }

        raw = subLines
          .map((line) =>
            line
              .sort((a, b) => a.x0 - b.x0)
              .map((t) => t.text)
              .join(' ')
              .trim()
          )
          .filter(Boolean)
          .join('\n')
          .trim();
      }

      if (!isHeader && (raw === '✓' || raw === '✔' || raw === '☑' || raw === '[x]')) {
        return createCell({ kind: 'checkbox', checkState: 'checked', align: 'center' });
      }
      if (!isHeader && (raw === '✗' || raw === '✘' || raw === '✖')) {
        return createCell({ kind: 'checkbox', checkState: 'crossed', align: 'center' });
      }
      if (!isHeader && (raw === '☐' || raw === '[ ]')) {
        return createCell({ kind: 'checkbox', checkState: 'unchecked', align: 'center' });
      }

      // Infer cell horizontal alignment from position inside column boundary
      const [colX0, colX1] = grid.colBounds[cIdx];
      const cellSpan = Math.max(1, colX1 - colX0);
      const isNum = /^[-+$₹€]?\s*[\d,]+(\.\d+)?%?$/.test(raw);
      let align: CellAlign = isNum ? 'right' : 'left';
      if (!isNum && bucket.length > 0) {
        const contentMinX = Math.min(...bucket.map((b) => b.x0));
        const contentMaxX = Math.max(...bucket.map((b) => b.x1));
        const leftPad = Math.max(0, contentMinX - colX0);
        const rightPad = Math.max(0, colX1 - contentMaxX);
        if (Math.abs(leftPad - rightPad) < cellSpan * 0.12 && leftPad > cellSpan * 0.16) {
          align = 'center';
        }
      }

      return createCell({
        raw,
        bold: isHeader,
        align,
        bgColor: isHeader ? grid.headerBgHex : undefined,
        color: isHeader ? headerTextColor : undefined,
      });
    });
  });

  // Drop trailing/leading completely empty rows if border margin created ghost strips
  const trimmedRows = rows.filter((row, idx) => idx === 0 || row.some((c) => c.raw !== '' || c.kind === 'checkbox'));

  return {
    id: nextId('tbl'),
    type: 'table',
    caption,
    hasHeaderRow: trimmedRows.length > 1,
    striped: true,
    showGridLines: true,
    keepOnSinglePage: true,
    colWidths,
    rows: trimmedRows.length > 0 ? trimmedRows : rows,
  };
}

/**
 * Preserves surrounding headings/paragraphs above and below a Vision-detected bordered table.
 */
export function reconstructMixedLayoutWithVisionGrid(
  tokens: SpatialToken[],
  grid: VisionGridGeometry,
  cellOverrides?: Record<string, string>,
  caption = ''
): DocBlock[] {
  const { outsideAbove, outsideBelow } = mapTokensToVisionCells(tokens, grid);
  const aboveBlocks = outsideAbove.length > 0 ? reconstructBlocksFromSpatialTokens(outsideAbove) : [];
  const tableBlock = buildTableFromVisionGrid(tokens, grid, caption, cellOverrides);
  const belowBlocks = outsideBelow.length > 0 ? reconstructBlocksFromSpatialTokens(outsideBelow) : [];
  return [...aboveBlocks, tableBlock, ...belowBlocks];
}
