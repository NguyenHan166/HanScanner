import { detectDocumentQuadFromPixels } from './edgeDetect';
import { applyFilterToPixels } from './filters';
import { DEFAULT_QUAD, estimateOutputDimensions } from './geometry';
import type { DetectionResult, FilterType, PageAdjustments, Quad, Rotation } from './types';
import { warpPerspectivePixels } from './warp';
import type { WorkerRequest, WorkerResponse } from './worker';

let workerInstance: Worker | null = null;
let workerFailed = false;
let nextReqId = 1;
const pending = new Map<
  number,
  { resolve: (res: WorkerResponse) => void; reject: (err: Error) => void }
>();

function getWorker(): Worker | null {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (!workerInstance) {
    try {
      workerInstance = new Worker(new URL('./worker.ts', import.meta.url), {
        type: 'module',
      });
      workerInstance.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const res = event.data;
        const entry = pending.get(res.id);
        if (!entry) return;
        pending.delete(res.id);
        if (res.type === 'error') {
          entry.reject(new Error(res.message));
        } else {
          entry.resolve(res);
        }
      };
      workerInstance.onerror = () => {
        workerFailed = true;
        for (const [, entry] of pending) {
          entry.reject(new Error('Image worker crashed'));
        }
        pending.clear();
        workerInstance = null;
      };
    } catch {
      workerFailed = true;
      return null;
    }
  }
  return workerInstance;
}

async function runWorkerTask(req: WorkerRequest, transfer: Transferable[]): Promise<WorkerResponse> {
  const worker = getWorker();
  if (!worker) {
    // Graceful synchronous fallback
    if (req.type === 'detect') {
      const result = detectDocumentQuadFromPixels(
        new Uint8ClampedArray(req.buffer),
        req.width,
        req.height
      );
      return { id: req.id, type: 'detect', quad: result.quad, confidence: result.confidence };
    }
    if (req.type === 'warpAndFilter') {
      const warped = warpPerspectivePixels(
        new Uint8ClampedArray(req.buffer),
        req.srcW,
        req.srcH,
        req.quad,
        req.outW,
        req.outH
      );
      const filtered = applyFilterToPixels(
        warped,
        req.outW,
        req.outH,
        req.filter,
        req.adjustments
      );
      return {
        id: req.id,
        type: 'image',
        buffer: filtered.buffer.slice(filtered.byteOffset, filtered.byteOffset + filtered.byteLength) as ArrayBuffer,
        width: req.outW,
        height: req.outH,
      };
    }
    const filtered = applyFilterToPixels(
      new Uint8ClampedArray(req.buffer),
      req.width,
      req.height,
      req.filter,
      req.adjustments
    );
    return {
      id: req.id,
      type: 'image',
      buffer: filtered.buffer.slice(filtered.byteOffset, filtered.byteOffset + filtered.byteLength) as ArrayBuffer,
      width: req.width,
      height: req.height,
    };
  }

  return new Promise<WorkerResponse>((resolve, reject) => {
    pending.set(req.id, { resolve, reject });
    try {
      worker.postMessage(req, transfer);
    } catch (err) {
      pending.delete(req.id);
      reject(err instanceof Error ? err : new Error('Worker postMessage failed'));
    }
  });
}

export function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

export function canvasToBlob(canvas: HTMLCanvasElement, mime = 'image/jpeg', quality = 0.9): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Không thể mã hóa ảnh'));
      },
      mime,
      quality
    );
  });
}

/**
 * Safely decodes an image Blob to a bounded HTMLCanvasElement (respecting EXIF orientation).
 * Clamps longest edge to `maxDim` to prevent iOS Safari canvas RAM crashes.
 */
