import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { mergePdfBytes, parsePageRange, splitPdfBytes } from '../pdfTools';

async function makeDummyPdf(pageCount: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    doc.addPage([300 + i * 50, 400]);
  }
  return doc.save();
}

describe('pdfTools', () => {
  it('parses human page ranges into sorted unique 0-based indices', () => {
    expect(parsePageRange('1, 3-5, 2, 4, 99', 6)).toEqual([0, 1, 2, 3, 4]);
    expect(parsePageRange('5-3', 6)).toEqual([2, 3, 4]);
    expect(parsePageRange('abc, 0', 4)).toEqual([]);
    expect(parsePageRange('', 4)).toEqual([]);
  });

  it('merges multiple PDFs losslessly preserving total page count', async () => {
    const pdfA = await makeDummyPdf(2);
    const pdfB = await makeDummyPdf(3);
    const merged = await mergePdfBytes([pdfA, pdfB], 'Tệp gộp thử');

    const header = String.fromCharCode(...merged.slice(0, 5));
    expect(header).toBe('%PDF-');

    const parsed = await PDFDocument.load(merged);
    expect(parsed.getPageCount()).toBe(5);
  });

  it('splits selected pages from a PDF preserving exact dimensions', async () => {
    const pdf = await makeDummyPdf(4);
    const split = await splitPdfBytes(pdf, [0, 2]);

    const parsed = await PDFDocument.load(split);
    expect(parsed.getPageCount()).toBe(2);
    expect(Math.round(parsed.getPage(0).getSize().width)).toBe(300);
    expect(Math.round(parsed.getPage(1).getSize().width)).toBe(400);
  });
});
