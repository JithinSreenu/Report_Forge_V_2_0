import { createWorker, PSM, type Worker } from 'tesseract.js';
import tesseractWorkerCode from 'tesseract.js/dist/worker.min.js?raw';
import tesseractCoreCode from 'tesseract.js-core/tesseract-core-lstm.wasm.js?raw';
import engTrainedDataUrl from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url';
import type { DocBlock } from '../types/document';
import {
  parseTesseractTsvToTokens,
  reconstructBlocksFromSpatialTokens,
} from './spatialTableParser';
import {
  analyzeAndPrepareVisionCanvas,
  mapTokensToVisionCells,
  reconstructMixedLayoutWithVisionGrid,
  renderVisionCellCropCanvas,
} from './visionTableOcr';

export type OcrProgressCallback = (status: string, progressPct: number) => void;
export type OcrProfile = 'auto' | 'table' | 'symbols' | 'handwriting';

/**
 * Normalizes common engineering, math, and Greek symbol OCR misreads into crisp Unicode symbols
 * (Ω, π, µ, °, ±, ≤, ≥, ×, ÷, ≠, ≈, →, √, ∞, Δ, α, β, θ, ², ³) without corrupting normal prose words.
 */
export function normalizeEngineeringSymbols(raw: string): string {
  if (!raw) return raw;
  return raw
    .replace(/(\d+(?:\.\d+)?)\s*(?:ohm|ohms|0hm|ohrn)\b/gi, '$1 Ω')
    .replace(/(\d+(?:\.\d+)?)\s*(?:kohm|kohms)\b/gi, '$1 kΩ')
    .replace(/(\d+(?:\.\d+)?)\s*(?:mohm|mohms)\b/gi, '$1 MΩ')
    .replace(/(\d+(?:\.\d+)?)\s*uF\b/g, '$1 µF')
    .replace(/(\d+(?:\.\d+)?)\s*uA\b/g, '$1 µA')
    .replace(/(\d+(?:\.\d+)?)\s*um\b/g, '$1 µm')
    .replace(/(\d+(?:\.\d+)?)\s*uH\b/g, '$1 µH')
    .replace(/(\d+(?:\.\d+)?)\s*uV\b/g, '$1 µV')
    .replace(/(\d+(?:\.\d+)?)\s*us\b/g, '$1 µs')
    .replace(/(\d+(?:\.\d+)?)\s*(?:deg\s*C|°\s*c|\boC\b)/gi, '$1 °C')
    .replace(/(\d+(?:\.\d+)?)\s*(?:deg\s*F|°\s*f|\boF\b)/gi, '$1 °F')
    .replace(/(\d+(?:\.\d+)?)\s*deg\b/gi, '$1°')
    .replace(/\+\s*\/\s*-/g, '±')
    .replace(/<=/g, '≤')
    .replace(/>=/g, '≥')
    .replace(/!=/g, '≠')
    .replace(/~=/g, '≈')
    .replace(/->/g, '→')
    .replace(/\bpi\s*(?=[*×=/+\-)\d])/gi, 'π ')
    .replace(/([=+\-(])\s*pi\b/gi, '$1 π')
    .replace(/\bsqrt\s*\(/gi, '√(')
    .replace(/\bdelta\s+([A-Z])/gi, 'Δ$1')
    .replace(/\balpha\b/gi, 'α')
    .replace(/\bbeta\b/gi, 'β')
    .replace(/\bgamma\b/gi, 'γ')
    .replace(/\btheta\b/gi, 'θ')
    .replace(/\binfinity\b/gi, '∞');
}

/**
 * Enhances faint handwriting, pencil marks, and thin Greek glyphs via local contrast boost
 * and subtle 3×3 morphological stroke closing/dilation (connects broken pen strokes).
 */
function buildHandwritingEnhancedCanvas(sourceCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return sourceCanvas;
  ctx.drawImage(sourceCanvas, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const gray = new Uint8Array(w * h);

  // Convert to grayscale with local min/max stretch (makes light blue/pencil ink pop!)
  let minL = 255;
  let maxL = 0;
  for (let i = 0; i < w * h; i++) {
    const lum = Math.round(d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114);
    gray[i] = lum;
    if (lum < minL) minL = lum;
    if (lum > maxL) maxL = lum;
  }
  const span = Math.max(20, maxL - minL);
  const stretched = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const norm = Math.round(((gray[i] - minL) / span) * 255);
    stretched[i] = norm < 195 ? Math.max(0, Math.round(norm * 0.65)) : 255;
  }

  // Subtle 3×3 min-filter (stroke thickening) to reconnect broken handwritten pen curves
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      let val = stretched[idx];
      if (val > 80) {
        const mn = Math.min(
          stretched[idx - 1],
          stretched[idx + 1],
          stretched[idx - w],
          stretched[idx + w]
        );
        if (mn < 140) val = Math.round((val + mn) * 0.5);
      }
      d[idx * 4] = val;
      d[idx * 4 + 1] = val;
      d[idx * 4 + 2] = val;
      d[idx * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

let cachedWorkerBlobUrl: string | null = null;
let cachedEngBase64: string | null = null;
let pooledWorkerPromise: Promise<Worker> | null = null;
let activeProgressHook: OcrProgressCallback | undefined;

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode.apply(null, Array.from(sub)));
  }
  return btoa(parts.join(''));
}