export async function decodeImageToCanvas(
  blob: Blob,
  maxDim = 2400
): Promise<{ canvas: HTMLCanvasElement; width: number; height: number }> {
  let source: ImageBitmap | HTMLImageElement;
  let naturalW = 0;
  let naturalH = 0;
  let objectUrl: string | null = null;
  let isBitmap = false;

  try {
    if (typeof createImageBitmap === 'function') {
      try {
        source = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      } catch {
        source = await createImageBitmap(blob);
      }
      naturalW = source.width;
      naturalH = source.height;
      isBitmap = true;
    } else {
      throw new Error('No createImageBitmap');
    }
  } catch {
    objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Không thể đọc file ảnh'));
      img.src = objectUrl!;
    });
    source = img;
    naturalW = img.naturalWidth || img.width;
    naturalH = img.naturalHeight || img.height;
  }

  try {
    const longest = Math.max(naturalW, naturalH, 1);
    const scale = longest > maxDim ? maxDim / longest : 1;
    const width = Math.max(1, Math.round(naturalW * scale));
    const height = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Không khởi tạo được Canvas 2D');
    ctx.drawImage(source, 0, 0, width, height);
    return { canvas, width, height };
  } finally {
    if (isBitmap && 'close' in source) {
      source.close();
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export function rotateCanvas(srcCanvas: HTMLCanvasElement, rotation: Rotation): HTMLCanvasElement {
  const norm = ((rotation % 360) + 360) % 360;
  if (norm === 0) return srcCanvas;

  const swap = norm === 90 || norm === 270;
  const out = document.createElement('canvas');
  out.width = swap ? srcCanvas.height : srcCanvas.width;
  out.height = swap ? srcCanvas.width : srcCanvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) return srcCanvas;

  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((norm * Math.PI) / 180);
  ctx.drawImage(srcCanvas, -srcCanvas.width / 2, -srcCanvas.height / 2);
  return out;
}

/**
 * Generates a normalized copy of an uploaded/captured image capped at maxDim (for safe IndexedDB storage).
 */
export async function normalizeCaptureBlob(blob: Blob, maxDim = 2200, quality = 0.9): Promise<Blob> {
  const { canvas } = await decodeImageToCanvas(blob, maxDim);
  try {
    return await canvasToBlob(canvas, 'image/jpeg', quality);
  } finally {
    releaseCanvas(canvas);
  }
}

export async function createThumbnailBlob(sourceCanvas: HTMLCanvasElement, maxDim = 420): Promise<Blob> {
  const longest = Math.max(sourceCanvas.width, sourceCanvas.height, 1);
  const scale = longest > maxDim ? maxDim / longest : 1;
  const w = Math.max(1, Math.round(sourceCanvas.width * scale));
  const h = Math.max(1, Math.round(sourceCanvas.height * scale));
  const tCanvas = document.createElement('canvas');
  tCanvas.width = w;
  tCanvas.height = h;
  try {
    const ctx = tCanvas.getContext('2d');
    if (!ctx) throw new Error('Không thể tạo ảnh thu nhỏ');
    ctx.drawImage(sourceCanvas, 0, 0, w, h);
    return await canvasToBlob(tCanvas, 'image/jpeg', 0.78);
  } finally {
    releaseCanvas(tCanvas);
  }
}

export async function detectQuadFromBlob(blob: Blob, rotation: Rotation = 0): Promise<DetectionResult> {
  let baseCanvas: HTMLCanvasElement | null = null;
  let rotatedCanvas: HTMLCanvasElement | null = null;
  try {
    const decoded = await decodeImageToCanvas(blob, 320);
    baseCanvas = decoded.canvas;
    rotatedCanvas = rotateCanvas(baseCanvas, rotation);
    const ctx = rotatedCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { quad: DEFAULT_QUAD, confidence: 0 };

    const imgData = ctx.getImageData(0, 0, rotatedCanvas.width, rotatedCanvas.height);
    const buffer = imgData.data.buffer.slice(
      imgData.data.byteOffset,
      imgData.data.byteOffset + imgData.data.byteLength
    ) as ArrayBuffer;

    const id = nextReqId++;
    const res = await runWorkerTask(
      { id, type: 'detect', buffer, width: rotatedCanvas.width, height: rotatedCanvas.height },
      [buffer]
    );
    if (res.type === 'detect') {
      return { quad: res.quad, confidence: res.confidence };
    }
    return { quad: DEFAULT_QUAD, confidence: 0 };
  } catch {
    return { quad: DEFAULT_QUAD, confidence: 0 };
  } finally {
    if (rotatedCanvas && rotatedCanvas !== baseCanvas) releaseCanvas(rotatedCanvas);
    releaseCanvas(baseCanvas);
  }
}

let liveCanvas: HTMLCanvasElement | null = null;

/** Lightweight live video frame corner detection (runs synchronously on tiny 240px frame). */
export function detectQuadFromVideo(video: HTMLVideoElement): DetectionResult {
  if (!video.videoWidth || !video.videoHeight) {
    return { quad: DEFAULT_QUAD, confidence: 0 };
  }
  const maxDim = 220;
  const scale = maxDim / Math.max(video.videoWidth, video.videoHeight);
  const w = Math.max(32, Math.round(video.videoWidth * scale));
  const h = Math.max(32, Math.round(video.videoHeight * scale));

  if (!liveCanvas) liveCanvas = document.createElement('canvas');
  if (liveCanvas.width !== w || liveCanvas.height !== h) {
    liveCanvas.width = w;
    liveCanvas.height = h;
  }
  const ctx = liveCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { quad: DEFAULT_QUAD, confidence: 0 };
  ctx.drawImage(video, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  return detectDocumentQuadFromPixels(data.data, w, h);
}

export interface ProcessedPageOutput {
  processedBlob: Blob;
  thumbBlob: Blob;
  width: number;
  height: number;
}

export async function processPageBlob(
  originalBlob: Blob,
  quad: Quad,
  filter: FilterType,
  rotation: Rotation = 0,
  maxOutDim = 2000,
  adjustments?: PageAdjustments
): Promise<ProcessedPageOutput> {
  let baseCanvas: HTMLCanvasElement | null = null;
  let rotatedCanvas: HTMLCanvasElement | null = null;
  let outCanvas: HTMLCanvasElement | null = null;

  try {
    const decoded = await decodeImageToCanvas(originalBlob, 2200);
    baseCanvas = decoded.canvas;
    rotatedCanvas = rotateCanvas(baseCanvas, rotation);
    const srcW = rotatedCanvas.width;
    const srcH = rotatedCanvas.height;

    const srcCtx = rotatedCanvas.getContext('2d', { willReadFrequently: true });
    if (!srcCtx) throw new Error('Không thể đọc dữ liệu ảnh nguồn');

    const quadPx: Quad = [
      { x: quad[0].x * srcW, y: quad[0].y * srcH },
      { x: quad[1].x * srcW, y: quad[1].y * srcH },
      { x: quad[2].x * srcW, y: quad[2].y * srcH },
      { x: quad[3].x * srcW, y: quad[3].y * srcH },
    ];
    const { width: outW, height: outH } = estimateOutputDimensions(quadPx, maxOutDim);

    const imgData = srcCtx.getImageData(0, 0, srcW, srcH);
    const srcBuffer = imgData.data.buffer.slice(
      imgData.data.byteOffset,
      imgData.data.byteOffset + imgData.data.byteLength
    ) as ArrayBuffer;

    const id = nextReqId++;
    const res = await runWorkerTask(
      {
        id,
        type: 'warpAndFilter',
        buffer: srcBuffer,
        srcW,
        srcH,
        quad,
        outW,
        outH,
        filter,
        adjustments,
      },
      [srcBuffer]
    );

    if (res.type !== 'image') {
      throw new Error('Không nhận được ảnh đã xử lý');
    }

    outCanvas = document.createElement('canvas');
    outCanvas.width = res.width;
    outCanvas.height = res.height;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) throw new Error('Không thể tạo canvas đầu ra');

    const outPixels = new Uint8ClampedArray(res.buffer);
    const outImageData = new ImageData(outPixels, res.width, res.height);
    outCtx.putImageData(outImageData, 0, 0);

    const [processedBlob, thumbBlob] = await Promise.all([
      canvasToBlob(outCanvas, 'image/jpeg', 0.89),
      createThumbnailBlob(outCanvas, 420),
    ]);

    return {
      processedBlob,
      thumbBlob,
      width: res.width,
      height: res.height,
    };
  } finally {
    if (rotatedCanvas && rotatedCanvas !== baseCanvas) releaseCanvas(rotatedCanvas);
    releaseCanvas(baseCanvas);
    releaseCanvas(outCanvas);
  }
}

export async function applyFilterToCanvasBlob(
  blob: Blob,
  filter: FilterType,
  maxDim = 1800
): Promise<Blob> {
  if (filter === 'original') return blob;
  const { canvas, width, height } = await decodeImageToCanvas(blob, maxDim);
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return blob;
    const imgData = ctx.getImageData(0, 0, width, height);
    const buf = imgData.data.buffer.slice(
      imgData.data.byteOffset,
      imgData.data.byteOffset + imgData.data.byteLength
    ) as ArrayBuffer;
    const id = nextReqId++;
    const res = await runWorkerTask(
      { id, type: 'filterOnly', buffer: buf, width, height, filter },
      [buf]
    );
    if (res.type !== 'image') return blob;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(res.buffer), res.width, res.height), 0, 0);
    return await canvasToBlob(canvas, 'image/jpeg', 0.9);
  } finally {
    releaseCanvas(canvas);
  }
}

