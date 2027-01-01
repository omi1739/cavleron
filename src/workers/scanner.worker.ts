/// <reference lib="webworker" />
/**
 * Document scanner worker.
 *
 * - `detect`: finds the page outline with OpenCV.js (loaded on demand from
 *   /vendor/opencv.js and only when a scan starts). Runs several complementary
 *   passes — contrast-normalised edges, a bright-paper region mask and a
 *   local-brightness mask — so pages in shadows, on light desks, tilted or
 *   running out of the frame still get a real outline. If nothing can be found
 *   the whole photo is kept (never a surprise crop).
 * - `render`: applies the four-corner perspective correction, the chosen
 *   enhancement filter and the output rotation, then encodes the page.
 *
 * All heavy pixel work stays off the main thread, and every OpenCV Mat is
 * released in a `finally` block so memory does not accumulate between pages.
 */
import type * as OpenCvModule from "@techstark/opencv-js";
import { FORMAT_LABEL, FORMAT_MIME, type OutputFormat } from "../lib/image/types";
import { applyScanFilter } from "../lib/scanner/enhance";
import {
  clampPoint,
  insetQuad,
  isUsableQuad,
  orderQuad,
  outputSizeForQuad,
  quadArea,
  quadPoints,
  quadToPixels,
  type Point,
  type Quad,
} from "../lib/scanner/math";
import {
  DETECT_MAX_EDGE,
  RAW_FRAME_TYPE,
  SCAN_MIN_QUAD_AREA,
  SCAN_PAGE_EDGE,
  type DetectPayload,
  type DetectResult,
  type RenderPayload,
  type RenderResult,
  type ScannerWorkerRequest,
  type ScannerWorkerResponse,
  type ScanTarget,
} from "../lib/scanner/types";
import { warpToRect, type RgbaImage } from "../lib/scanner/warp";

const scope = self as unknown as DedicatedWorkerGlobalScope;

type OpenCv = typeof OpenCvModule;
type CvMat = InstanceType<OpenCv["Mat"]>;

function report(id: number, value: number, label?: string): void {
  const message: ScannerWorkerResponse = { id, type: "progress", value, label };
  scope.postMessage(message);
}

