import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import type { DocumentRecord, PageRecord } from '../db/schema';
import { renderPageWithAnnotations } from '../engine/renderAnnotations';
import type { WatermarkConfig } from '../engine/types';
import { sanitizeFilename } from '../utils/format';

export type ExportQuality = 'low' | 'medium' | 'high';
export type PdfPageSize = 'a4' | 'auto';

export const QUALITY_PRESETS: Record<
  ExportQuality,
  { label: string; hint: string; maxDim: number; quality: number }
> = {
  low: { label: 'Nhỏ gọn', hint: 'Dễ gửi Zalo/Email', maxDim: 1200, quality: 0.56 },
  medium: { label: 'Tiêu chuẩn', hint: 'Cân bằng nét & nhẹ', maxDim: 1750, quality: 0.78 },
  high: { label: 'Sắc nét', hint: 'Phù hợp in ấn', maxDim: 2200, quality: 0.92 },
};

export interface PdfImageInput {
  bytes: Uint8Array;
  width: number;
  height: number;
}

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;

/**
 * Pure PDF assembly helper using pdf-lib.
 * Embeds JPEG page bytes into A4 (auto portrait/landscape) or auto aspect-matched pages.
 */
export async function buildPdfFromImages(
  images: PdfImageInput[],
  options: { pageSize: PdfPageSize; title?: string }
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  if (options.title) {
    pdf.setTitle(options.title);
  }
  pdf.setCreator('HanScanner PWA');
  pdf.setProducer('HanScanner (Client-side)');
  pdf.setCreationDate(new Date());

  for (const item of images) {
    const embedded = await pdf.embedJpg(item.bytes);
    const imgW = Math.max(1, item.width || embedded.width);
    const imgH = Math.max(1, item.height || embedded.height);

    if (options.pageSize === 'auto') {
      const pageW = A4_WIDTH_PT;
      const pageH = (imgH / imgW) * A4_WIDTH_PT;
      const page = pdf.addPage([pageW, pageH]);
      page.drawImage(embedded, { x: 0, y: 0, width: pageW, height: pageH });
    } else {
      const isLandscape = imgW > imgH;
      const pageW = isLandscape ? A4_HEIGHT_PT : A4_WIDTH_PT;
      const pageH = isLandscape ? A4_WIDTH_PT : A4_HEIGHT_PT;
      const pageAspect = pageW / pageH;
      const imgAspect = imgW / imgH;

      // Full-bleed when image already matches A4 ratio closely (e.g., composed CCCD A4)
      const margin = Math.abs(pageAspect - imgAspect) < 0.03 ? 0 : 16;
      const availW = pageW - margin * 2;
      const availH = pageH - margin * 2;
      const scale = Math.min(availW / imgW, availH / imgH);
      const drawW = imgW * scale;
      const drawH = imgH * scale;
      const x = (pageW - drawW) / 2;
      const y = (pageH - drawH) / 2;

      const page = pdf.addPage([pageW, pageH]);
      page.drawImage(embedded, { x, y, width: drawW, height: drawH });
    }
  }

  return pdf.save();
}

export async function exportDocumentPdf(
  doc: DocumentRecord,
  pages: PageRecord[],
  options: {
    pageSize: PdfPageSize;
    quality: ExportQuality;
    customName?: string;
    watermark?: WatermarkConfig;
    selectedIndices?: number[];
  }
): Promise<{ blob: Blob; filename: string; sizeBytes: number }> {
  if (pages.length === 0) {
    throw new Error('Tài liệu chưa có trang nào để xuất');
  }
  const targetPages =
    options.selectedIndices && options.selectedIndices.length > 0
      ? options.selectedIndices
          .filter((i) => i >= 0 && i < pages.length)
          .map((i) => pages[i])
      : pages;

  if (targetPages.length === 0) {
    throw new Error('Chưa chọn trang nào hợp lệ để xuất');
  }

  const preset = QUALITY_PRESETS[options.quality];
  const inputs: PdfImageInput[] = [];

  for (const page of targetPages) {
    const rendered = await renderPageWithAnnotations(page.processedBlob, page.annotations, {
      maxDim: preset.maxDim,
      quality: preset.quality,
      watermark: options.watermark,
    });
    const bytes = new Uint8Array(await rendered.blob.arrayBuffer());
    inputs.push({ bytes, width: rendered.width, height: rendered.height });
  }

  const pdfBytes = await buildPdfFromImages(inputs, {
    pageSize: options.pageSize,
    title: options.customName?.trim() || doc.title,
  });

  const safeBytes = new Uint8Array(pdfBytes);
  const blob = new Blob([safeBytes], { type: 'application/pdf' });
  const filename = `${sanitizeFilename(options.customName || doc.title)}.pdf`;
  return { blob, filename, sizeBytes: blob.size };
}

