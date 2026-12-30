import { describe, expect, it } from 'vitest';
import { applyBrightnessContrast, applyFilterToPixels } from '../filters';

function createShadowedPage(w: number, h: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const off = (y * w + x) * 4;
      // Uneven illumination shadow from top-left (235) to bottom-right (135)
      const bg = Math.round(235 - ((x / w + y / h) / 2) * 100);
      // Dark text band in the middle
      const isText = y >= 45 && y <= 50 && x >= 25 && x <= 75;
      const val = isText ? Math.round(bg * 0.25) : bg;
      rgba[off] = val;
      rgba[off + 1] = val;
      rgba[off + 2] = val;
      rgba[off + 3] = 255;
    }
  }
  return rgba;
}

describe('filters', () => {
  const w = 100;
  const h = 100;

  it('returns an unchanged copy for original filter', () => {
    const src = createShadowedPage(w, h);
    const out = applyFilterToPixels(src, w, h, 'original');
    expect(out.length).toBe(src.length);
    expect(out).not.toBe(src);
    expect(Array.from(out.slice(0, 16))).toEqual(Array.from(src.slice(0, 16)));
  });

  it('brightens shadowed paper while keeping ink dark in magic mode', () => {
    const src = createShadowedPage(w, h);
    const out = applyFilterToPixels(src, w, h, 'magic');

    const shadowBgIdx = (88 * w + 88) * 4;
    const textIdx = (47 * w + 50) * 4;

    expect(out[shadowBgIdx]).toBeGreaterThan(src[shadowBgIdx] + 60);
    expect(out[textIdx]).toBeLessThan(120);
  });

  it('produces crisp monochrome values in bw mode', () => {
    const src = createShadowedPage(w, h);
    const out = applyFilterToPixels(src, w, h, 'bw');

    const bgIdx = (85 * w + 85) * 4;
    const textIdx = (47 * w + 50) * 4;

    expect(out[bgIdx]).toBe(255);
    expect(out[textIdx]).toBeLessThan(40);
    expect(out[bgIdx]).toBe(out[bgIdx + 1]);
    expect(out[bgIdx + 1]).toBe(out[bgIdx + 2]);
  });

  it('outputs normalized grayscale values in gray mode', () => {
    const src = createShadowedPage(w, h);
    const out = applyFilterToPixels(src, w, h, 'gray');
    const bgIdx = (85 * w + 85) * 4;
    const textIdx = (47 * w + 50) * 4;

    expect(out[bgIdx]).toBe(out[bgIdx + 1]);
    expect(out[bgIdx + 1]).toBe(out[bgIdx + 2]);
    expect(out[bgIdx]).toBeGreaterThan(out[textIdx] + 100);
  });

  it('adjusts brightness and contrast accurately', () => {
    const src = new Uint8ClampedArray([100, 100, 100, 255, 200, 200, 200, 255]);
    const unchanged = applyBrightnessContrast(src, 0, 0);
    expect(Array.from(unchanged)).toEqual(Array.from(src));

    const brighter = applyBrightnessContrast(src, 20, 0);
    expect(brighter[0]).toBeGreaterThan(src[0] + 25);
    expect(brighter[3]).toBe(255);

    const higherContrast = applyBrightnessContrast(src, 0, 25);
    expect(higherContrast[0]).toBeLessThan(src[0]); // below midpoint gets darker
    expect(higherContrast[4]).toBeGreaterThan(src[4]); // above midpoint gets brighter
  });

  it('applies adjustments chained after document filter', () => {
    const src = createShadowedPage(w, h);
    const base = applyFilterToPixels(src, w, h, 'original', { brightness: 0, contrast: 0 });
    const darker = applyFilterToPixels(src, w, h, 'original', { brightness: -24, contrast: 0 });
    expect(darker[0]).toBeLessThan(base[0] - 25);
  });
});
