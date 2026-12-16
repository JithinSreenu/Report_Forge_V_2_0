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
    caption?: string;
    onProgress?: OcrProgressCallback;
  } = {}
): Promise<{ text: string; tsv: string; blocks: DocBlock[]; confidence: number }> {
  const { enhanceContrast = true, forceTable = false, caption = '', onProgress } = options;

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
  let visionGrid: ReturnType<typeof analyzeAndPrepareVisionCanvas>['grid'] = null;

  if (canvasOrImg) {
    const visionRes = analyzeAndPrepareVisionCanvas(canvasOrImg, enhanceContrast);
    ocrCanvas = visionRes.ocrCanvas;
    ocrInput = visionRes.ocrCanvas;
    visionGrid = visionRes.grid;
  }

  let worker: Worker;
  try {
    worker = await getOrCreatePooledWorker();
  } catch (err) {
    pooledWorkerPromise = null;
    throw err;
  }

  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO, user_defined_dpi: '300' });
    const result = await worker.recognize(
      ocrInput,
      {},
      { text: true, tsv: true }
    );
    let rawText = result.data.text || '';
    let tsv = result.data.tsv || '';
    const confidence = result.data.confidence ?? 0;
    let tokens = tsv ? parseTesseractTsvToTokens(tsv) : [];

    // Sparse / borderless fallback pass if default segmentation missed items
    if (!visionGrid && tokens.length < 4 && ocrCanvas) {
      onProgress?.('Running sparse layout pass for borderless columns...', 78);
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      const sparseRes = await worker.recognize(ocrInput, {}, { text: true, tsv: true });
      const sparseTokens = sparseRes.data.tsv ? parseTesseractTsvToTokens(sparseRes.data.tsv) : [];
      if (sparseTokens.length > tokens.length) {
        tokens = sparseTokens;
        tsv = sparseRes.data.tsv || tsv;
        rawText = sparseRes.data.text || rawText;
      }
      await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
    }

    let blocks: DocBlock[] = [];
    if (visionGrid && ocrCanvas) {
      // Hybrid per-cell crop refinement for missing, header, or low-confidence cells containing ink
      const { buckets } = mapTokensToVisionCells(tokens, visionGrid);
      const cellOverrides: Record<string, string> = {};
      const totalCells = visionGrid.rowBounds.length * visionGrid.colBounds.length;
      const maxCropRefineCells = 120;

      if (totalCells <= maxCropRefineCells) {
        const targets: { r: number; c: number }[] = [];
        for (let r = 0; r < visionGrid.rowBounds.length; r++) {
          for (let c = 0; c < visionGrid.colBounds.length; c++) {
            const cellTokens = buckets[r][c];
            const minConf =
              cellTokens.length > 0
                ? Math.min(...cellTokens.map((t) => t.conf ?? 90))
                : 0;
            if (cellTokens.length === 0 || minConf < 78) {
              targets.push({ r, c });
            }
          }
        }

        if (targets.length > 0) {
          onProgress?.(`Refining ${targets.length} table cell(s) pixel-by-pixel...`, 84);
          await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
          for (let idx = 0; idx < targets.length; idx++) {
            const { r, c } = targets[idx];
            const crop = renderVisionCellCropCanvas(ocrCanvas, visionGrid, r, c);
            if (!crop) continue;
            // Fast ink check: skip truly empty white cells
            const cCtx = crop.getContext('2d', { willReadFrequently: true });
            if (cCtx) {
              const imgData = cCtx.getImageData(0, 0, crop.width, crop.height).data;
              let darkPixels = 0;
              for (let p = 0; p < imgData.length; p += 16) {
                if (imgData[p] < 190) darkPixels++;
              }
              if (darkPixels < 3) continue;
            }
            const cellRes = await worker.recognize(crop, {}, { text: true });
            const cleanedCell = (cellRes.data.text || '')
              .replace(/\r\n/g, '\n')
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean)
              .join('\n')
              .trim();
            if (cleanedCell) {
              cellOverrides[`${r}:${c}`] = cleanedCell;
            }
          }
          await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
        }
      }

      blocks = reconstructMixedLayoutWithVisionGrid(tokens, visionGrid, cellOverrides, caption);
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
