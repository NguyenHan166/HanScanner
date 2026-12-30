import {
  DEFAULT_QUAD,
  isValidDocumentQuad,
  orderQuadPoints,
  quadArea,
} from './geometry';
import type { DetectionResult, Point, Quad } from './types';

function toGrayscale(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const n = width * height;
  const gray = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const off = i * 4;
    gray[i] = (rgba[off] * 77 + rgba[off + 1] * 150 + rgba[off + 2] * 29) >> 8;
  }
  return gray;
}

function gaussianBlur3x3(src: Uint8Array, width: number, height: number): Uint8Array {
  const dst = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const ym1 = y > 0 ? y - 1 : 0;
    const yp1 = y < height - 1 ? y + 1 : height - 1;
    const r0 = ym1 * width;
    const r1 = y * width;
    const r2 = yp1 * width;
    for (let x = 0; x < width; x++) {
      const xm1 = x > 0 ? x - 1 : 0;
      const xp1 = x < width - 1 ? x + 1 : width - 1;
      const sum =
        src[r0 + xm1] + 2 * src[r0 + x] + src[r0 + xp1] +
        2 * src[r1 + xm1] + 4 * src[r1 + x] + 2 * src[r1 + xp1] +
        src[r2 + xm1] + 2 * src[r2 + x] + src[r2 + xp1];
      dst[r1 + x] = sum >> 4;
    }
  }
  return dst;
}

function sobelMagnitude(gray: Uint8Array, width: number, height: number): Float32Array {
  const mag = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    const r0 = (y - 1) * width;
    const r1 = y * width;
    const r2 = (y + 1) * width;
    for (let x = 1; x < width - 1; x++) {
      const gx =
        -gray[r0 + x - 1] + gray[r0 + x + 1] -
        2 * gray[r1 + x - 1] + 2 * gray[r1 + x + 1] -
        gray[r2 + x - 1] + gray[r2 + x + 1];
      const gy =
        -gray[r0 + x - 1] - 2 * gray[r0 + x] - gray[r0 + x + 1] +
        gray[r2 + x - 1] + 2 * gray[r2 + x] + gray[r2 + x + 1];
      mag[r1 + x] = Math.hypot(gx, gy);
    }
  }
  return mag;
}

