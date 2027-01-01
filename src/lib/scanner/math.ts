/**
 * Pure geometry helpers for document scanning.
 *
 * Shared by the scanner worker, camera viewfinder and preview tools, and
 * covered by unit tests. All quad coordinates are normalised (0–1) against the
 * source image, so they scale cleanly between the preview and full resolution.
 */

export interface Point {
  x: number;
  y: number;
}

/** Document corners in clockwise order starting from the top-left. */
export interface Quad {
  topLeft: Point;
  topRight: Point;
  bottomRight: Point;
  bottomLeft: Point;
}

export interface QuadSize {
  width: number;
  height: number;
}

export function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function clampPoint(point: Point): Point {
  return { x: clampUnit(point.x), y: clampUnit(point.y) };
}

export function quadPoints(quad: Quad): Point[] {
  return [quad.topLeft, quad.topRight, quad.bottomRight, quad.bottomLeft];
}

/** A safe starting quad: the whole image inset slightly from each edge. */
export function insetQuad(inset = 0.05): Quad {
  const edge = Math.min(0.45, Math.max(0, inset));
  return {
    topLeft: { x: edge, y: edge },
    topRight: { x: 1 - edge, y: edge },
    bottomRight: { x: 1 - edge, y: 1 - edge },
    bottomLeft: { x: edge, y: 1 - edge },
  };
}

export const FULL_QUAD: Quad = {
  topLeft: { x: 0, y: 0 },
  topRight: { x: 1, y: 0 },
  bottomRight: { x: 1, y: 1 },
  bottomLeft: { x: 0, y: 1 },
};

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Shoelace area of the quad in normalised units (a full image is 1). */
export function quadArea(quad: Quad): number {
  const points = quadPoints(quad);
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const current = points[i];
    const next = points[(i + 1) % points.length];
    sum += current.x * next.y - next.x * current.y;
  }
  return Math.abs(sum) / 2;
}

function cross(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** True when all four turns go the same way (a valid, non-self-intersecting quad). */
export function isConvexQuad(quad: Quad): boolean {
  const points = quadPoints(quad);
  let sign = 0;
  for (let i = 0; i < points.length; i += 1) {
    const value = cross(points[i], points[(i + 1) % points.length], points[(i + 2) % points.length]);
    if (Math.abs(value) < 1e-9) return false;
    const nextSign = value > 0 ? 1 : -1;
    if (sign === 0) sign = nextSign;
    else if (sign !== nextSign) return false;
  }
  return true;
}

/**
 * A quad is usable when it is convex, covers a reasonable share of the photo
 * and no side has collapsed to (almost) nothing.
 */
export function isUsableQuad(quad: Quad, minArea = 0.1): boolean {
  if (!isConvexQuad(quad)) return false;
  if (quadArea(quad) < minArea) return false;
  const points = quadPoints(quad);
  for (let i = 0; i < points.length; i += 1) {
    if (distance(points[i], points[(i + 1) % points.length]) < 0.04) return false;
  }
  return true;
}

/**
 * Put four arbitrary points into the top-left / top-right / bottom-right /
 * bottom-left order. Works for documents photographed roughly upright.
 */
export function orderQuad(points: Point[]): Quad | null {
  if (points.length !== 4) return null;
  const byHeight = [...points].sort((a, b) => a.y - b.y);
  const top = byHeight.slice(0, 2).sort((a, b) => a.x - b.x);
  const bottom = byHeight.slice(2).sort((a, b) => a.x - b.x);
  return {
    topLeft: top[0],
    topRight: top[1],
    bottomLeft: bottom[0],
    bottomRight: bottom[1],
  };
}

export function quadToPixels(quad: Quad, width: number, height: number): Point[] {
  return quadPoints(quad).map((point) => ({ x: point.x * width, y: point.y * height }));
}

export function pixelsToQuad(points: Point[], width: number, height: number): Quad | null {
  if (width <= 0 || height <= 0) return null;
  const normalised = points.map((point) => clampPoint({ x: point.x / width, y: point.y / height }));
  return orderQuad(normalised);
}

/**
 * Rectified size of the document: the longer of the two horizontal sides by
 * the longer of the two vertical sides, in pixels.
 */
export function outputSizeForQuad(corners: Point[]): QuadSize {
  if (corners.length !== 4) return { width: 1, height: 1 };
  const [topLeft, topRight, bottomRight, bottomLeft] = corners;
  const width = Math.max(distance(topLeft, topRight), distance(bottomLeft, bottomRight));
  const height = Math.max(distance(topLeft, bottomLeft), distance(topRight, bottomRight));
  return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
}

/**
 * Clockwise rotation that turns a rectified page upright, or 0 when it already
 * is. CamScanner turns a landscape shot of a portrait page the right way up;
 * without reading the text, the shape of the detected page is the best signal
 * available, so only clearly landscape pages (more than 15% wider than tall)
 * are rotated. Borderline shapes are left alone so receipts and wide tables
 * keep their natural orientation.
 */
export function suggestRotation(quad: Quad, width: number, height: number): 0 | 90 {
  if (!(width > 0) || !(height > 0)) return 0;
  const size = outputSizeForQuad(quadToPixels(quad, width, height));
  return size.width > size.height * 1.15 ? 90 : 0;
}

/**
 * Linear interpolation between two outlines. The viewfinder runs detection a
 * few times a second, so feeding the raw result straight to the screen makes
 * the outline jump; blending it with the previous one lets it glide instead.
 * `t` is clamped to 0–1, where 0 keeps `from` and 1 takes `to` entirely.
 */
export function lerpQuad(from: Quad, to: Quad, t: number): Quad {
  const mix = clampUnit(t);
  if (mix === 0) return from;
  if (mix === 1) return to;
  const mixAxis = (start: number, end: number) => start + (end - start) * mix;
  return {
    topLeft: { x: mixAxis(from.topLeft.x, to.topLeft.x), y: mixAxis(from.topLeft.y, to.topLeft.y) },
    topRight: { x: mixAxis(from.topRight.x, to.topRight.x), y: mixAxis(from.topRight.y, to.topRight.y) },
    bottomRight: {
      x: mixAxis(from.bottomRight.x, to.bottomRight.x),
      y: mixAxis(from.bottomRight.y, to.bottomRight.y),
    },
    bottomLeft: { x: mixAxis(from.bottomLeft.x, to.bottomLeft.x), y: mixAxis(from.bottomLeft.y, to.bottomLeft.y) },
  };
}

/* ───────────────────────────── Homography ───────────────────────────── */

function solveLinearSystem(matrix: number[][], vector: number[]): number[] | null {
  const size = vector.length;
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(matrix[row][column]) > Math.abs(matrix[pivot][column])) pivot = row;
    }
    if (Math.abs(matrix[pivot][column]) < 1e-12) return null;
    if (pivot !== column) {
      [matrix[pivot], matrix[column]] = [matrix[column], matrix[pivot]];
      [vector[pivot], vector[column]] = [vector[column], vector[pivot]];
    }
    for (let row = column + 1; row < size; row += 1) {
      const factor = matrix[row][column] / matrix[column][column];
      if (factor === 0) continue;
      for (let k = column; k < size; k += 1) matrix[row][k] -= factor * matrix[column][k];
      vector[row] -= factor * vector[column];
    }
  }

  const solution = new Array<number>(size).fill(0);
  for (let row = size - 1; row >= 0; row -= 1) {
    let sum = vector[row];
    for (let k = row + 1; k < size; k += 1) sum -= matrix[row][k] * solution[k];
    solution[row] = sum / matrix[row][row];
  }
  return solution;
}