function friendly(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

/* ───────────────────────────── Decoding ───────────────────────────── */

async function decodeToCanvas(
  input: ArrayBuffer,
  inputType: string,
  width?: number,
  height?: number,
  maxEdge?: number,
): Promise<OffscreenCanvas> {
  // Live viewfinder frames arrive as raw RGBA pixels: no JPEG to encode on the
  // main thread and nothing to decode here, which is what keeps the outline
  // responsive enough to feel live.
  if (inputType === RAW_FRAME_TYPE) {
    if (!width || !height) throw new Error("This camera frame arrived incomplete. Please try again.");
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser does not support the canvas features needed for scanning.");
    ctx.putImageData(new ImageData(new Uint8ClampedArray(input), width, height), 0, 0);
    return canvas;
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(new Blob([input], { type: inputType }));
  } catch {
    throw new Error(
      "This photo could not be opened. It may be damaged or use a format your browser cannot decode.",
    );
  }

  try {
    if (bitmap.width < 8 || bitmap.height < 8) {
      throw new Error("This photo is too small to scan. Please choose a larger image.");
    }
    // Downscale inside the browser's image pipeline rather than point-sampling
    // a 12 MP photo in JavaScript: the browser averages pixels properly, which
    // keeps page edges smooth and text legible at detection size.
    let targetWidth = bitmap.width;
    let targetHeight = bitmap.height;
    if (maxEdge && maxEdge > 0) {
      const longest = Math.max(bitmap.width, bitmap.height);
      if (longest > maxEdge) {
        const scale = maxEdge / longest;
        targetWidth = Math.max(1, Math.round(bitmap.width * scale));
        targetHeight = Math.max(1, Math.round(bitmap.height * scale));
      }
    }
    const canvas = new OffscreenCanvas(targetWidth, targetHeight);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser does not support the canvas features needed for scanning.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    return canvas;
  } finally {
    bitmap.close();
  }
}

function readPixels(canvas: OffscreenCanvas): RgbaImage {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser does not support the canvas features needed for scanning.");
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { data: image.data, width: image.width, height: image.height };
}

/* ───────────────────────────── OpenCV loader ───────────────────────────── */

let cvPromise: Promise<OpenCv> | null = null;

/**
 * Loads OpenCV.js into this worker the first time it is needed. The bundle is a
 * UMD script that publishes a promise on `globalThis.cv` inside workers.
 */
function loadOpenCv(): Promise<OpenCv> {
  if (!cvPromise) {
    cvPromise = (async () => {
      importScripts("/vendor/opencv.js");
      const published = (globalThis as unknown as { cv?: unknown }).cv;
      const module = await Promise.resolve(published);
      if (!module) throw new Error("OpenCV.js did not initialise.");
      return module as OpenCv;
    })().catch((error: unknown) => {
      cvPromise = null;
      throw error;
    });
  }
  return cvPromise;
}

/* ───────────────────────────── Edge detection ───────────────────────────── */

interface Candidate {
  quad: Quad;
  area: number;
  score: number;
}

/**
 * Shape the rectified page is expected to have in each mode. Scoring against it
 * stops a large but wrong-shaped background rectangle from beating a real page
 * that happens to sit slightly smaller in the frame.
 */
const TARGET_ASPECT: Record<ScanTarget, number> = {
  document: 1.414, // A4 / US Letter
  book: 1.414,
  receipt: 2.6, // long thin strip
  card: 1.586, // ID card
};

/** How much a quad looks like the page we are after: size × shape × centrality. */
function scoreQuad(quad: Quad, share: number, width: number, height: number, target: ScanTarget): number {
  const size = outputSizeForQuad(quadToPixels(quad, width, height));
  const longest = Math.max(size.width, size.height);
  const shortest = Math.max(1, Math.min(size.width, size.height));
  const expected = Math.max(TARGET_ASPECT[target], 1 / TARGET_ASPECT[target]);
  const shapeScore = 1 / (1 + Math.abs(Math.log(longest / shortest / expected)));

  const points = quadPoints(quad);
  const centreX = (points[0].x + points[1].x + points[2].x + points[3].x) / 4;
  const centreY = (points[0].y + points[1].y + points[2].y + points[3].y) / 4;
  const offCentre = Math.min(1, Math.hypot((centreX - 0.5) * 2, (centreY - 0.5) * 2) / 1.2);

  return share * shapeScore * (0.7 + 0.3 * (1 - offCentre));
}

/** Blurred grayscale copies used as the starting point for every pass. */
interface DetectContext {
  cv: OpenCv;
  width: number;
  height: number;
  area: number;
  /** Plain Gaussian-blurred luminance. */
  blurred: CvMat;
  /** CLAHE-normalised luminance — the pass that rescues dim or uneven light. */
  claheBlur: CvMat;
  /** Histogram-equalised luminance — keeps a page against a similar-tone desk. */
  equalizedBlur: CvMat;
  /** Otsu split of `blurred`, used to measure how paper-like a candidate is. */
  otsuThreshold: number;
}

/** Otsu's threshold for an 8-bit grayscale buffer. */
function computeOtsu(gray: Uint8Array): number {
  const histogram = new Uint32Array(256);
  for (let index = 0; index < gray.length; index += 1) histogram[gray[index]] += 1;
  const total = gray.length;
  let sumAll = 0;
  for (let value = 0; value < 256; value += 1) sumAll += value * histogram[value];
  let sumBackground = 0;
  let weightBackground = 0;
  let threshold = 128;
  let bestVariance = -1;
  for (let value = 0; value < 256; value += 1) {
    weightBackground += histogram[value];
    if (weightBackground === 0) continue;
    const weightForeground = total - weightBackground;
    if (weightForeground === 0) break;
    sumBackground += value * histogram[value];
    const meanBackground = sumBackground / weightBackground;
    const meanForeground = (sumAll - sumBackground) / weightForeground;
    const between = weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;
    if (between > bestVariance) {
      bestVariance = between;
      threshold = value;
    }
  }
  return threshold;
}

function createDetectContext(cv: OpenCv, image: RgbaImage, includeEqualized = true): DetectContext {
  const imageData = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
  const src = cv.matFromImageData(imageData);
  const gray = new cv.Mat();
  const blurred = new cv.Mat();
  const claheGray = new cv.Mat();
  const claheBlur = new cv.Mat();
  const equalized = new cv.Mat();
  const equalizedBlur = new cv.Mat();
  let clahe: InstanceType<OpenCv["CLAHE"]> | null = null;
  try {
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT);
    clahe = new cv.CLAHE(2.0, new cv.Size(8, 8));
    clahe.apply(gray, claheGray);
    cv.GaussianBlur(claheGray, claheBlur, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT);
    if (includeEqualized) {
      cv.equalizeHist(gray, equalized);
      cv.GaussianBlur(equalized, equalizedBlur, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT);
    }
    return {
      cv,
      width: image.width,
      height: image.height,
      area: image.width * image.height,
      blurred,
      claheBlur,
      equalizedBlur,
      otsuThreshold: computeOtsu(blurred.data),
    };
  } catch (error) {
    blurred.delete();
    claheBlur.delete();
    equalizedBlur.delete();
    throw error;
  } finally {
    if (clahe) clahe.delete();
    gray.delete();
    claheGray.delete();
    equalized.delete();
    src.delete();
  }
}

