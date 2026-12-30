import type { Point, Quad } from './types';

export const DEFAULT_QUAD: Quad = [
  { x: 0.06, y: 0.06 },
  { x: 0.94, y: 0.06 },
  { x: 0.94, y: 0.94 },
  { x: 0.06, y: 0.94 },
];

export const FULL_QUAD: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export function cloneQuad(quad: Quad): Quad {
  return [
    { x: quad[0].x, y: quad[0].y },
    { x: quad[1].x, y: quad[1].y },
    { x: quad[2].x, y: quad[2].y },
    { x: quad[3].x, y: quad[3].y },
  ];
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function clampQuad(quad: Quad): Quad {
  return [
    { x: clamp01(quad[0].x), y: clamp01(quad[0].y) },
    { x: clamp01(quad[1].x), y: clamp01(quad[1].y) },
    { x: clamp01(quad[2].x), y: clamp01(quad[2].y) },
    { x: clamp01(quad[3].x), y: clamp01(quad[3].y) },
  ];
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Orders 4 unordered points into [topLeft, topRight, bottomRight, bottomLeft].
 * Uses centroid angular ordering first, then rotates the cycle so topLeft is first.
 */
export function orderQuadPoints(points: Point[]): Quad {
  if (points.length !== 4) {
    throw new Error(`Expected exactly 4 points, got ${points.length}`);
  }
  const cx = (points[0].x + points[1].x + points[2].x + points[3].x) / 4;
  const cy = (points[0].y + points[1].y + points[2].y + points[3].y) / 4;

  // Sort clockwise around centroid (in screen coords where +Y is downward)
  const sorted = [...points].sort((a, b) => {
    const angA = Math.atan2(a.y - cy, a.x - cx);
    const angB = Math.atan2(b.y - cy, b.x - cx);
    return angA - angB;
  });

  // Top-left minimizes x + y
  let tlIdx = 0;
  let minSum = Infinity;
  for (let i = 0; i < 4; i++) {
    const sum = sorted[i].x + sorted[i].y;
    if (sum < minSum) {
      minSum = sum;
      tlIdx = i;
    }
  }

  return [
    { x: sorted[tlIdx].x, y: sorted[tlIdx].y },
    { x: sorted[(tlIdx + 1) % 4].x, y: sorted[(tlIdx + 1) % 4].y },
    { x: sorted[(tlIdx + 2) % 4].x, y: sorted[(tlIdx + 2) % 4].y },
    { x: sorted[(tlIdx + 3) % 4].x, y: sorted[(tlIdx + 3) % 4].y },
  ];
}

/** Signed shoelace area (positive for clockwise in screen coordinates +Y down). */
export function signedQuadArea(quad: Quad): number {
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i];
    const b = quad[(i + 1) % 4];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

export function quadArea(quad: Quad): number {
  return Math.abs(signedQuadArea(quad));
}

function cross(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function interiorAngleDeg(prev: Point, curr: Point, next: Point): number {
  const v1x = prev.x - curr.x;
  const v1y = prev.y - curr.y;
  const v2x = next.x - curr.x;
  const v2y = next.y - curr.y;
  const m1 = Math.hypot(v1x, v1y);
  const m2 = Math.hypot(v2x, v2y);
  if (m1 < 1e-6 || m2 < 1e-6) return 0;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (m1 * m2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

export function isConvexQuad(quad: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const c = cross(quad[i], quad[(i + 1) % 4], quad[(i + 2) % 4]);
    if (Math.abs(c) < 1e-7) return false;
    const s = c > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

export function isValidDocumentQuad(
  quad: Quad,
  options?: { minArea?: number; maxArea?: number; minAngle?: number; maxAngle?: number }
): boolean {
  const minArea = options?.minArea ?? 0.08;
  const maxArea = options?.maxArea ?? 0.985;
  const minAngle = options?.minAngle ?? 38;
  const maxAngle = options?.maxAngle ?? 142;

  if (!isConvexQuad(quad)) return false;
  const area = quadArea(quad);
  if (area < minArea || area > maxArea) return false;

  for (let i = 0; i < 4; i++) {
    const angle = interiorAngleDeg(quad[(i + 3) % 4], quad[i], quad[(i + 1) % 4]);
    if (angle < minAngle || angle > maxAngle) return false;
  }
  return true;
}

/**
 * Solves an 8x8 linear system A * x = b via Gaussian elimination with partial pivoting.
 */
function solveLinear8(A: number[][], b: number[]): number[] {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = row;
      }
    }
    if (maxVal < 1e-12) {
      throw new Error('Singular matrix in homography solve');
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      for (let j = col; j <= n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Computes 3x3 projective homography H mapping `src` -> `dst`, stored row-major in Float64Array(9) with h22 = 1.
 */
export function computeHomography(src: Quad, dst: Quad): Float64Array {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const sx = src[i].x;
    const sy = src[i].y;
    const dx = dst[i].x;
    const dy = dst[i].y;

    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
    b.push(dx);

    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
    b.push(dy);
  }

  const h = solveLinear8(A, b);
  return new Float64Array([h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1]);
}

export function applyHomography(H: Float64Array, p: Point): Point {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  const invW = Math.abs(w) < 1e-12 ? 1e-12 : 1 / w;
  return {
    x: (H[0] * p.x + H[1] * p.y + H[2]) * invW,
    y: (H[3] * p.x + H[4] * p.y + H[5]) * invW,
  };
}

/**
 * Estimates output pixel dimensions from a pixel-space quad, clamped to `maxDim`.
 */
export function estimateOutputDimensions(
  quadPx: Quad,
  maxDim = 2200
): { width: number; height: number } {
  const topW = distance(quadPx[0], quadPx[1]);
  const bottomW = distance(quadPx[3], quadPx[2]);
  const leftH = distance(quadPx[0], quadPx[3]);
  const rightH = distance(quadPx[1], quadPx[2]);

  let w = Math.max(topW, bottomW, 16);
  let h = Math.max(leftH, rightH, 16);

  const longest = Math.max(w, h);
  if (longest > maxDim) {
    const scale = maxDim / longest;
    w *= scale;
    h *= scale;
  }

  return {
    width: Math.max(16, Math.round(w)),
    height: Math.max(16, Math.round(h)),
  };
}
