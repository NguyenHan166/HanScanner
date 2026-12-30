import { canvasToBlob, decodeImageToCanvas, releaseCanvas } from './processor';
import type { AnnotationItem, WatermarkConfig } from './types';

function formatTodayVi(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export const DEFAULT_WATERMARK: WatermarkConfig = {
  enabled: false,
  text: 'CHỈ DÙNG ĐỂ ĐỐI CHIẾU',
  opacity: 0.22,
  fontSize: 'md',
  color: '#64748B',
  layout: 'tiled',
};

export function getWatermarkPresets(): string[] {
  const today = formatTodayVi();
  return [
    'CHỈ DÙNG ĐỂ ĐỐI CHIẾU',
    `MỞ TÀI KHOẢN • ${today}`,
    'BẢN SAO — KHÔNG CHUYỂN NHƯỢNG',
    `LƯU NỘI BỘ • ${today}`,
  ];
}

export function drawWatermarkOnContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  watermark: WatermarkConfig
): void {
  const text = watermark.text.trim();
  if (!watermark.enabled || !text) return;

  const scaleFactor =
    watermark.fontSize === 'sm' ? 0.026 : watermark.fontSize === 'lg' ? 0.052 : 0.036;
  const fontPx = Math.max(14, Math.round(width * scaleFactor));

  ctx.save();
  ctx.fillStyle = watermark.color;
  ctx.globalAlpha = Math.max(0.06, Math.min(0.6, watermark.opacity));
  ctx.font = `700 ${fontPx}px "Be Vietnam Pro", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (watermark.layout === 'diagonal') {
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-0.56);
    const bigFont = Math.round(fontPx * 1.35);
    ctx.font = `700 ${bigFont}px "Be Vietnam Pro", Arial, sans-serif`;
    ctx.fillText(text, 0, 0, width * 1.15);
    ctx.restore();
    return;
  }

  // Tiled diagonal watermark grid across full page
  const metrics = ctx.measureText(text);
  const stepX = Math.max(metrics.width + fontPx * 2.4, width * 0.48);
  const stepY = Math.max(fontPx * 4.2, height * 0.17);
  const diag = Math.hypot(width, height);

  ctx.translate(width / 2, height / 2);
  ctx.rotate(-0.52);

  let rowIdx = 0;
  for (let y = -diag * 0.65; y <= diag * 0.65; y += stepY) {
    const offsetX = rowIdx % 2 === 0 ? 0 : stepX / 2;
    for (let x = -diag * 0.65; x <= diag * 0.65; x += stepX) {
      ctx.fillText(text, x + offsetX, y);
    }
    rowIdx++;
  }
  ctx.restore();
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không thể tải chữ ký'));
    img.src = dataUrl;
  });
}

/**
 * Renders a page image together with all normalized annotations (redactions, strokes, text/ticks, signatures)
 * and optional watermark into a flattened JPEG Blob suitable for thumbnails or PDF/JPG export.
 */
export async function renderPageWithAnnotations(
  pageBlob: Blob,
  annotations: AnnotationItem[],
  options?: { maxDim?: number; quality?: number; watermark?: WatermarkConfig }
): Promise<{ blob: Blob; width: number; height: number }> {
  const maxDim = options?.maxDim ?? 2000;
  const quality = options?.quality ?? 0.88;
  const watermark = options?.watermark;
  const hasWatermark = Boolean(watermark?.enabled && watermark.text.trim());

  const { canvas, width, height } = await decodeImageToCanvas(pageBlob, maxDim);
  try {
    if (annotations.length === 0 && !hasWatermark) {
      const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
      return { blob, width, height };
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
      return { blob, width, height };
    }

    // 1. Redaction boxes first
    for (const ann of annotations) {
      if (ann.type !== 'redact') continue;
      ctx.fillStyle = ann.color;
      ctx.fillRect(
        ann.x * width,
        ann.y * height,
        ann.width * width,
        ann.height * height
      );
    }

    // 2. Freehand strokes
    for (const ann of annotations) {
      if (ann.type !== 'stroke' || ann.points.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = ann.color;
      ctx.globalAlpha = ann.opacity ?? 1;
      ctx.lineWidth = Math.max(1.5, ann.width * width);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(ann.points[0].x * width, ann.points[0].y * height);
      for (let i = 1; i < ann.points.length - 1; i++) {
        const xc = ((ann.points[i].x + ann.points[i + 1].x) / 2) * width;
        const yc = ((ann.points[i].y + ann.points[i + 1].y) / 2) * height;
        ctx.quadraticCurveTo(ann.points[i].x * width, ann.points[i].y * height, xc, yc);
      }
      const last = ann.points[ann.points.length - 1];
      ctx.lineTo(last.x * width, last.y * height);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Text & checkmark annotations
    for (const ann of annotations) {
      if (ann.type !== 'text' || !ann.text) continue;
      const fontPx = Math.max(12, Math.round(ann.fontSize * width));
      const lines = ann.text.split('\n');
      const lineHeight = fontPx * 1.25;
      const startY = ann.y * height - ((lines.length - 1) * lineHeight) / 2;

      ctx.save();
      ctx.fillStyle = ann.color;
      ctx.font = `${ann.bold ? '700' : '500'} ${fontPx}px "Be Vietnam Pro", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      lines.forEach((line, idx) => {
        ctx.fillText(line, ann.x * width, startY + idx * lineHeight);
      });
      ctx.restore();
    }

    // 4. Signatures
    for (const ann of annotations) {
      if (ann.type !== 'signature') continue;
      try {
        const img = await loadImage(ann.dataUrl);
        const w = ann.width * width;
        const h = w * (ann.aspectRatio || img.naturalHeight / Math.max(img.naturalWidth, 1));
        const dx = ann.x * width - w / 2;
        const dy = ann.y * height - h / 2;
        ctx.drawImage(img, dx, dy, w, h);
      } catch {
        // Skip broken signature asset gracefully
      }
    }

    // 5. Optional anti-misuse watermark on top
    if (watermark && hasWatermark) {
      drawWatermarkOnContext(ctx, width, height, watermark);
    }

    const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    return { blob, width, height };
  } finally {
    releaseCanvas(canvas);
  }
}
