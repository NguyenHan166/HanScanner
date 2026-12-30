import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildPdfFromImages } from '../exporter';

// Minimal valid 1x1 white JPEG binary (base64)
const TINY_JPEG_B64 =
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

function tinyJpegBytes(): Uint8Array {
  const bin = atob(TINY_JPEG_B64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

describe('PDF exporter', () => {
  it('builds a valid multi-page A4 PDF with exact page count', async () => {
    const jpg = tinyJpegBytes();
    const pdfBytes = await buildPdfFromImages(
      [
        { bytes: jpg, width: 1200, height: 1600 },
        { bytes: jpg, width: 1600, height: 1200 },
      ],
      { pageSize: 'a4', title: 'Kiểm thử PDF' }
    );

    const header = String.fromCharCode(...pdfBytes.slice(0, 5));
    expect(header).toBe('%PDF-');

    const parsed = await PDFDocument.load(pdfBytes);
    expect(parsed.getPageCount()).toBe(2);

    const p1 = parsed.getPage(0).getSize();
    const p2 = parsed.getPage(1).getSize();
    expect(p1.height).toBeGreaterThan(p1.width); // portrait A4
    expect(p2.width).toBeGreaterThan(p2.height); // landscape A4
  });

  it('matches image aspect ratio when pageSize is auto', async () => {
    const jpg = tinyJpegBytes();
    const pdfBytes = await buildPdfFromImages(
      [{ bytes: jpg, width: 1000, height: 500 }],
      { pageSize: 'auto' }
    );

    const parsed = await PDFDocument.load(pdfBytes);
    expect(parsed.getPageCount()).toBe(1);
    const sz = parsed.getPage(0).getSize();
    expect(Math.abs(sz.width / sz.height - 2)).toBeLessThan(0.02);
  });
});