async function getOfflineEngBase64(): Promise<string> {
  if (cachedEngBase64) return cachedEngBase64;
  if (engTrainedDataUrl.startsWith('data:')) {
    const commaIdx = engTrainedDataUrl.indexOf(',');
    cachedEngBase64 = commaIdx >= 0 ? engTrainedDataUrl.slice(commaIdx + 1) : engTrainedDataUrl;
    return cachedEngBase64;
  }
  const resp = await fetch(engTrainedDataUrl);
  if (!resp.ok) {
    throw new Error(`Could not load bundled offline OCR language pack (${resp.status}).`);
  }
  const bytes = new Uint8Array(await resp.arrayBuffer());
  cachedEngBase64 = uint8ArrayToBase64(bytes);
  return cachedEngBase64;
}

function getOfflineWorkerUrl(engBase64: string): string {
  if (!cachedWorkerBlobUrl) {
    const langShim = `
const __OFFLINE_ENG_B64__ = ${JSON.stringify(engBase64)};
const __origFetch__ = typeof self.fetch === 'function' ? self.fetch.bind(self) : null;
self.fetch = function(input, init) {
  const reqUrl = typeof input === 'string' ? input : (input && input.url ? input.url : '');
  if (reqUrl.indexOf('__offline_tess_lang__') !== -1) {
    const bin = atob(__OFFLINE_ENG_B64__);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return Promise.resolve(new Response(bytes, { status: 200, headers: { 'Content-Type': 'application/gzip' } }));
  }
  return __origFetch__ ? __origFetch__(input, init) : Promise.reject(new Error('Network blocked in offline OCR mode'));
};
`;
    const combined = `${langShim}\n${tesseractCoreCode}\nself.TesseractCore = TesseractCore;\n${tesseractWorkerCode}`;
    const blob = new Blob([combined], { type: 'application/javascript' });
    cachedWorkerBlobUrl = URL.createObjectURL(blob);
  }
  return cachedWorkerBlobUrl;
}

async function getOrCreatePooledWorker(): Promise<Worker> {
  if (!pooledWorkerPromise) {
    pooledWorkerPromise = (async () => {
      const engBase64 = await getOfflineEngBase64();
      const workerUrl = getOfflineWorkerUrl(engBase64);
      return createWorker('eng', 1, {
        workerPath: workerUrl,
        langPath: 'https://__offline_tess_lang__.local',
        gzip: true,
        workerBlobURL: false,
        cacheMethod: 'none',
        logger: (m) => {
          if (!activeProgressHook) return;
          if (m.status === 'recognizing text') {
            const pct = Math.min(96, Math.max(25, Math.round(25 + m.progress * 70)));
            activeProgressHook(`Vision OCR reading layout (${Math.round(m.progress * 100)}%)...`, pct);
          } else if (m.status) {
            activeProgressHook(`Offline OCR: ${m.status}...`, 18);
          }
        },
      });
    })().catch((err) => {
      pooledWorkerPromise = null;
      throw err;
    });
  }
  return pooledWorkerPromise;
}

export function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image for OCR.'));
    img.src = src;
  });
}

/**
 * Vision-Enhanced 100% Offline OCR Engine:
 * 1) Runs pure pixel computer-vision analysis (upscale + dark-header auto-invert + 2D integral adaptive threshold + border gridline extraction & glyph-safe grid erasure)
 * 2) Runs pooled offline Tesseract LSTM engine
 * 3) Reconstructs exact bordered tables via Vision grid geometry (or spatial column X-band clustering for borderless layouts)
 */