function disposeDetectContext(context: DetectContext): void {
  context.blurred.delete();
  context.claheBlur.delete();
  context.equalizedBlur.delete();
}

function oddKernel(value: number, minimum: number, limit: number): number {
  const capped = Math.max(minimum, Math.min(limit, Math.round(value)));
  const odd = capped % 2 === 0 ? capped - 1 : capped;
  return Math.max(3, Math.min(limit, odd));
}

/**
 * True when the quad is just the photo frame itself: at least three corners sit
 * right on the image border and the box covers half the photo. Edge detection
 * on a textured or grainy desk often produces one giant loop around the whole
 * photo; rejecting that lets a pass find the actual sheet instead. A page shot
 * close up (corners a few percent inside the frame) is left alone, and if the
 * page truly fills the frame the whole-photo fallback gives the same result.
 */
function isFrameQuad(quad: Quad): boolean {
  const borderHits = quadPoints(quad).filter(
    (point) => Math.min(point.x, 1 - point.x, point.y, 1 - point.y) < 0.018,
  ).length;
  return borderHits >= 3 && quadArea(quad) > 0.5;
}

/** Interior angles of a quad in degrees, measured in normalised image space. */
function interiorAngles(quad: Quad): number[] {
  const points = quadPoints(quad);
  const angles: number[] = [];
  for (let index = 0; index < 4; index += 1) {
    const previous = points[(index + 3) % 4];
    const current = points[index];
    const next = points[(index + 1) % 4];
    const ax = previous.x - current.x;
    const ay = previous.y - current.y;
    const bx = next.x - current.x;
    const by = next.y - current.y;
    const magnitude = Math.hypot(ax, ay) * Math.hypot(bx, by);
    const cosine = Math.max(-1, Math.min(1, (ax * bx + ay * by) / Math.max(1e-9, magnitude)));
    angles.push((Math.acos(cosine) * 180) / Math.PI);
  }
  return angles;
}

/** Bilinear luminance sample; `null` when outside the image. */
function sampleGray(gray: Uint8Array, width: number, height: number, x: number, y: number): number | null {
  if (x < 0 || y < 0 || x > width - 1 || y > height - 1) return null;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const top = gray[y0 * width + x0] * (1 - fx) + gray[y0 * width + x1] * fx;
  const bottom = gray[y1 * width + x0] * (1 - fx) + gray[y1 * width + x1] * fx;
  return top * (1 - fy) + bottom * fy;
}

