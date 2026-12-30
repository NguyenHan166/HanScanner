import { describe, expect, it } from 'vitest';
import { detectDocumentQuadFromPixels } from '../edgeDetect';
import { warpPerspectivePixels } from '../warp';

function createSyntheticDocImage(w: number, h: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4);
  // Dark table background
  for (let i = 0; i < w * h; i++) {
    const off = i * 4;
    rgba[off] = 26;
    rgba[off + 1] = 32;
    rgba[off + 2] = 44;
    rgba[off + 3] = 255;
  }

  // Tilted white document inside
  const tl = { x: w * 0.16, y: h * 0.14 };
  const tr = { x: w * 0.84, y: h * 0.19 };
  const br = { x: w * 0.8, y: h * 0.88 };
  const bl = { x: w * 0.12, y: h * 0.82 };

  const side = (px: number, py: number, a: { x: number; y: number }, b: { x: number; y: number }) =>
    (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const inside =
        side(x, y, tl, tr) >= 0 &&
        side(x, y, tr, br) >= 0 &&
        side(x, y, br, bl) >= 0 &&
        side(x, y, bl, tl) >= 0;
      if (inside) {
        const off = (y * w + x) * 4;
        rgba[off] = 238;
        rgba[off + 1] = 236;
        rgba[off + 2] = 230;
        rgba[off + 3] = 255;
      }
    }
  }
  return rgba;
}

describe('edgeDetect & warp', () => {
  it('detects tilted bright document corners on a dark surface', () => {
    const w = 240;
    const h = 300;
    const rgba = createSyntheticDocImage(w, h);
    const result = detectDocumentQuadFromPixels(rgba, w, h);

    expect(result.confidence).toBeGreaterThan(0.5);
    expect(Math.abs(result.quad[0].x - 0.16)).toBeLessThan(0.06);
    expect(Math.abs(result.quad[0].y - 0.14)).toBeLessThan(0.06);
    expect(Math.abs(result.quad[1].x - 0.84)).toBeLessThan(0.06);
    expect(Math.abs(result.quad[2].y - 0.88)).toBeLessThan(0.06);
  });

  it('gracefully falls back with confidence 0 on a blank uniform image', () => {
    const w = 120;
    const h = 120;
    const blank = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      blank[i * 4] = 120;
      blank[i * 4 + 1] = 120;
      blank[i * 4 + 2] = 120;
      blank[i * 4 + 3] = 255;
    }
    const result = detectDocumentQuadFromPixels(blank, w, h);
    expect(result.confidence).toBe(0);
  });

  it('warps detected document quad cleanly into rectified paper pixels', () => {
    const w = 200;
    const h = 250;
    const rgba = createSyntheticDocImage(w, h);
    const result = detectDocumentQuadFromPixels(rgba, w, h);
    const outW = 100;
    const outH = 140;
    const warped = warpPerspectivePixels(rgba, w, h, result.quad, outW, outH);

    expect(warped.length).toBe(outW * outH * 4);
    // Center pixel of rectified output should be bright paper
    const centerOff = (Math.floor(outH / 2) * outW + Math.floor(outW / 2)) * 4;
    expect(warped[centerOff]).toBeGreaterThan(200);
    expect(warped[centerOff + 3]).toBe(255);
  });
});
