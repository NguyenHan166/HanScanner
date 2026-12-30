import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import type { NewPagePayload } from '../db/repository';
import { FULL_QUAD } from '../engine/geometry';
import { canvasToBlob, createThumbnailBlob, releaseCanvas } from '../engine/processor';
import { sanitizeFilename } from '../utils/format';

let pdfjsReady = false;
async function loadPdfJs() {
  const pdfjsLib = await import('pdfjs-dist');
  if (!pdfjsReady) {
    // Load bundled local worker so PDF import works 100% offline with zero CDN dependency
    const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
    pdfjsReady = true;
  }
  return pdfjsLib;
}

/**
 * Parses a human-friendly 1-based page range string such as "1, 3-5, 2"
 * into sorted, unique 0-based indices strictly within [0, totalPages - 1].
 */
export function parsePageRange(input: string, totalPages: number): number[] {
  if (!Number.isFinite(totalPages) || totalPages <= 0) return [];
  const trimmed = input.trim();
  if (!trimmed) return [];

  const result = new Set<number>();
  const parts = trimmed.split(/[,;\s]+/).filter(Boolean);

  for (const part of parts) {
    const match = part.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
    if (match) {
      let start = parseInt(match[1], 10);
      let end = parseInt(match[2], 10);
      if (start > end) {
        const tmp = start;
        start = end;
        end = tmp;
      }
      const lo = Math.max(1, start);
      const hi = Math.min(totalPages, end);
      for (let p = lo; p <= hi; p++) result.add(p - 1);
      continue;
    }

    if (/^\d+$/.test(part)) {
      const num = parseInt(part, 10);
      if (num >= 1 && num <= totalPages) result.add(num - 1);
    }
  }

  return Array.from(result).sort((a, b) => a - b);
}

/**
 * Lossless vector merge of multiple PDF documents using pdf-lib.
 */
export async function mergePdfBytes(pdfList: Uint8Array[], title?: string): Promise<Uint8Array> {
  if (pdfList.length === 0) {
    throw new Error('Cần ít nhất 1 tệp PDF để gộp');
  }

  const merged = await PDFDocument.create();
  if (title) merged.setTitle(title);
  merged.setCreator('HanScanner PWA');
  merged.setProducer('HanScanner (Client-side)');
  merged.setCreationDate(new Date());

  for (const bytes of pdfList) {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: false });
    const copied = await merged.copyPages(src, src.getPageIndices());
    for (const page of copied) {
      merged.addPage(page);
    }
  }

  return merged.save();
}

/**
 * Lossless extraction of selected 0-based pages from a PDF document.
 */
export async function splitPdfBytes(
  pdfBytes: Uint8Array,
  zeroBasedIndices: number[],
  title?: string
): Promise<Uint8Array> {
  const src = await PDFDocument.load(pdfBytes, { ignoreEncryption: false });
  const total = src.getPageCount();
  const valid = Array.from(
    new Set(zeroBasedIndices.filter((i) => Number.isInteger(i) && i >= 0 && i < total))
  ).sort((a, b) => a - b);

  if (valid.length === 0) {
    throw new Error('Vui lòng chọn ít nhất 1 trang hợp lệ');
  }

  const out = await PDFDocument.create();
  if (title) out.setTitle(title);
  out.setCreator('HanScanner PWA');
  out.setProducer('HanScanner (Client-side)');
  out.setCreationDate(new Date());

  const copied = await out.copyPages(src, valid);
  for (const page of copied) out.addPage(page);

  return out.save();
}

export async function getPdfPageCount(blob: Blob): Promise<number> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  try {
    const doc = await PDFDocument.load(buf);
    return doc.getPageCount();
  } catch {
    const pdfjsLib = await loadPdfJs();
    const task = pdfjsLib.getDocument({ data: buf });
    try {
      const pdf = await task.promise;
      return pdf.numPages;
    } finally {
      await task.destroy();
    }
  }
}

/**
 * Rasterizes pages of a PDF file into HanScanner NewPagePayload objects using local pdf.js worker.
 */
export async function importPdfFileToPages(
  file: Blob,
  options?: {
    maxPages?: number;
    maxDim?: number;
    pageIndices?: number[];
    onProgress?: (done: number, total: number) => void;
  }
): Promise<NewPagePayload[]> {
  const maxPages = options?.maxPages ?? 30;
  const maxDim = options?.maxDim ?? 1800;

  const pdfjsLib = await loadPdfJs();
  const raw = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data: raw });
  const pdf = await loadingTask.promise;

  try {
    const totalInPdf = pdf.numPages;
    const chosen =
      options?.pageIndices && options.pageIndices.length > 0
        ? options.pageIndices.filter((i) => i >= 0 && i < totalInPdf).slice(0, maxPages)
        : Array.from({ length: Math.min(totalInPdf, maxPages) }, (_, i) => i);

    const payloads: NewPagePayload[] = [];
    for (let k = 0; k < chosen.length; k++) {
      const pageNum = chosen[k] + 1;
      const page = await pdf.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.min(2.4, maxDim / Math.max(baseViewport.width, baseViewport.height, 1));
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));

      try {
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Không khởi tạo được Canvas để đọc PDF');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({ canvasContext: ctx, viewport, canvas }).promise;

        const [imgBlob, thumbBlob] = await Promise.all([
          canvasToBlob(canvas, 'image/jpeg', 0.89),
          createThumbnailBlob(canvas, 420),
        ]);

        payloads.push({
          originalBlob: imgBlob,
          processedBlob: imgBlob,
          thumbBlob,
          quad: FULL_QUAD,
          filter: 'original',
          rotation: 0,
          width: canvas.width,
          height: canvas.height,
          annotations: [],
        });
      } finally {
        releaseCanvas(canvas);
        page.cleanup();
      }
      options?.onProgress?.(k + 1, chosen.length);
    }

    return payloads;
  } finally {
    await loadingTask.destroy();
  }
}

export async function renderPdfPagesToJpgZip(
  file: Blob,
  zeroBasedIndices: number[],
  baseName: string,
  onProgress?: (done: number, total: number) => void
): Promise<{ blob: Blob; filename: string; mimeType: string; sizeBytes: number }> {
  const pages = await importPdfFileToPages(file, {
    pageIndices: zeroBasedIndices,
    maxPages: 50,
    maxDim: 1850,
    onProgress,
  });
  const safeBase = sanitizeFilename(baseName, 'PDF');

  if (pages.length === 1) {
    const num = zeroBasedIndices[0] + 1;
    const filename = `${safeBase}-trang-${num}.jpg`;
    return {
      blob: pages[0].processedBlob,
      filename,
      mimeType: 'image/jpeg',
      sizeBytes: pages[0].processedBlob.size,
    };
  }

  const zip = new JSZip();
  pages.forEach((p, idx) => {
    const pageNum = String(zeroBasedIndices[idx] + 1).padStart(2, '0');
    zip.file(`${safeBase}-trang-${pageNum}.jpg`, p.processedBlob);
  });
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  const filename = `${safeBase}-anh.zip`;
  return { blob, filename, mimeType: 'application/zip', sizeBytes: blob.size };
}