interface CandidateEvidence {
  /** Mean absolute brightness step across the four sides. */
  contrast: number;
  /** Positive when the inside of the quad is brighter than the outside. */
  signed: number;
  /** Share of the interior brighter than the Otsu split (paper-like fill). */
  fill: number;
  /** Share of edge samples with a crisp brightness step (|Δ| ≥ 7). */
  support: number;
  /** Number of sides with usable inside/outside samples (an edge off-frame is skipped). */
  sides: number;
  /** Sides that are both crisp and high-contrast. */
  supportedSides: number;
  /** Sides where the inside is brighter than the outside. */
  positiveSides: number;
  /** Weakest side's mean contrast. */
  minSide: number;
}

/**
 * Determines whether a candidate has the pixel evidence of a real paper page
 * rather than a dark object, a shadow edge or a random desk seam:
 * - bright, paper-like interior (fill) and brighter inside than outside;
 * - clear brightness step (contrast) with crisp edges on at least three sides;
 * - at least three sides where the inside is brighter than the outside.
 *
 * This is what stops a phone frame from "finding" keyboards, laptop screens,
 * picture frames or books, which are all neat rectangles but dark inside.
 */
function looksLikePaperPage(evidence: CandidateEvidence): boolean {
  return (
    evidence.contrast >= 12 &&
    evidence.signed >= 6 &&
    evidence.fill >= 0.45 &&
    evidence.support >= 0.6 &&
    evidence.sides >= 3 &&
    evidence.supportedSides >= 3 &&
    evidence.positiveSides >= 3 &&
    evidence.minSide >= 5
  );
}

/**
 * How real a detected outline looks in the actual pixels: a page is bright
 * inside, darker just outside, and has a clear step across each edge. Noise on
 * a grainy phone frame, a thumb or a desk seam can still form a four-point
 * polygon — this check drops those without relying on thresholds alone.
 */
function candidateEvidence(
  quad: Quad,
  width: number,
  height: number,
  gray: Uint8Array,
  otsuThreshold: number,
): CandidateEvidence {
  const points = quadPoints(quad).map((point) => ({ x: point.x * width, y: point.y * height }));
  const offset = Math.max(2, Math.round(Math.min(width, height) * 0.008));
  const sideContrasts: number[] = [];
  const sideSigned: number[] = [];
  const sideSupport: number[] = [];
  let contrast = 0;
  let signed = 0;
  let edgeSamples = 0;
  let crisp = 0;
  for (let index = 0; index < 4; index += 1) {
    const start = points[index];
    const end = points[(index + 1) % 4];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy) || 1;
    // For a clockwise outline (y down) the left-hand normal points inside.
    const nx = -dy / length;
    const ny = dx / length;
    let sideContrast = 0;
    let sideSignedTotal = 0;
    let sideSamples = 0;
    let sideCrisp = 0;
    for (let step = 1; step <= 11; step += 1) {
      const t = step / 12;
      const baseX = start.x + dx * t;
      const baseY = start.y + dy * t;
      const inside = sampleGray(gray, width, height, baseX + nx * offset, baseY + ny * offset);
      const outside = sampleGray(gray, width, height, baseX - nx * offset, baseY - ny * offset);
      if (inside === null || outside === null) continue;
      const difference = inside - outside;
      sideContrast += Math.abs(difference);
      sideSignedTotal += difference;
      sideSamples += 1;
      if (Math.abs(difference) >= 7) {
        crisp += 1;
        sideCrisp += 1;
      }
      contrast += Math.abs(difference);
      signed += difference;
      edgeSamples += 1;
    }
    sideContrasts.push(sideSamples ? sideContrast / sideSamples : Number.NaN);
    sideSigned.push(sideSamples ? sideSignedTotal / sideSamples : Number.NaN);
    sideSupport.push(sideSamples ? sideCrisp / sideSamples : 0);
  }
  contrast = edgeSamples ? contrast / edgeSamples : 0;
  signed = edgeSamples ? signed / edgeSamples : 0;

  let filled = 0;
  let fillSamples = 0;
  for (let u = 0.08; u <= 0.921; u += 0.105) {
    for (let v = 0.08; v <= 0.921; v += 0.105) {
      const topX = points[0].x * (1 - u) + points[1].x * u;
      const topY = points[0].y * (1 - u) + points[1].y * u;
      const bottomX = points[3].x * (1 - u) + points[2].x * u;
      const bottomY = points[3].y * (1 - u) + points[2].y * u;
      const value = sampleGray(
        gray,
        width,
        height,
        topX * (1 - v) + bottomX * v,
        topY * (1 - v) + bottomY * v,
      );
      if (value === null) continue;
      if (value > otsuThreshold) filled += 1;
      fillSamples += 1;
    }
  }

  const validSideContrasts = sideContrasts.filter((value) => Number.isFinite(value));
  let supportedSides = 0;
  let positiveSides = 0;
  for (let index = 0; index < 4; index += 1) {
    const sideContrastValue = sideContrasts[index];
    if (Number.isFinite(sideContrastValue) && sideContrastValue >= 10 && sideSupport[index] >= 0.5) {
      supportedSides += 1;
    }
    const sideSignedValue = sideSigned[index];
    if (Number.isFinite(sideSignedValue) && sideSignedValue > 2) positiveSides += 1;
  }

  return {
    contrast,
    signed,
    fill: fillSamples ? filled / fillSamples : 0,
    support: edgeSamples ? crisp / edgeSamples : 0,
    sides: validSideContrasts.length,
    supportedSides,
    positiveSides,
    minSide: validSideContrasts.length ? Math.min(...validSideContrasts) : 0,
  };
}

