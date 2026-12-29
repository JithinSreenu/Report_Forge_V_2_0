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
  otsuCanvas?: HTMLCanvasElement;
  grid: VisionGridGeometry | null;
  grids: VisionGridGeometry[];
}

/**
 * Estimates slight page tilt (-4° .. +4°) using horizontal ink projection variance
 * on a fast downsampled buffer. Returns 0 when already straight (<0.35°).
 */
function estimateSkewAngleDeg(gray: Uint8Array, w: number, h: number): number {
  const maxDim = 260;
  const step = Math.max(1, Math.floor(Math.max(w, h) / maxDim));
  const sw = Math.max(8, Math.floor(w / step));
  const sh = Math.max(8, Math.floor(h / step));
  const ink = new Uint8Array(sw * sh);
  let inkCount = 0;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const v = gray[y * step * w + x * step];
      if (v < 165) {
        ink[y * sw + x] = 1;
        inkCount++;
      }
    }
  }
  if (inkCount < 80) return 0;

  let bestAngle = 0;
  let bestVar = -1;
  let zeroVar = 0;
  const cx = sw / 2;
  const cy = sh / 2;
  const rowCounts = new Float32Array(sh);

  for (let deg = -4.0; deg <= 4.001; deg += 0.5) {
    const rad = (deg * Math.PI) / 180;
    const sinA = Math.sin(rad);
    const cosA = Math.cos(rad);
    rowCounts.fill(0);
    for (let y = 0; y < sh; y++) {
      const dy = y - cy;
      for (let x = 0; x < sw; x++) {
        if (!ink[y * sw + x]) continue;
        const ry = Math.round(cy + (x - cx) * sinA + dy * cosA);
        if (ry >= 0 && ry < sh) rowCounts[ry] += 1;
      }
    }
    let sumSq = 0;
    for (let y = 0; y < sh; y++) {
      const c = rowCounts[y];
      sumSq += c * c;
    }
    if (Math.abs(deg) < 0.01) zeroVar = sumSq;
    if (sumSq > bestVar) {
      bestVar = sumSq;
      bestAngle = deg;
    }
  }
  // Only rotate when improvement is significant (> 6% higher projection energy)
  if (Math.abs(bestAngle) < 0.4 || bestVar < zeroVar * 1.06) return 0;
  return bestAngle;
}

/**
 * Computes global Otsu threshold for clean high-contrast printed/PDF documents.
 */