function cross(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** Andrew's monotone chain convex hull. */
function convexHull(points: Point[]): Point[] {
  if (points.length <= 3) return points;
  const pts = [...points].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const lower: Point[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Point[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

/** Reduce a convex hull down to at most `maxCount` vertices by iteratively removing the smallest triangle area. */
function reduceHullVertices(hull: Point[], maxCount: number): Point[] {
  const pts = [...hull];
  while (pts.length > maxCount) {
    let minArea = Infinity;
    let removeIdx = 0;
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[(i - 1 + pts.length) % pts.length];
      const curr = pts[i];
      const next = pts[(i + 1) % pts.length];
      const triArea = Math.abs(cross(prev, curr, next));
      if (triArea < minArea) {
        minArea = triArea;
        removeIdx = i;
      }
    }
    pts.splice(removeIdx, 1);
  }
  return pts;
}

/**
 * Finds the maximum-area quadrilateral formed by 4 vertices on a convex hull.
 * Reduces hull to <= 20 vertices first so C(20, 4) = 4,845 runs in < 0.5ms.
 */
function findBestQuadFromHull(hull: Point[]): Quad | null {
  if (hull.length < 4) return null;
  const h = hull.length > 20 ? reduceHullVertices(hull, 20) : hull;
  const n = h.length;

  let bestArea = 0;
  let bestQuad: Quad | null = null;

  for (let i = 0; i < n - 3; i++) {
    for (let j = i + 1; j < n - 2; j++) {
      for (let k = j + 1; k < n - 1; k++) {
        for (let l = k + 1; l < n; l++) {
          const candidate: Quad = [h[i], h[j], h[k], h[l]];
          const area = quadArea(candidate);
          if (area > bestArea) {
            bestArea = area;
            bestQuad = candidate;
          }
        }
      }
    }
  }

  return bestQuad ? orderQuadPoints(bestQuad) : null;
}

/** Extracts largest 4-connected foreground mask component boundary points via simple Otsu-like luminance contrast. */
function detectByLuminanceContrast(
  gray: Uint8Array,
  width: number,
  height: number
): Quad | null {
  const n = width * height;
  // Compute mean brightness of border frame (likely desk/background)
  let borderSum = 0;
  let borderCount = 0;
  const padX = Math.max(2, Math.floor(width * 0.04));
  const padY = Math.max(2, Math.floor(height * 0.04));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x < padX || x >= width - padX || y < padY || y >= height - padY) {
        borderSum += gray[y * width + x];
        borderCount++;
      }
    }
  }
  const borderMean = borderCount > 0 ? borderSum / borderCount : 0;

  // Compute histogram to find median/high brightness contrast
  let sumAll = 0;
  for (let i = 0; i < n; i++) sumAll += gray[i];
  const meanAll = sumAll / n;

  // Check if there is meaningful contrast between border and interior
  const brightDiff = meanAll - borderMean;
  const isBrightDoc = brightDiff > 12;
  const isDarkDoc = borderMean - meanAll > 12;
  if (!isBrightDoc && !isDarkDoc) return null;

  const threshold = isBrightDoc
    ? borderMean + Math.max(22, brightDiff * 0.72)
    : borderMean - Math.max(22, Math.abs(brightDiff) * 0.72);

  // Build binary mask
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const val = gray[i];
    mask[i] = isBrightDoc ? (val >= threshold ? 1 : 0) : (val <= threshold ? 1 : 0);
  }

  // Find largest connected component via BFS
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  let bestSize = 0;
  let bestPoints: Point[] = [];
  const minCompSize = Math.floor(n * 0.08);

  for (let start = 0; start < n; start++) {
    if (!mask[start] || visited[start]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;
    const boundary: Point[] = [];

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % width;
      const y = (idx - x) / width;

      let isEdge = x === 0 || x === width - 1 || y === 0 || y === height - 1;
      if (x > 0 && !mask[idx - 1]) isEdge = true;
      else if (x < width - 1 && !mask[idx + 1]) isEdge = true;
      else if (y > 0 && !mask[idx - width]) isEdge = true;
      else if (y < height - 1 && !mask[idx + width]) isEdge = true;

      if (isEdge) {
        boundary.push({ x: x / (width - 1), y: y / (height - 1) });
      }

      if (x > 0 && mask[idx - 1] && !visited[idx - 1]) {
        visited[idx - 1] = 1;
        queue[tail++] = idx - 1;
      }
      if (x < width - 1 && mask[idx + 1] && !visited[idx + 1]) {
        visited[idx + 1] = 1;
        queue[tail++] = idx + 1;
      }
      if (y > 0 && mask[idx - width] && !visited[idx - width]) {
        visited[idx - width] = 1;
        queue[tail++] = idx - width;
      }
      if (y < height - 1 && mask[idx + width] && !visited[idx + width]) {
        visited[idx + width] = 1;
        queue[tail++] = idx + width;
      }
    }

    if (tail > bestSize && tail >= minCompSize) {
      bestSize = tail;
      bestPoints = boundary;
    }
  }

  if (bestPoints.length < 16) return null;
  const hull = convexHull(bestPoints);
  const quad = findBestQuadFromHull(hull);
  if (!quad || !isValidDocumentQuad(quad, { minArea: 0.1, maxArea: 0.97 })) {
    return null;
  }
  return quad;
}

/**
 * Edge-gradient fallback detector using Sobel strong edges + convex hull quad fitting.
 */