export async function exportPagesJpg(
  doc: DocumentRecord,
  pages: PageRecord[],
  options: {
    scope: 'current' | 'all';
    currentIndex: number;
    quality: ExportQuality;
    customName?: string;
    watermark?: WatermarkConfig;
    selectedIndices?: number[];
  }
): Promise<{ blob: Blob; filename: string; mimeType: string; sizeBytes: number }> {
  if (pages.length === 0) {
    throw new Error('Tài liệu chưa có trang nào để xuất');
  }
  const preset = QUALITY_PRESETS[options.quality];
  const baseName = sanitizeFilename(options.customName || doc.title);

  if (options.scope === 'current' || pages.length === 1) {
    const targetIdx = Math.min(Math.max(0, options.currentIndex), pages.length - 1);
    const target = pages[targetIdx];
    const rendered = await renderPageWithAnnotations(target.processedBlob, target.annotations, {
      maxDim: preset.maxDim,
      quality: preset.quality,
      watermark: options.watermark,
    });
    const suffix = pages.length > 1 ? `-trang-${targetIdx + 1}` : '';
    const filename = `${baseName}${suffix}.jpg`;
    return {
      blob: rendered.blob,
      filename,
      mimeType: 'image/jpeg',
      sizeBytes: rendered.blob.size,
    };
  }

  const indices =
    options.selectedIndices && options.selectedIndices.length > 0
      ? options.selectedIndices.filter((i) => i >= 0 && i < pages.length)
      : pages.map((_, i) => i);

  if (indices.length === 1) {
    const target = pages[indices[0]];
    const rendered = await renderPageWithAnnotations(target.processedBlob, target.annotations, {
      maxDim: preset.maxDim,
      quality: preset.quality,
      watermark: options.watermark,
    });
    const filename = `${baseName}-trang-${indices[0] + 1}.jpg`;
    return {
      blob: rendered.blob,
      filename,
      mimeType: 'image/jpeg',
      sizeBytes: rendered.blob.size,
    };
  }

  const zip = new JSZip();
  for (let i = 0; i < indices.length; i++) {
    const pIdx = indices[i];
    const rendered = await renderPageWithAnnotations(pages[pIdx].processedBlob, pages[pIdx].annotations, {
      maxDim: preset.maxDim,
      quality: preset.quality,
      watermark: options.watermark,
    });
    const num = String(pIdx + 1).padStart(2, '0');
    zip.file(`${baseName}-${num}.jpg`, rendered.blob);
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  const filename = `${baseName}-anh.zip`;
  return { blob, filename, mimeType: 'application/zip', sizeBytes: blob.size };
}

export function canShareFiles(filename: string, mimeType: string): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare !== 'function') return false;
  try {
    const probe = new File([new Uint8Array([0])], filename, { type: mimeType });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Uses native Web Share sheet on mobile when supported; otherwise downloads directly.
 * Returns 'shared' | 'downloaded' | 'cancelled'.
 */
export async function shareOrDownload(
  blob: Blob,
  filename: string,
  mimeType: string,
  preferShare = true
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (preferShare && canShareFiles(filename, mimeType)) {
    try {
      const file = new File([blob], filename, { type: mimeType });
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to direct download on unsupported share errors
    }
  }
  triggerDownload(blob, filename);
  return 'downloaded';
}
