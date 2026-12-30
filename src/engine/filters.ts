import type { FilterType, PageAdjustments } from './types';

function clampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

/**
 * Computes summed-area table (integral image) of size (w+1) x (h+1) for O(1) local box means.
 */
export function computeIntegralImage(
  gray: Uint8Array,
  width: number,
  height: number
): Float64Array {
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));

  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    const srcRow = (y - 1) * width;
    const dstRow = y * stride;
    const prevRow = (y - 1) * stride;
    for (let x = 1; x <= width; x++) {
      rowSum += gray[srcRow + x - 1];
      integral[dstRow + x] = integral[prevRow + x] + rowSum;
    }
  }
  return integral;
}

export function boxMeanFromIntegral(
  integral: Float64Array,
  width: number,
  height: number,
  x: number,
  y: number,
  radius: number
): number {
  const stride = width + 1;
  const x0 = x - radius > 0 ? x - radius : 0;
  const y0 = y - radius > 0 ? y - radius : 0;
  const x1 = x + radius < width - 1 ? x + radius : width - 1;
  const y1 = y + radius < height - 1 ? y + radius : height - 1;

  const count = (x1 - x0 + 1) * (y1 - y0 + 1);
  const sum =
    integral[(y1 + 1) * stride + (x1 + 1)] -
    integral[y0 * stride + (x1 + 1)] -
    integral[(y1 + 1) * stride + x0] +
    integral[y0 * stride + x0];

  return sum / count;
}

/**
 * Applies brightness (-50..+50) and contrast (-50..+50) adjustment to an RGBA buffer.
 */
export function applyBrightnessContrast(
  rgba: Uint8ClampedArray,
  brightness: number,
  contrast: number
): Uint8ClampedArray {
  const b = Math.max(-50, Math.min(50, brightness || 0));
  const c = Math.max(-50, Math.min(50, contrast || 0));
  if (b === 0 && c === 0) {
    return new Uint8ClampedArray(rgba);
  }

  const out = new Uint8ClampedArray(rgba.length);
  const bOffset = b * 1.9; // max +/-95 levels
  const cFactor = c >= 0 ? 1 + c / 42 : 1 + c / 75;

  // Build 256-entry LUT for ultra-fast pixel transform
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    const val = (i + bOffset - 128) * cFactor + 128;
    lut[i] = clampByte(val);
  }

  for (let i = 0; i < rgba.length; i += 4) {
    out[i] = lut[rgba[i]];
    out[i + 1] = lut[rgba[i + 1]];
    out[i + 2] = lut[rgba[i + 2]];
    out[i + 3] = rgba[i + 3];
  }
  return out;
}

/**
 * Computes local illumination white-point approximation using an integral image
 * built from a lightened/max-pooled luminance guide so dark text doesn't drag background down.
 */
function buildIlluminationChannels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): { lumInt: Float64Array; radius: number } {
  const n = width * height;
  const lum = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const off = i * 4;
    const avg = (rgba[off] * 77 + rgba[off + 1] * 150 + rgba[off + 2] * 29) >> 8;
    const mx = Math.max(rgba[off], rgba[off + 1], rgba[off + 2]);
    lum[i] = Math.round(avg * 0.45 + mx * 0.55);
  }
  const radius = Math.max(16, Math.round(Math.min(width, height) / 14));
  return { lumInt: computeIntegralImage(lum, width, height), radius };
}

/**
 * Applies a document enhancement filter and optional brightness/contrast adjustments to an RGBA buffer.
 * Pure function suitable for Web Workers and Node unit tests.
 */
export function applyFilterToPixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  filter: FilterType,
  adjustments?: PageAdjustments
): Uint8ClampedArray {
  let result: Uint8ClampedArray;

  if (filter === 'original') {
    result = new Uint8ClampedArray(rgba);
  } else {
    const out = new Uint8ClampedArray(rgba.length);
    const n = width * height;

    if (filter === 'gray') {
      const { lumInt, radius } = buildIlluminationChannels(rgba, width, height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = y * width + x;
          const off = i * 4;
          const g = (rgba[off] * 77 + rgba[off + 1] * 150 + rgba[off + 2] * 29) >> 8;
          const localBg = Math.max(48, boxMeanFromIntegral(lumInt, width, height, x, y, radius));
          const norm = (g / localBg) * 242;
          const t = Math.min(1, Math.max(0, norm / 255));
          const stretched = t > 0.86 ? 255 : clampByte(Math.pow(t / 0.86, 1.32) * 255);
          out[off] = stretched;
          out[off + 1] = stretched;
          out[off + 2] = stretched;
          out[off + 3] = 255;
        }
      }
      result = out;
    } else if (filter === 'bw') {
      const gray = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        const off = i * 4;
        gray[i] = (rgba[off] * 77 + rgba[off + 1] * 150 + rgba[off + 2] * 29) >> 8;
      }
      const radius = Math.max(12, Math.round(Math.min(width, height) / 22));
      const integral = computeIntegralImage(gray, width, height);

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = y * width + x;
          const off = i * 4;
          const localMean = Math.max(32, boxMeanFromIntegral(integral, width, height, x, y, radius));
          const ratio = gray[i] / localMean;
          let v: number;
          if (ratio <= 0.78) {
            v = 12;
          } else if (ratio >= 0.90) {
            v = 255;
          } else {
            const u = (ratio - 0.78) / 0.12;
            v = Math.round(12 + u * u * (3 - 2 * u) * 243);
          }
          out[off] = v;
          out[off + 1] = v;
          out[off + 2] = v;
          out[off + 3] = 255;
        }
      }
      result = out;
    } else {
      // 'magic' — Tài liệu màu (khử bóng, nền trắng sáng, giữ rõ mực xanh & dấu đỏ)
      const { lumInt, radius } = buildIlluminationChannels(rgba, width, height);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = y * width + x;
          const off = i * 4;
          const localBg = Math.max(52, boxMeanFromIntegral(lumInt, width, height, x, y, radius));
          const gain = Math.min(2.6, 248 / localBg);

          let r = rgba[off] * gain;
          let g = rgba[off + 1] * gain;
          let b = rgba[off + 2] * gain;

          const lum = r * 0.299 + g * 0.587 + b * 0.114;
          const chroma = Math.max(r, g, b) - Math.min(r, g, b);

          if (lum > 218 && chroma < 30) {
            const blend = Math.min(1, (lum - 218) / 26);
            r = r + (255 - r) * blend;
            g = g + (255 - g) * blend;
            b = b + (255 - b) * blend;
          } else {
            const contrast = 1.14;
            r = (r - 128) * contrast + 128;
            g = (g - 128) * contrast + 128;
            b = (b - 128) * contrast + 128;

            if (chroma > 18) {
              const sat = 1.24;
              const m = (r + g + b) / 3;
              r = m + (r - m) * sat;
              g = m + (g - m) * sat;
              b = m + (b - m) * sat;
            }
          }

          out[off] = clampByte(r);
          out[off + 1] = clampByte(g);
          out[off + 2] = clampByte(b);
          out[off + 3] = 255;
        }
      }
      result = out;
    }
  }

  if (adjustments && (adjustments.brightness !== 0 || adjustments.contrast !== 0)) {
    return applyBrightnessContrast(result, adjustments.brightness, adjustments.contrast);
  }
  return result;
}
