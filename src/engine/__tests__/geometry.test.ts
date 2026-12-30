import { describe, expect, it } from 'vitest';
import {
  applyHomography,
  computeHomography,
  estimateOutputDimensions,
  isValidDocumentQuad,
  orderQuadPoints,
  quadArea,
} from '../geometry';
import type { Quad } from '../types';

describe('geometry', () => {
  it('orders scrambled corner points into [TL, TR, BR, BL]', () => {
    const ordered = orderQuadPoints([
      { x: 0.85, y: 0.9 }, // BR
      { x: 0.12, y: 0.88 }, // BL
      { x: 0.82, y: 0.14 }, // TR
      { x: 0.1, y: 0.1 }, // TL
    ]);

    expect(ordered[0]).toEqual({ x: 0.1, y: 0.1 });
    expect(ordered[1]).toEqual({ x: 0.82, y: 0.14 });
    expect(ordered[2]).toEqual({ x: 0.85, y: 0.9 });
    expect(ordered[3]).toEqual({ x: 0.12, y: 0.88 });
  });

  it('validates convex document quads and rejects concave or tiny quads', () => {
    const good: Quad = [
      { x: 0.1, y: 0.12 },
      { x: 0.88, y: 0.1 },
      { x: 0.92, y: 0.9 },
      { x: 0.08, y: 0.86 },
    ];
    expect(isValidDocumentQuad(good)).toBe(true);
    expect(quadArea(good)).toBeGreaterThan(0.5);

    const tiny: Quad = [
      { x: 0.4, y: 0.4 },
      { x: 0.45, y: 0.4 },
      { x: 0.45, y: 0.45 },
      { x: 0.4, y: 0.45 },
    ];
    expect(isValidDocumentQuad(tiny)).toBe(false);

    const concave: Quad = [
      { x: 0.1, y: 0.1 },
      { x: 0.5, y: 0.6 },
      { x: 0.9, y: 0.1 },
      { x: 0.5, y: 0.9 },
    ];
    expect(isValidDocumentQuad(concave)).toBe(false);
  });

  it('computes projective homography with sub-pixel accuracy', () => {
    const src: Quad = [
      { x: 120, y: 90 },
      { x: 780, y: 140 },
      { x: 840, y: 1090 },
      { x: 70, y: 1020 },
    ];
    const dst: Quad = [
      { x: 0, y: 0 },
      { x: 700, y: 0 },
      { x: 700, y: 1000 },
      { x: 0, y: 1000 },
    ];

    const H = computeHomography(src, dst);
    for (let i = 0; i < 4; i++) {
      const mapped = applyHomography(H, src[i]);
      expect(Math.abs(mapped.x - dst[i].x)).toBeLessThan(0.5);
      expect(Math.abs(mapped.y - dst[i].y)).toBeLessThan(0.5);
    }
  });

  it('clamps estimated output dimensions to maxDim while preserving aspect ratio', () => {
    const quadPx: Quad = [
      { x: 0, y: 0 },
      { x: 3000, y: 0 },
      { x: 3000, y: 4000 },
      { x: 0, y: 4000 },
    ];
    const dims = estimateOutputDimensions(quadPx, 2000);
    expect(dims.height).toBe(2000);
    expect(dims.width).toBe(1500);
  });
});
