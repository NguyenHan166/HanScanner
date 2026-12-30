import {
  applyFilterToCanvasBlob,
  canvasToBlob,
  createThumbnailBlob,
  decodeImageToCanvas,
  releaseCanvas,
} from './processor';
import { drawWatermarkOnContext } from './renderAnnotations';
import type { FilterType, WatermarkConfig } from './types';

export interface IdCardComposeOptions {
  showBorder: boolean;
  filter: FilterType;
  watermark?: WatermarkConfig;
}

export interface IdCardComposeResult {
  blob: Blob;
  thumbBlob: Blob;
  width: number;
  height: number;
}

/**
 * Composes front and back ID card (CCCD / ISO ID-1 ratio 85.6 × 53.98 mm) images
 * balanced vertically onto a crisp portrait A4 canvas (1654 × 2339 px ~ 200 DPI).
 */
export async function composeIdCardA4(
  frontBlob: Blob,
  backBlob: Blob,
  options: IdCardComposeOptions
): Promise<IdCardComposeResult> {
  const A4_W = 1654;
  const A4_H = 2339;
  // Scaled ID-1 card dimensions (~1.35x physical for sharp mobile/print readability, centered cleanly)
  const targetCardW = 1040;
  const targetCardH = Math.round(targetCardW * (53.98 / 85.6)); // ~656px
  const gap = 170;
  const totalBlockH = targetCardH * 2 + gap;
  const startY = Math.round((A4_H - totalBlockH) / 2);
  const startX = Math.round((A4_W - targetCardW) / 2);

  const [filteredFront, filteredBack] = await Promise.all([
    applyFilterToCanvasBlob(frontBlob, options.filter, 1400),
    applyFilterToCanvasBlob(backBlob, options.filter, 1400),
  ]);

  let frontCanvas: HTMLCanvasElement | null = null;
  let backCanvas: HTMLCanvasElement | null = null;
  const out = document.createElement('canvas');
  out.width = A4_W;
  out.height = A4_H;

  try {
    const ctx = out.getContext('2d');
    if (!ctx) throw new Error('Không thể khởi tạo trang A4');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, A4_W, A4_H);

    const [fDec, bDec] = await Promise.all([
      decodeImageToCanvas(filteredFront, 1400),
      decodeImageToCanvas(filteredBack, 1400),
    ]);
    frontCanvas = fDec.canvas;
    backCanvas = bDec.canvas;

    const drawFittedCard = (src: HTMLCanvasElement, boxX: number, boxY: number) => {
      // Fit card cleanly inside box maintaining source aspect ratio
      const scale = Math.min(targetCardW / src.width, targetCardH / src.height);
      const dw = src.width * scale;
      const dh = src.height * scale;
      const dx = boxX + (targetCardW - dw) / 2;
      const dy = boxY + (targetCardH - dh) / 2;

      ctx.save();
      const radius = 22;
      ctx.beginPath();
      ctx.roundRect(dx, dy, dw, dh, radius);
      ctx.clip();
      ctx.drawImage(src, dx, dy, dw, dh);
      ctx.restore();

      if (options.showBorder) {
        ctx.save();
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.roundRect(dx - 8, dy - 8, dw + 16, dh + 16, radius + 6);
        ctx.stroke();
        ctx.restore();
      }
    };

    // Subtle labels outside card border
    ctx.fillStyle = '#64748B';
    ctx.font = '600 28px "Be Vietnam Pro", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MẶT TRƯỚC', A4_W / 2, startY - 34);
    drawFittedCard(frontCanvas, startX, startY);

    const backY = startY + targetCardH + gap;
    ctx.fillText('MẶT SAU', A4_W / 2, backY - 34);
    drawFittedCard(backCanvas, startX, backY);

    if (options.watermark?.enabled && options.watermark.text.trim()) {
      drawWatermarkOnContext(ctx, A4_W, A4_H, options.watermark);
    }

    const [blob, thumbBlob] = await Promise.all([
      canvasToBlob(out, 'image/jpeg', 0.91),
      createThumbnailBlob(out, 420),
    ]);

    return { blob, thumbBlob, width: A4_W, height: A4_H };
  } finally {
    releaseCanvas(frontCanvas);
    releaseCanvas(backCanvas);
    releaseCanvas(out);
  }
}