function computeOtsuThreshold(gray: Uint8Array): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let maxVar = 0;
  let threshold = 160;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) {
      maxVar = between;
      threshold = t;
    }
  }
  return Math.max(95, Math.min(220, threshold));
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
  if (!ctx) return { ocrCanvas, grid: null, grids: [] };

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);

  let img = ctx.getImageData(0, 0, w, h);
  let data = img.data;

  // Step 0: Automatic Deskew for tilted scans/photos (only rotates if confident improvement > 6%)
  if (enhanceContrast && w > 180 && h > 120) {
    const preGray = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      preGray[i] = Math.round(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);
    }
    const skewDeg = estimateSkewAngleDeg(preGray, w, h);
    if (skewDeg !== 0) {
      const rotCanvas = document.createElement('canvas');
      rotCanvas.width = w;
      rotCanvas.height = h;
      const rCtx = rotCanvas.getContext('2d');
      if (rCtx) {
        rCtx.fillStyle = '#ffffff';
        rCtx.fillRect(0, 0, w, h);
        rCtx.translate(w / 2, h / 2);
        rCtx.rotate((-skewDeg * Math.PI) / 180);
        rCtx.drawImage(ocrCanvas, -w / 2, -h / 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(rotCanvas, 0, 0);
        img = ctx.getImageData(0, 0, w, h);
        data = img.data;
      }
    }
  }

  const origCopy = new Uint8ClampedArray(data); // preserve original RGB for header fill sampling

  // Step 1: Grayscale luminance + per-row brightness/bright-text stats for true dark header bands
  const gray = new Uint8Array(w * h);
  const rowMean = new Float32Array(h);
  const rowBrightCount = new Uint32Array(h);
  for (let y = 0; y < h; y++) {
    let sumY = 0;
    let bright = 0;
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const p = (rowOff + x) * 4;
      const lum = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
      gray[rowOff + x] = lum;
      sumY += lum;
      if (lum > 185) bright++;
    }
    rowMean[y] = sumY / w;
    rowBrightCount[y] = bright;
  }

  // Invert horizontal dark-header bands ONLY when white text sits on solid dark fill
  let bandStart = -1;
  for (let y = 0; y <= h; y++) {
    const isDarkRow = y < h && rowMean[y] < 126 && rowBrightCount[y] >= 2;
    if (isDarkRow && bandStart === -1) {
      bandStart = y;
    } else if (!isDarkRow && bandStart !== -1) {
      const bandH = y - bandStart;
      if (bandH >= Math.max(12, Math.round(10 * targetScale)) && bandH <= h * 0.22) {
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

  // Step 1b: Build clean global Otsu canvas BEFORE adaptive thresholding for dual-pass voting
  let otsuCanvas: HTMLCanvasElement | undefined;
  if (enhanceContrast) {
    const otsuT = computeOtsuThreshold(gray);
    otsuCanvas = document.createElement('canvas');
    otsuCanvas.width = w;
    otsuCanvas.height = h;
    const oCtx = otsuCanvas.getContext('2d');
    if (oCtx) {
      const oImg = oCtx.createImageData(w, h);
      const od = oImg.data;
      for (let i = 0; i < w * h; i++) {
        const g = gray[i];
        const v = g < otsuT - 18 ? 0 : g > otsuT + 14 ? 255 : Math.round(((g - (otsuT - 18)) / 32) * 255);
        od[i * 4] = v;
        od[i * 4 + 1] = v;
        od[i * 4 + 2] = v;
        od[i * 4 + 3] = 255;
      }
      oCtx.putImageData(oImg, 0, 0);
    }
  }

  // Step 2: Detect border lines directly on edge contrast (handles light-gray & dark Office borders cleanly without sharpening noise!)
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

  // Build one or MORE independent VisionGridGeometry tables (supports multiple stacked tables per page!)
  const grids: VisionGridGeometry[] = [];
  if (hLines.length >= 2) {
    const minBandSize = Math.max(10, Math.round(8 * targetScale));
    // Split horizontal line clusters when a gap contains NO vertical lines spanning it (separate stacked tables!)
    const tableHLinesGroups: number[][] = [];
    let curGroup: number[] = [hLines[0]];
    for (let i = 1; i < hLines.length; i++) {
      const yPrev = hLines[i - 1];
      const yCur = hLines[i];
      const gap = yCur - yPrev;
      let bridgedCols = 0;
      if (gap > Math.max(40, Math.round(28 * targetScale)) && vLines.length >= 2) {
        for (const lx of vLines) {
          let dark = 0;
          const samples = Math.min(20, gap - 4);
          for (let s = 1; s <= samples; s++) {
            const sy = Math.round(yPrev + (s / (samples + 1)) * gap);
            if (gray[sy * w + lx] < 208) dark++;
          }
          if (dark >= samples * 0.5) bridgedCols++;
        }
      }
      if (gap > Math.max(40, Math.round(28 * targetScale)) && bridgedCols < 2) {
        if (curGroup.length >= 2) tableHLinesGroups.push(curGroup);
        curGroup = [yCur];
      } else {
        curGroup.push(yCur);
      }
    }
    if (curGroup.length >= 2) tableHLinesGroups.push(curGroup);

    for (const grpH of tableHLinesGroups) {
      const gTop = grpH[0];
      const gBot = grpH[grpH.length - 1];
      const gSpanH = Math.max(18, gBot - gTop);
      const localMinVRun = Math.max(20, Math.round(gSpanH * 0.45));
      const localVCand: number[] = [];
      for (let x = 1; x < w - 1; x++) {
        let run = 0;
        let maxRun = 0;
        for (let y = gTop; y <= gBot; y++) {
          if (isEdgeInk[y * w + x] || gray[y * w + x] < 192) {
            run++;
            if (run > maxRun) maxRun = run;
          } else {
            run = 0;
          }
        }
        if (maxRun >= localMinVRun) localVCand.push(x);
      }
      const localVLines = cluster1DLines(localVCand, Math.max(4, Math.round(3 * targetScale)));
      if (localVLines.length < 2) continue;

      const rowBounds: [number, number][] = [];
      for (let i = 0; i < grpH.length - 1; i++) {
        if (grpH[i + 1] - grpH[i] >= minBandSize) rowBounds.push([grpH[i], grpH[i + 1]]);
      }
      const colBounds: [number, number][] = [];
      for (let i = 0; i < localVLines.length - 1; i++) {
        if (localVLines[i + 1] - localVLines[i] >= minBandSize) colBounds.push([localVLines[i], localVLines[i + 1]]);
      }
      if (rowBounds.length >= 2 && colBounds.length >= 2) {
        let headerBgHex: string | undefined;
        const sampleX = Math.min(w - 1, Math.round((colBounds[0][0] + colBounds[0][1]) / 2));
        const sampleY = Math.min(h - 1, rowBounds[0][0] + 5);
        const sp = (sampleY * w + sampleX) * 4;
        const r = origCopy[sp];
        const g = origCopy[sp + 1];
        const b = origCopy[sp + 2];
        if (r < 240 || g < 240 || b < 240) {
          headerBgHex = rgbToHex(r, g, b);
        }
        grids.push({ rowBounds, colBounds, headerBgHex });
      }
    }
  }

  return { ocrCanvas, otsuCanvas, grid: grids[0] ?? null, grids };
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
 * Preserves surrounding headings/paragraphs above, between, and below one or more Vision-detected bordered tables.
 */
export function reconstructMixedLayoutWithVisionGrid(
  tokens: SpatialToken[],
  gridOrGrids: VisionGridGeometry | VisionGridGeometry[],
  cellOverrides?: Record<string, string>,
  caption = ''
): DocBlock[] {
  const grids = (Array.isArray(gridOrGrids) ? gridOrGrids : [gridOrGrids])
    .filter((g) => g.rowBounds.length >= 2 && g.colBounds.length >= 2)
    .sort((a, b) => a.rowBounds[0][0] - b.rowBounds[0][0]);

  if (grids.length === 0) return reconstructBlocksFromSpatialTokens(tokens);
  if (grids.length === 1) {
    const { outsideAbove, outsideBelow } = mapTokensToVisionCells(tokens, grids[0]);
    const aboveBlocks = outsideAbove.length > 0 ? reconstructBlocksFromSpatialTokens(outsideAbove) : [];
    const tableBlock = buildTableFromVisionGrid(tokens, grids[0], caption, cellOverrides);
    const belowBlocks = outsideBelow.length > 0 ? reconstructBlocksFromSpatialTokens(outsideBelow) : [];
    return [...aboveBlocks, tableBlock, ...belowBlocks];
  }

  // Multiple stacked tables on the same page: slice tokens cleanly into above / table_i / between / below
  const blocks: DocBlock[] = [];
  let cursorY = -Infinity;
  grids.forEach((g, idx) => {
    const gTop = g.rowBounds[0][0];
    const gBot = g.rowBounds[g.rowBounds.length - 1][1];
    const gapTokens = tokens.filter((t) => {
      const cy = (t.y0 + t.y1) / 2;
      return cy > cursorY && cy < gTop - 10;
    });
    if (gapTokens.length > 0) {
      blocks.push(...reconstructBlocksFromSpatialTokens(gapTokens));
    }
    const tableTokens = tokens.filter((t) => {
      const cy = (t.y0 + t.y1) / 2;
      return cy >= gTop - 10 && cy <= gBot + 10;
    });
    const scopedOverrides: Record<string, string> = {};
    if (cellOverrides) {
      const prefix = `${idx}:`;
      Object.entries(cellOverrides).forEach(([k, v]) => {
        if (k.startsWith(prefix)) scopedOverrides[k.slice(prefix.length)] = v;
        else if (idx === 0 && k.split(':').length === 2) scopedOverrides[k] = v;
      });
    }
    blocks.push(
      buildTableFromVisionGrid(
        tableTokens,
        g,
        idx === 0 ? caption : '',
        Object.keys(scopedOverrides).length > 0 ? scopedOverrides : undefined
      )
    );
    cursorY = gBot + 10;
  });

  const tailTokens = tokens.filter((t) => (t.y0 + t.y1) / 2 > cursorY);
  if (tailTokens.length > 0) {
    blocks.push(...reconstructBlocksFromSpatialTokens(tailTokens));
  }
  return blocks;
}