function detectByEdges(blurred: Uint8Array, width: number, height: number): Quad | null {
  const mag = sobelMagnitude(blurred, width, height);
  const hist = new Uint32Array(256);
  let maxMag = 0;

  for (let i = 0; i < mag.length; i++) {
    const m = mag[i];
    if (m > maxMag) maxMag = m;
    const bin = Math.min(255, Math.floor(m / 4));
    hist[bin]++;
  }

  if (maxMag < 45) return null;

  // Pick top ~4% edge pixels
  const targetCount = Math.max(80, Math.floor(width * height * 0.04));
  let acc = 0;
  let edgeThresh = maxMag * 0.35;
  for (let b = 255; b >= 0; b--) {
    acc += hist[b];
    if (acc >= targetCount) {
      edgeThresh = Math.max(55, b * 4);
      break;
    }
  }

  // Gather candidate strong edge points, skipping the outer 2px border artifact zone
  const candidates: Point[] = [];
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;
  for (let y = 3; y < height - 3; y++) {
    const rowOff = y * width;
    for (let x = 3; x < width - 3; x++) {
      if (mag[rowOff + x] >= edgeThresh) {
        candidates.push({ x: x / (width - 1), y: y / (height - 1) });
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (candidates.length < 40) return null;
  const hull = convexHull(candidates);
  const quad = findBestQuadFromHull(hull);
  if (!quad || !isValidDocumentQuad(quad, { minArea: 0.1, maxArea: 0.96 })) {
    return null;
  }
  return quad;
}

/** Measures how well a quad boundary aligns with high-gradient image edges. */
function scoreQuadEdgeSupport(quad: Quad, mag: Float32Array, width: number, height: number): number {
  const samplesPerEdge = 28;
  let strongCount = 0;
  let total = 0;
  const maxCheck = 2; // +/- 2px neighborhood

  // Reference gradient threshold (high relative to image)
  let sum = 0;
  for (let i = 0; i < mag.length; i += 4) sum += mag[i];
  const avgMag = sum / (mag.length / 4 || 1);
  const thresh = Math.max(26, avgMag * 1.9);

  for (let e = 0; e < 4; e++) {
    const a = quad[e];
    const b = quad[(e + 1) % 4];
    for (let s = 2; s < samplesPerEdge - 2; s++) {
      const t = s / samplesPerEdge;
      const px = Math.round((a.x + (b.x - a.x) * t) * (width - 1));
      const py = Math.round((a.y + (b.y - a.y) * t) * (height - 1));
      let peak = 0;
      for (let dy = -maxCheck; dy <= maxCheck; dy++) {
        const ny = py + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -maxCheck; dx <= maxCheck; dx++) {
          const nx = px + dx;
          if (nx < 0 || nx >= width) continue;
          const m = mag[ny * width + nx];
          if (m > peak) peak = m;
        }
      }
      if (peak >= thresh) strongCount++;
      total++;
    }
  }

  return total > 0 ? strongCount / total : 0;
}

/**
 * Pure TypeScript document quadrilateral detector.
 * Expects downscaled RGBA buffer (recommended longest edge 200-360px).
 */
export function detectDocumentQuadFromPixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): DetectionResult {
  if (width < 24 || height < 24 || rgba.length < width * height * 4) {
    return { quad: DEFAULT_QUAD, confidence: 0 };
  }

  const gray = toGrayscale(rgba, width, height);
  const blurred = gaussianBlur3x3(gray, width, height);
  const mag = sobelMagnitude(blurred, width, height);

  // Measure overall texture/edge variance to skip flat uniform frames immediately
  let minG = 255;
  let maxG = 0;
  for (let i = 0; i < blurred.length; i += 3) {
    const v = blurred[i];
    if (v < minG) minG = v;
    if (v > maxG) maxG = v;
  }
  if (maxG - minG < 28) {
    return { quad: DEFAULT_QUAD, confidence: 0 };
  }

  // Primary: connected bright/dark document mask (cleanest on typical desks & beds)
  const maskQuad = detectByLuminanceContrast(blurred, width, height);
  // Secondary: strong Sobel edge convex hull (works when paper sits on textured wood/patterned mat)
  const edgeQuad = detectByEdges(blurred, width, height);

  const candidates: { quad: Quad; score: number }[] = [];
  if (maskQuad) {
    candidates.push({
      quad: maskQuad,
      score: scoreQuadEdgeSupport(maskQuad, mag, width, height) * 1.08,
    });
  }
  if (edgeQuad) {
    candidates.push({
      quad: edgeQuad,
      score: scoreQuadEdgeSupport(edgeQuad, mag, width, height),
    });
  }

  if (candidates.length === 0) {
    return { quad: DEFAULT_QUAD, confidence: 0 };
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  const confidence = Math.min(1, Math.max(0, best.score));

  if (confidence < 0.25) {
    return { quad: DEFAULT_QUAD, confidence: 0 };
  }

  return {
    quad: best.quad,
    confidence: Math.round(confidence * 100) / 100,
  };
}