/**
 * Generates a realistic skewed Vietnamese sample document sitting on a dark desk
 * with a soft corner shadow, crisp text, table, red stamp, and blue signature note.
 * Useful for instant testing without needing physical paper or webcam.
 */
export async function createSampleDocumentBlob(): Promise<Blob> {
  const W = 1200;
  const H = 1600;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể tạo tài liệu mẫu');

  // Dark walnut-slate table background
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#1B2230');
  bgGrad.addColorStop(0.5, '#141923');
  bgGrad.addColorStop(1, '#0E121A');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle wood/desk grain lines
  ctx.strokeStyle = 'rgba(255,255,255,0.025)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 40; i++) {
    ctx.beginPath();
    ctx.moveTo(0, i * 42);
    ctx.bezierCurveTo(W * 0.3, i * 42 + 10, W * 0.7, i * 42 - 8, W, i * 42 + 4);
    ctx.stroke();
  }

  // Slight realistic perspective paper polygon via offscreen sheet + projective strips
  const paperW = 860;
  const paperH = 1216;
  const sheet = document.createElement('canvas');
  sheet.width = paperW;
  sheet.height = paperH;
  const p = sheet.getContext('2d')!;

  // Warm slightly-uneven paper background to showcase magic shadow removal
  const paperGrad = p.createLinearGradient(0, 0, paperW, paperH);
  paperGrad.addColorStop(0, '#F5F3EE');
  paperGrad.addColorStop(0.65, '#ECEAE3');
  paperGrad.addColorStop(1, '#CFCBC0');
  p.fillStyle = paperGrad;
  p.fillRect(0, 0, paperW, paperH);

  // Header
  p.fillStyle = '#1E293B';
  p.textAlign = 'center';
  p.font = '700 22px "Be Vietnam Pro", Arial, sans-serif';
  p.fillText('PHIẾU XÁC NHẬN TÀI LIỆU MẪU', paperW / 2, 108);
  p.font = '500 16px "Be Vietnam Pro", Arial, sans-serif';
  p.fillStyle = '#475569';
  p.fillText('Dữ liệu minh họa để kiểm thử bộ lọc & tự động bắt góc', paperW / 2, 140);

  p.strokeStyle = '#94A3B8';
  p.lineWidth = 2;
  p.beginPath();
  p.moveTo(76, 168);
  p.lineTo(paperW - 76, 168);
  p.stroke();

  // Body lines
  p.textAlign = 'left';
  p.fillStyle = '#0F172A';
  p.font = '600 19px "Be Vietnam Pro", Arial, sans-serif';
  p.fillText('Số hiệu: [MẪU] HS-2026/001', 76, 224);
  p.font = '400 18px "Be Vietnam Pro", Arial, sans-serif';
  p.fillText('Ngày lập: 30/12/2026', 76, 260);
  p.fillText('Người tạo: HanScanner (Tài liệu thử nghiệm offline)', 76, 294);
  p.fillText('Nội dung: Kiểm tra khả năng nắn phẳng phối cảnh 4 góc,', 76, 344);
  p.fillText('khử bóng đổ cục bộ và giữ sắc nét dấu tiếng Việt: ă â đ ê ô ơ ư', 76, 376);
  p.fillText('tiền tố dấu nặng/hỏi/ngã: ấ ệ ử ọ ữ ờ ể ặ.', 76, 408);

  // Sample table
  const tx = 76;
  const ty = 458;
  const tw = paperW - 152;
  const rowH = 58;
  const rows = [
    ['STT', 'Hạng mục kiểm thử', 'Trạng thái'],
    ['01', 'Tự động phát hiện 4 góc giấy', 'Sẵn sàng'],
    ['02', 'Nắn phẳng phối cảnh (Homography)', 'Sẵn sàng'],
    ['03', 'Bộ lọc khử bóng & Đen trắng sắc nét', 'Sẵn sàng'],
    ['04', 'Ký tên điện tử & xuất PDF chuẩn A4', 'Sẵn sàng'],
  ];

  rows.forEach((cols, rIdx) => {
    const ry = ty + rIdx * rowH;
    p.fillStyle = rIdx === 0 ? '#DBEAFE' : rIdx % 2 === 0 ? '#F8FAFC' : '#FFFFFF';
    p.fillRect(tx, ry, tw, rowH);
    p.strokeStyle = '#64748B';
    p.lineWidth = 1.5;
    p.strokeRect(tx, ry, tw, rowH);

    p.fillStyle = '#0F172A';
    p.font = rIdx === 0 ? '700 17px "Be Vietnam Pro", Arial, sans-serif' : '400 17px "Be Vietnam Pro", Arial, sans-serif';
    p.fillText(cols[0], tx + 18, ry + 36);
    p.fillText(cols[1], tx + 88, ry + 36);
    p.fillStyle = rIdx === 0 ? '#1E3A8A' : '#1D4ED8';
    p.fillText(cols[2], tx + tw - 120, ry + 36);
  });

  // Soft corner shadow across bottom-right
  const sh = p.createRadialGradient(paperW * 0.9, paperH * 0.85, 60, paperW * 0.9, paperH * 0.85, 520);
  sh.addColorStop(0, 'rgba(30, 41, 59, 0.34)');
  sh.addColorStop(0.55, 'rgba(30, 41, 59, 0.14)');
  sh.addColorStop(1, 'rgba(30, 41, 59, 0)');
  p.fillStyle = sh;
  p.fillRect(0, 0, paperW, paperH);

  // Red sample stamp
  p.save();
  p.translate(230, 960);
  p.rotate(-0.14);
  p.strokeStyle = 'rgba(205, 38, 38, 0.82)';
  p.lineWidth = 5;
  p.beginPath();
  p.arc(0, 0, 74, 0, Math.PI * 2);
  p.stroke();
  p.lineWidth = 2;
  p.beginPath();
  p.arc(0, 0, 62, 0, Math.PI * 2);
  p.stroke();
  p.fillStyle = 'rgba(205, 38, 38, 0.85)';
  p.textAlign = 'center';
  p.font = '700 18px "Be Vietnam Pro", Arial, sans-serif';
  p.fillText('BẢN MẪU', 0, -6);
  p.font = '600 14px "Be Vietnam Pro", Arial, sans-serif';
  p.fillText('HANSCANNER', 0, 18);
  p.restore();

  // Signature placeholder box
  p.fillStyle = '#0F172A';
  p.textAlign = 'center';
  p.font = '700 18px "Be Vietnam Pro", Arial, sans-serif';
  p.fillText('NGƯỜI XÁC NHẬN', 610, 900);
  p.font = 'italic 400 15px "Be Vietnam Pro", Arial, sans-serif';
  p.fillStyle = '#475569';
  p.fillText('(Dùng nút "Ký & Vẽ" để dán chữ ký vào đây)', 610, 928);

  // Sample handwritten blue note
  p.strokeStyle = '#1D4ED8';
  p.lineWidth = 3.5;
  p.lineCap = 'round';
  p.beginPath();
  p.moveTo(520, 1020);
  p.quadraticCurveTo(560, 975, 595, 1015);
  p.quadraticCurveTo(630, 1050, 680, 995);
  p.quadraticCurveTo(700, 980, 715, 1005);
  p.stroke();

  // Drop shadow behind tilted sheet
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-0.045);
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 22;
  ctx.fillStyle = '#ECEAE3';
  ctx.fillRect(-paperW / 2, -paperH / 2, paperW, paperH);
  ctx.shadowColor = 'transparent';
  ctx.drawImage(sheet, -paperW / 2, -paperH / 2);
  ctx.restore();

  releaseCanvas(sheet);
  try {
    return await canvasToBlob(canvas, 'image/jpeg', 0.92);
  } finally {
    releaseCanvas(canvas);
  }
}