export async function runOfflineOcrDetailed(
  source: Blob | HTMLCanvasElement | string,
  options: {
    enhanceContrast?: boolean;
    forceTable?: boolean;
    profile?: OcrProfile;
    caption?: string;
    onProgress?: OcrProgressCallback;
  } = {}
): Promise<{ text: string; tsv: string; blocks: DocBlock[]; confidence: number }> {
  const { enhanceContrast = true, forceTable = false, profile = 'auto', caption = '', onProgress } = options;

  onProgress?.('Analyzing table lines & contrast (Vision)...', 8);
  activeProgressHook = onProgress;

  let canvasOrImg: HTMLCanvasElement | HTMLImageElement | null = null;
  if (typeof document !== 'undefined') {
    if (source instanceof HTMLCanvasElement) {
      canvasOrImg = source;
    } else if (source instanceof Blob) {
      const imgUrl = URL.createObjectURL(source);
      try {
        canvasOrImg = await loadHtmlImage(imgUrl);
      } finally {
        URL.revokeObjectURL(imgUrl);
      }
    } else if (typeof source === 'string' && source.startsWith('data:')) {
      canvasOrImg = await loadHtmlImage(source);
    }
  }

  let ocrInput: Blob | HTMLCanvasElement | string = source;
  let ocrCanvas: HTMLCanvasElement | null = null;
  let otsuCanvas: HTMLCanvasElement | undefined;
  let visionGrid: ReturnType<typeof analyzeAndPrepareVisionCanvas>['grid'] = null;
  let visionGrids: ReturnType<typeof analyzeAndPrepareVisionCanvas>['grids'] = [];

  if (canvasOrImg) {
    const visionRes = analyzeAndPrepareVisionCanvas(canvasOrImg, enhanceContrast);
    ocrCanvas = visionRes.ocrCanvas;
    otsuCanvas = visionRes.otsuCanvas;
    ocrInput = visionRes.ocrCanvas;
    visionGrid = visionRes.grid;
    visionGrids = visionRes.grids;
  }

  const scoreTokens = (toks: { text: string; conf?: number }[]) =>
    toks.reduce((sum, t) => sum + Math.max(1, t.conf ?? 55) * Math.min(20, t.text.length), 0);

  let worker: Worker;
  try {
    worker = await getOrCreatePooledWorker();
  } catch (err) {
    pooledWorkerPromise = null;
    throw err;
  }

  try {
    const primaryPsm =
      profile === 'handwriting'
        ? PSM.SINGLE_BLOCK
        : profile === 'symbols'
        ? PSM.AUTO
        : PSM.AUTO;
    await worker.setParameters({
      tessedit_pageseg_mode: primaryPsm,
      user_defined_dpi: '300',
      preserve_interword_spaces: '1',
    });

    const inputToUse =
      profile === 'handwriting' && ocrCanvas
        ? buildHandwritingEnhancedCanvas(ocrCanvas)
        : ocrInput;

    const result = await worker.recognize(
      inputToUse,
      {},
      { text: true, tsv: true }
    );
    let rawText = normalizeEngineeringSymbols(result.data.text || '');
    let tsv = result.data.tsv || '';
    let confidence = result.data.confidence ?? 0;
    let tokens = tsv ? parseTesseractTsvToTokens(tsv) : [];
    let bestScore = scoreTokens(tokens);

    // Dual-pass Otsu voting: on crisp scans/PDFs, global Otsu binarization often beats adaptive thresholding
    if (otsuCanvas && (profile === 'auto' || profile === 'table' || profile === 'symbols') && confidence < 92) {
      onProgress?.('Cross-checking with Otsu high-contrast pass...', 62);
      const otsuRes = await worker.recognize(otsuCanvas, {}, { text: true, tsv: true });
      const otsuTokens = otsuRes.data.tsv ? parseTesseractTsvToTokens(otsuRes.data.tsv) : [];
      const otsuScore = scoreTokens(otsuTokens);
      if (otsuScore > bestScore * 1.04) {
        tokens = otsuTokens;
        tsv = otsuRes.data.tsv || tsv;
        rawText = normalizeEngineeringSymbols(otsuRes.data.text || rawText);
        confidence = otsuRes.data.confidence ?? confidence;
        bestScore = otsuScore;
      }
    }

    // Multi-pass voting for Handwriting & Symbols mode: compare Sparse Text pass against primary pass
    if ((profile === 'handwriting' || profile === 'symbols') && ocrCanvas) {
      onProgress?.(`Running multi-pass ${profile} recognition...`, 72);
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      const altInput = profile === 'handwriting' ? ocrCanvas : buildHandwritingEnhancedCanvas(ocrCanvas);
      const altRes = await worker.recognize(altInput, {}, { text: true, tsv: true });
      const altTokens = altRes.data.tsv ? parseTesseractTsvToTokens(altRes.data.tsv) : [];
      const altConf = altRes.data.confidence ?? 0;
      const altScore = scoreTokens(altTokens);
      if (altScore > bestScore || (altTokens.length >= tokens.length && altConf > confidence + 3)) {
        tokens = altTokens;
        tsv = altRes.data.tsv || tsv;
        rawText = normalizeEngineeringSymbols(altRes.data.text || rawText);
        confidence = altConf;
        bestScore = altScore;
      }
      await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
    }

    // Sparse / borderless fallback pass if default segmentation missed items
    if (!visionGrid && tokens.length < 4 && ocrCanvas) {
      onProgress?.('Running sparse layout pass for borderless columns...', 78);
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      const sparseRes = await worker.recognize(ocrInput, {}, { text: true, tsv: true });
      const sparseTokens = sparseRes.data.tsv ? parseTesseractTsvToTokens(sparseRes.data.tsv) : [];
      if (sparseTokens.length > tokens.length) {
        tokens = sparseTokens;
        tsv = sparseRes.data.tsv || tsv;
        rawText = normalizeEngineeringSymbols(sparseRes.data.text || rawText);
      }
      await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
    }

    let blocks: DocBlock[] = [];
    if (visionGrids.length > 0 && ocrCanvas) {
      // Hybrid per-cell crop refinement across ALL detected tables on the page
      const cellOverrides: Record<string, string> = {};
      let refinedCount = 0;

      for (let gIdx = 0; gIdx < visionGrids.length; gIdx++) {
        const g = visionGrids[gIdx];
        const { buckets } = mapTokensToVisionCells(tokens, g);
        const totalCells = g.rowBounds.length * g.colBounds.length;
        if (totalCells > 140) continue;

        const targets: { r: number; c: number; isSingleLine: boolean }[] = [];
        for (let r = 0; r < g.rowBounds.length; r++) {
          const rowH = g.rowBounds[r][1] - g.rowBounds[r][0];
          for (let c = 0; c < g.colBounds.length; c++) {
            const cellTokens = buckets[r][c];
            const minConf =
              cellTokens.length > 0
                ? Math.min(...cellTokens.map((t) => t.conf ?? 90))
                : 0;
            if (cellTokens.length === 0 || minConf < 82) {
              targets.push({ r, c, isSingleLine: rowH < 52 });
            }
          }
        }

        if (targets.length > 0) {
          refinedCount += targets.length;
          onProgress?.(`Refining ${refinedCount} table cell(s) pixel-by-pixel...`, 84);
          for (const { r, c, isSingleLine } of targets) {
            const crop = renderVisionCellCropCanvas(ocrCanvas, g, r, c);
            if (!crop) continue;
            const cCtx = crop.getContext('2d', { willReadFrequently: true });
            if (cCtx) {
              const imgData = cCtx.getImageData(0, 0, crop.width, crop.height).data;
              let darkPixels = 0;
              for (let p = 0; p < imgData.length; p += 16) {
                if (imgData[p] < 190) darkPixels++;
              }
              if (darkPixels < 3) continue;
            }
            await worker.setParameters({
              tessedit_pageseg_mode: isSingleLine ? PSM.SINGLE_LINE : PSM.SINGLE_BLOCK,
            });
            const cellRes = await worker.recognize(crop, {}, { text: true });
            const cleanedCell = (cellRes.data.text || '')
              .replace(/\r\n/g, '\n')
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean)
              .join('\n')
              .trim();
            if (cleanedCell) {
              cellOverrides[`${gIdx}:${r}:${c}`] = normalizeEngineeringSymbols(cleanedCell);
            }
          }
          await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
        }
      }

      blocks = reconstructMixedLayoutWithVisionGrid(tokens, visionGrids, cellOverrides, caption);
    } else if (tokens.length > 0) {
      blocks = reconstructBlocksFromSpatialTokens(tokens, { forceTable, caption });
    }

    onProgress?.('Vision OCR complete!', 100);
    return { text: rawText, tsv, blocks, confidence };
  } catch (err) {
    // Discard pooled worker if runtime threw cleanly so next call creates a fresh worker
    const oldPromise = pooledWorkerPromise;
    pooledWorkerPromise = null;
    oldPromise?.then((w) => w.terminate().catch(() => {})).catch(() => {});
    throw err;
  } finally {
    activeProgressHook = undefined;
  }
}