/**
 * Pick the best four-sided outline out of a binary edge/mask image. Every
 * contour is reduced to its convex hull first — a page is convex even when its
 * edges are ragged, curled or buzz with text — then simplified with increasing
 * tolerance until it becomes a quad. This finds tilted, noisy and partially
 * cropped pages that `approxPolyDP` on raw contours used to miss.
 */
function candidateFromContours(
  cv: OpenCv,
  contours: InstanceType<OpenCv["MatVector"]>,
  context: DetectContext,
  target: ScanTarget,
  minArea: number,
): Candidate | null {
  const tolerances = [0.008, 0.012, 0.018, 0.026, 0.036, 0.05, 0.07, 0.095];
  const gray = context.blurred.data;
  const otsuThreshold = context.otsuThreshold;
  let best: Candidate | null = null;

  for (let index = 0; index < contours.size(); index += 1) {
    let contour: CvMat | null = null;
    let hull: CvMat | null = null;
    let approx: CvMat | null = null;
    try {
      contour = contours.get(index);
      const area = cv.contourArea(contour, false);
      const share = area / context.area;
      // A contour touching the frame edge still describes the visible page, so
      // a nearly full-frame outline is allowed (a page that fills the shot).
      if (!Number.isFinite(share) || share < minArea * 0.55 || share > 1.0001) continue;
      const perimeter = cv.arcLength(contour, true);
      if (!Number.isFinite(perimeter) || perimeter <= 0) continue;

      hull = new cv.Mat();
      // Two-argument form — the four-argument overload is not bound in this build.
      cv.convexHull(contour, hull);
      if (hull.rows < 4) continue;
      const hullShare = cv.contourArea(hull, false) / context.area;
      if (hullShare < minArea * 0.55) continue;
      const hullPerimeter = Math.max(perimeter, cv.arcLength(hull, true));
      if (!Number.isFinite(hullPerimeter) || hullPerimeter <= 0) continue;

      approx = new cv.Mat();
      for (const tolerance of tolerances) {
        cv.approxPolyDP(hull, approx, tolerance * hullPerimeter, true);
        if (approx.rows > 4) continue;
        if (approx.rows < 4) break;
        if (!approx.data32S) break;

        const points: Point[] = [];
        for (let i = 0; i < 4; i += 1) {
          points.push(
            clampPoint({
              x: approx.data32S[i * 2] / context.width,
              y: approx.data32S[i * 2 + 1] / context.height,
            }),
          );
        }
        const quad = orderQuad(points);
        if (!quad) break;
        const quadShare = quadArea(quad);
        if (!isUsableQuad(quad, minArea * 0.7)) break;
        // A quad filling the whole frame is the photo border, not a page.
        if (quadShare > 0.945) break;
        // Reject the hull of a thin, open edge chain that exploded into a giant
        // polygon enclosing mostly empty space.
        if (quadShare < hullShare * 0.84) break;
        const angles = interiorAngles(quad);
        if (angles.some((angle) => angle < 24 || angle > 156)) break;
        if (isFrameQuad(quad)) break;

        const evidence = candidateEvidence(quad, context.width, context.height, gray, otsuThreshold);
        if (!looksLikePaperPage(evidence)) break;

        const base = scoreQuad(quad, quadShare, context.width, context.height, target);
        const contrastFactor = 0.15 + 0.85 * Math.min(1, Math.max(0, evidence.contrast) / 45);
        const fillFactor = 0.78 + 0.22 * evidence.fill;
        const supportFactor = 0.8 + 0.2 * evidence.support;
        const score = base * contrastFactor * fillFactor * supportFactor;
        if (!best || score > best.score) best = { quad, area: quadShare, score };
        break;
      }
    } finally {
      approx?.delete();
      hull?.delete();
      contour?.delete();
    }
  }

  return best;
}