/**
 * Projective transform mapping each `from` point onto its `to` point.
 * Returns the nine matrix entries (row-major, last entry fixed to 1).
 */
export function solveHomography(from: Point[], to: Point[]): number[] | null {
  if (from.length !== 4 || to.length !== 4) return null;
  const matrix: number[][] = [];
  const vector: number[] = [];
  for (let index = 0; index < 4; index += 1) {
    const source = from[index];
    const target = to[index];
    matrix.push([source.x, source.y, 1, 0, 0, 0, -source.x * target.x, -source.y * target.x]);
    vector.push(target.x);
    matrix.push([0, 0, 0, source.x, source.y, 1, -source.x * target.y, -source.y * target.y]);
    vector.push(target.y);
  }
  const solution = solveLinearSystem(matrix, vector);
  return solution ? [...solution, 1] : null;
}

export function applyHomography(matrix: number[], point: Point): Point | null {
  const denominator = matrix[6] * point.x + matrix[7] * point.y + matrix[8];
  if (!Number.isFinite(denominator) || Math.abs(denominator) < 1e-9) return null;
  return {
    x: (matrix[0] * point.x + matrix[1] * point.y + matrix[2]) / denominator,
    y: (matrix[3] * point.x + matrix[4] * point.y + matrix[5]) / denominator,
  };
}

/**
 * Transform that maps a rectified output pixel (u, v) back to the matching
 * pixel in the original photo. Used for backward (hole-free) warping.
 */
export function rectToSourceHomography(corners: Point[], width: number, height: number): number[] | null {
  if (corners.length !== 4 || width <= 0 || height <= 0) return null;
  const rectangle = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  return solveHomography(rectangle, corners);
}

/** Move a single corner, clamping it inside the image. */
export function setCorner(quad: Quad, corner: keyof Quad, point: Point): Quad {
  return { ...quad, [corner]: clampPoint(point) };
}

export const QUAD_CORNER_KEYS: Array<keyof Quad> = ["topLeft", "topRight", "bottomRight", "bottomLeft"];

export const QUAD_CORNER_LABEL: Record<keyof Quad, string> = {
  topLeft: "Top-left corner",
  topRight: "Top-right corner",
  bottomRight: "Bottom-right corner",
  bottomLeft: "Bottom-left corner",
};
