import { computeHomography } from './geometry';
import type { Quad } from './types';

/**
 * Perspective-warps a region defined by normalized quad `quadNorm` ([TL, TR, BR, BL])
 * into an RGBA output buffer of size `outW x outH` using inverse homography & bilinear sampling.
 */
export function warpPerspectivePixels(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  quadNorm: Quad,
  outW: number,
  outH: number
): Uint8ClampedArray {
  const dstQuad: Quad = [
    { x: 0, y: 0 },
    { x: outW - 1, y: 0 },
    { x: outW - 1, y: outH - 1 },
    { x: 0, y: outH - 1 },
  ];

  const srcQuadPx: Quad = [
    { x: quadNorm[0].x * (srcW - 1), y: quadNorm[0].y * (srcH - 1) },
    { x: quadNorm[1].x * (srcW - 1), y: quadNorm[1].y * (srcH - 1) },
    { x: quadNorm[2].x * (srcW - 1), y: quadNorm[2].y * (srcH - 1) },
    { x: quadNorm[3].x * (srcW - 1), y: quadNorm[3].y * (srcH - 1) },
  ];

  const Hinv = computeHomography(dstQuad, srcQuadPx);
  const h0 = Hinv[0];
  const h1 = Hinv[1];
  const h2 = Hinv[2];
  const h3 = Hinv[3];
  const h4 = Hinv[4];
  const h5 = Hinv[5];
  const h6 = Hinv[6];
  const h7 = Hinv[7];
  const h8 = Hinv[8];

  const out = new Uint8ClampedArray(outW * outH * 4);
  const maxX = srcW - 1;
  const maxY = srcH - 1;

  for (let y = 0; y < outH; y++) {
    const rowNumX = h1 * y + h2;
    const rowNumY = h4 * y + h5;
    const rowDen = h7 * y + h8;
    let outIdx = y * outW * 4;

    for (let x = 0; x < outW; x++) {
      const denom = h6 * x + rowDen;
      const invD = Math.abs(denom) < 1e-12 ? 1e-12 : 1 / denom;
      let sx = (h0 * x + rowNumX) * invD;
      let sy = (h3 * x + rowNumY) * invD;

      if (sx < 0) sx = 0;
      else if (sx > maxX) sx = maxX;
      if (sy < 0) sy = 0;
      else if (sy > maxY) sy = maxY;

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = x0 < maxX ? x0 + 1 : maxX;
      const y1 = y0 < maxY ? y0 + 1 : maxY;
      const fx = sx - x0;
      const fy = sy - y0;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      const i00 = (y0 * srcW + x0) * 4;
      const i10 = (y0 * srcW + x1) * 4;
      const i01 = (y1 * srcW + x0) * 4;
      const i11 = (y1 * srcW + x1) * 4;

      out[outIdx] = Math.round(
        src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11
      );
      out[outIdx + 1] = Math.round(
        src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11
      );
      out[outIdx + 2] = Math.round(
        src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11
      );
      out[outIdx + 3] = 255;
      outIdx += 4;
    }
  }

  return out;
}