function contoursCandidate(
  cv: OpenCv,
  binary: CvMat,
  context: DetectContext,
  target: ScanTarget,
  minArea: number,
): Candidate | null {
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  try {
    // RETR_LIST, not RETR_EXTERNAL: the page outline is often nested inside a
    // larger background/table contour on a real desk, and the outer-only mode
    // would skip straight past it.
    cv.findContours(binary, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    return candidateFromContours(cv, contours, context, target, minArea);
  } finally {
    hierarchy.delete();
    contours.delete();
  }
}

/** Pass 1: Canny edges on one of the preprocessed luminance copies. */
function detectCannyPass(
  cv: OpenCv,
  context: DetectContext,
  target: ScanTarget,
  minArea: number,
  source: CvMat,
  low: number,
  high: number,
): Candidate | null {
  const edges = new cv.Mat();
  const closed = new cv.Mat();
  // Close proportionally to the image so the small gaps a faint or shadowed
  // paper edge leaves are bridged at any working resolution.
  const minDim = Math.min(context.width, context.height);
  const kernelSize = oddKernel(minDim * 0.006, 3, 9);
  const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(kernelSize, kernelSize));
  try {
    // Thresholds are high enough that sensor grain on a phone frame does not
    // turn into edge confetti, while the CLAHE/equalised copies still catch
    // faint paper edges in shadow or on a similar-tone desk.
    cv.Canny(source, edges, low, high, 3, false);
    cv.morphologyEx(edges, closed, cv.MORPH_CLOSE, kernel);
    return contoursCandidate(cv, closed, context, target, minArea);
  } finally {
    kernel.delete();
    closed.delete();
    edges.delete();
  }
}

/**
 * Pass 2: threshold the paper itself. Otsu isolates the bright sheet from a
 * darker desk even when no edge survives. This also handles a page that runs
 * off the frame, because its visible bright region touches the border as a
 * closed shape. Works on the plain or CLAHE-normalised luminance.
 */
function detectPaperPass(
  cv: OpenCv,
  context: DetectContext,
  target: ScanTarget,
  minArea: number,
  source: CvMat,
): Candidate | null {
  const mask = new cv.Mat();
  const closed = new cv.Mat();
  const opened = new cv.Mat();
  const minDim = Math.min(context.width, context.height);
  const closeSize = oddKernel(minDim * 0.02, 5, 31);
  const closeKernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(closeSize, closeSize));
  const openKernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3));
  try {
    cv.threshold(source, mask, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU);
    cv.morphologyEx(mask, closed, cv.MORPH_CLOSE, closeKernel);
    cv.morphologyEx(closed, opened, cv.MORPH_OPEN, openKernel);
    return contoursCandidate(cv, opened, context, target, minArea);
  } finally {
    openKernel.delete();
    closeKernel.delete();
    opened.delete();
    closed.delete();
    mask.delete();
  }
}

/**
 * Pass 3: local brightness. A large adaptive window marks pixels brighter than
 * their neighbourhood, catching a white page against a light wood or grey desk
 * where global thresholds see almost no difference.
 */
function detectLocalBrightPass(
  cv: OpenCv,
  context: DetectContext,
  target: ScanTarget,
  minArea: number,
): Candidate | null {
  const mask = new cv.Mat();
  const closed = new cv.Mat();
  const opened = new cv.Mat();
  const minDim = Math.min(context.width, context.height);
  const blockSize = oddKernel(minDim * 0.4, 25, Math.max(25, minDim - 1));
  const closeSize = oddKernel(minDim * 0.02, 5, 31);
  const closeKernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(closeSize, closeSize));
  const openKernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3));
  try {
    cv.adaptiveThreshold(
      context.blurred,
      mask,
      255,
      cv.ADAPTIVE_THRESH_GAUSSIAN_C,
      cv.THRESH_BINARY,
      blockSize,
      -6,
    );
    cv.morphologyEx(mask, closed, cv.MORPH_CLOSE, closeKernel);
    cv.morphologyEx(closed, opened, cv.MORPH_OPEN, openKernel);
    return contoursCandidate(cv, opened, context, target, minArea);
  } finally {
    openKernel.delete();
    closeKernel.delete();
    opened.delete();
    closed.delete();
    mask.delete();
  }
}

/* ───────────────────────────── Request handlers ───────────────────────────── */

/** Nothing found: keep the whole photo, without nagging about corners. */
function fallbackDetect(): DetectResult {
  return { quad: insetQuad(0), detected: false, confidence: 0 };
}

function toDetectResult(candidate: Candidate): DetectResult {
  return {
    quad: candidate.quad,
    detected: true,
    confidence: Math.min(1, Math.max(0, candidate.area)),
  };
}

async function handleDetect(id: number, payload: DetectPayload): Promise<DetectResult> {
  report(id, 6, "Preparing photo…");
  const canvas = await decodeToCanvas(
    payload.input,
    payload.inputType,
    payload.width,
    payload.height,
    DETECT_MAX_EDGE,
  );
  const source = readPixels(canvas);

  report(id, 16, "Loading edge detection…");
  let cv: OpenCv;
  try {
    cv = await loadOpenCv();
  } catch {
    return fallbackDetect();
  }

  report(id, 58, "Looking for the page outline…");
  let context: DetectContext | null = null;
  try {
    // Live viewfinder frames run a trimmed, faster pass set (plain + CLAHE
    // edges and the local-brightness mask); full photos keep every pass so
    // detection accuracy is never traded away for a single saved page.
    const live = payload.live === true;
    context = createDetectContext(cv, source, !live);
    const target = payload.target;
    const minArea = SCAN_MIN_QUAD_AREA[target];

    // Every pass looks at a different cue: plain, CLAHE and equalised Canny
    // edges, global Otsu on plain and CLAHE luminance, and a local-brightness
    // mask. All candidates are compared against the real pixels before picking
    // one, so a single noisy pass can never lock in a wrong crop.
    const candidates: Array<Candidate | null> = live
      ? [
          detectCannyPass(cv, context, target, minArea, context.blurred, 50, 150),
          detectCannyPass(cv, context, target, minArea, context.claheBlur, 40, 120),
          detectLocalBrightPass(cv, context, target, minArea),
        ]
      : [
          detectCannyPass(cv, context, target, minArea, context.blurred, 50, 150),
          detectCannyPass(cv, context, target, minArea, context.claheBlur, 40, 120),
          detectCannyPass(cv, context, target, minArea, context.equalizedBlur, 40, 120),
          detectPaperPass(cv, context, target, minArea, context.blurred),
          detectPaperPass(cv, context, target, minArea, context.claheBlur),
          detectLocalBrightPass(cv, context, target, minArea),
        ];
    let best: Candidate | null = null;
    for (const candidate of candidates) {
      if (candidate && (!best || candidate.score > best.score)) best = candidate;
    }
    if (best) return toDetectResult(best);
    return fallbackDetect();
  } catch {
    return fallbackDetect();
  } finally {
    if (context) disposeDetectContext(context);
  }
}

async function handleRender(id: number, payload: RenderPayload): Promise<RenderResult> {
  report(id, 5, "Opening photo…");
  const canvas = await decodeToCanvas(payload.input, payload.inputType, payload.width, payload.height);
  const source = readPixels(canvas);

  report(id, 16, "Straightening the page…");
  const corners = quadToPixels(payload.quad, source.width, source.height);
  const rectified = warpToRect(source, corners, { maxEdge: payload.maxEdge ?? SCAN_PAGE_EDGE });
  const rectifiedWidth = rectified.width;
  const rectifiedHeight = rectified.height;

  report(id, 62, "Enhancing the page…");
  applyScanFilter(rectified, payload.filter, payload.adjust);

  report(id, 82, "Encoding the page…");
  const rotation = (((Math.round((payload.rotation ?? 0) / 90) * 90) % 360) + 360) % 360;
  const swapped = rotation === 90 || rotation === 270;
  const width = swapped ? rectifiedHeight : rectifiedWidth;
  const height = swapped ? rectifiedWidth : rectifiedHeight;

  const output = new OffscreenCanvas(width, height);
  const ctx = output.getContext("2d");
  if (!ctx) throw new Error("Your browser does not support the canvas features needed for scanning.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  if (rotation === 0) {
    const frame = new ImageData(rectifiedWidth, rectifiedHeight);
    frame.data.set(rectified.data);
    ctx.putImageData(frame, 0, 0);
  } else {
    const layer = new OffscreenCanvas(rectifiedWidth, rectifiedHeight);
    const layerCtx = layer.getContext("2d");
    if (!layerCtx) throw new Error("Your browser does not support the canvas features needed for scanning.");
    const frame = new ImageData(rectifiedWidth, rectifiedHeight);
    frame.data.set(rectified.data);
    layerCtx.putImageData(frame, 0, 0);
    ctx.translate(width / 2, height / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(layer, -rectifiedWidth / 2, -rectifiedHeight / 2);
  }

  const format: OutputFormat = payload.output.format;
  const mime = FORMAT_MIME[format];
  const quality =
    format === "png" ? undefined : Math.min(1, Math.max(0.1, payload.output.quality ?? 0.95));
  let blob: Blob;
  try {
    blob = await output.convertToBlob({ type: mime, quality });
  } catch {
    throw new Error("The scanned page could not be encoded. Try a smaller page or a different format.");
  }
  if (blob.type !== mime) {
    throw new Error(`Your browser cannot create ${FORMAT_LABEL[format]} files. Please choose a different format.`);
  }

  const buffer = await blob.arrayBuffer();
  report(id, 99, "Page ready");
  return {
    buffer,
    width,
    height,
    mime,
    format,
    size: blob.size,
    rectifiedWidth,
    rectifiedHeight,
  };
}

/* ───────────────────────────── Message handling ───────────────────────────── */

let queue: Promise<void> = Promise.resolve();

scope.addEventListener("message", (event: MessageEvent<ScannerWorkerRequest>) => {
  const request = event.data;
  if (!request || !request.id) return;

  queue = queue.then(async () => {
    try {
      if (request.type === "detect") {
        const result = await handleDetect(request.id, request.payload);
        const message: ScannerWorkerResponse = { id: request.id, type: "detected", result };
        scope.postMessage(message);
        report(request.id, 100);
        return;
      }
      const result = await handleRender(request.id, request.payload);
      const message: ScannerWorkerResponse = { id: request.id, type: "rendered", result };
      scope.postMessage(message, [result.buffer]);
    } catch (error) {
      const message: ScannerWorkerResponse = {
        id: request.id,
        type: "error",
        code: "scanner-error",
        message: friendly(error, "This photo could not be scanned. Please try again with another image."),
      };
      scope.postMessage(message);
    }
  });
});
