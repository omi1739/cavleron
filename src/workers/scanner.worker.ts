/// <reference lib="webworker" />
/**
 * Document scanner worker.
 *
 * - `detect`: finds the page outline with OpenCV.js (loaded on demand from
 *   /vendor/opencv.js and only when a scan starts). Falls back to a best-guess
 *   outline — never silently crops — when no clear page edges are found.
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
import { scaleToMaxEdge, warpToRect, type RgbaImage } from "../lib/scanner/warp";

const scope = self as unknown as DedicatedWorkerGlobalScope;

type OpenCv = typeof OpenCvModule;

function report(id: number, value: number, label?: string): void {
  const message: ScannerWorkerResponse = { id, type: "progress", value, label };
  scope.postMessage(message);
}

function friendly(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

/* ───────────────────────────── Decoding ───────────────────────────── */

async function decodeToCanvas(input: ArrayBuffer, inputType: string, width?: number, height?: number): Promise<OffscreenCanvas> {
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
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser does not support the canvas features needed for scanning.");
    ctx.drawImage(bitmap, 0, 0);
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

const FALLBACK_INSET: Record<ScanTarget, number> = {
  document: 0.05,
  book: 0.06,
  receipt: 0.08,
  card: 0.08,
};

interface Candidate {
  quad: ReturnType<typeof insetQuad>;
  area: number;
}

type CvMat = InstanceType<OpenCv["Mat"]>;

type DetectStrategy = "edges" | "adaptive";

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
function scoreQuad(
  quad: ReturnType<typeof insetQuad>,
  share: number,
  width: number,
  height: number,
  target: ScanTarget,
): number {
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

function detectCandidate(
  cv: OpenCv,
  image: RgbaImage,
  target: ScanTarget,
  strategy: DetectStrategy = "edges",
): Candidate | null {
  const imageData = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
  const src = cv.matFromImageData(imageData);
  const gray = new cv.Mat();
  const blurred = new cv.Mat();
  const edges: CvMat = new cv.Mat();
  const kernel = cv.Mat.ones(3, 3, cv.CV_8UC1);
  const dilated = new cv.Mat();
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();

  try {
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT);

    if (strategy === "adaptive") {
      // Follows local contrast instead of global thresholds — the pass that
      // finds a page in uneven light, where any Canny threshold finds nothing.
      cv.adaptiveThreshold(blurred, edges, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, 15, 6);
    } else {
      // Two Canny passes: the photo as taken (the pass that has always run
      // here), and a contrast-normalised copy, so a dim or backlit shot still
      // produces edges worth following.
      cv.Canny(blurred, edges, 40, 130, 3, false);
      const equalized = new cv.Mat();
      const equalizedBlur = new cv.Mat();
      const edgesEqualized = new cv.Mat();
      try {
        cv.equalizeHist(gray, equalized);
        cv.GaussianBlur(equalized, equalizedBlur, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT);
        cv.Canny(equalizedBlur, edgesEqualized, 40, 130, 3, false);
        cv.bitwise_or(edges, edgesEqualized, edges);
      } finally {
        equalized.delete();
        equalizedBlur.delete();
        edgesEqualized.delete();
      }
    }

    cv.dilate(edges, dilated, kernel);
    cv.findContours(dilated, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);

    const imageArea = image.width * image.height;
    const minArea = SCAN_MIN_QUAD_AREA[target];
    // Contours may sit slightly inside the true page edge, so filter a touch lower.
    const minShare = minArea * 0.9;
    let best: Candidate | null = null;
    let bestScore = -1;

    for (let index = 0; index < contours.size(); index += 1) {
      const contour = contours.get(index);
      try {
        const area = cv.contourArea(contour, false);
        const share = area / imageArea;
        if (share < minShare || share > 0.999) continue;

        const perimeter = cv.arcLength(contour, true);
        if (!Number.isFinite(perimeter) || perimeter <= 0) continue;

        for (const tolerance of [0.02, 0.03, 0.045]) {
          const approx = new cv.Mat();
          try {
            cv.approxPolyDP(contour, approx, tolerance * perimeter, true);
            if (approx.rows !== 4) continue;

            const points: Point[] = [];
            for (let i = 0; i < 4; i += 1) {
              points.push(
                clampPoint({
                  x: approx.data32S[i * 2] / image.width,
                  y: approx.data32S[i * 2 + 1] / image.height,
                }),
              );
            }
            const quad = orderQuad(points);
            if (!quad || !isUsableQuad(quad, minArea)) continue;
            const quadShare = quadArea(quad);
            const score = scoreQuad(quad, quadShare, image.width, image.height, target);
            if (score > bestScore) {
              bestScore = score;
              best = { quad, area: quadShare };
            }
            break;
          } finally {
            approx.delete();
          }
        }
      } finally {
        contour.delete();
      }
    }

    return best;
  } finally {
    src.delete();
    gray.delete();
    blurred.delete();
    edges.delete();
    kernel.delete();
    dilated.delete();
    hierarchy.delete();
    contours.delete();
  }
}

/* ───────────────────────────── Request handlers ───────────────────────────── */

function fallbackDetect(target: ScanTarget, warning: string): DetectResult {
  return { quad: insetQuad(FALLBACK_INSET[target]), detected: false, confidence: 0, warning };
}

const NO_OUTLINE_WARNING =
  "No clear page outline was found, so a best-guess outline was placed. Drag the four corners to match your page.";

async function handleDetect(id: number, payload: DetectPayload): Promise<DetectResult> {
  report(id, 6, "Preparing photo…");
  const canvas = await decodeToCanvas(payload.input, payload.inputType, payload.width, payload.height);
  const source = scaleToMaxEdge(readPixels(canvas), DETECT_MAX_EDGE);

  report(id, 16, "Loading edge detection…");
  let cv: OpenCv;
  try {
    cv = await loadOpenCv();
  } catch {
    return fallbackDetect(
      payload.target,
      "Edge detection could not start on this device, so a best-guess outline was placed. Drag the four corners to match your page.",
    );
  }

  report(id, 58, "Looking for the page outline…");
  try {
    // Three chances, cheapest first: global edges, local contrast, then a
    // whole-frame search with the much smaller minimum size — so a page that is
    // dim, unevenly lit, small or off-centre still gets a real outline instead
    // of a best-guess inset the user has to drag by hand.
    let candidate = detectCandidate(cv, source, payload.target);
    if (!candidate) candidate = detectCandidate(cv, source, payload.target, "adaptive");
    if (!candidate && payload.target !== "card") candidate = detectCandidate(cv, source, "card");
    if (!candidate) return fallbackDetect(payload.target, NO_OUTLINE_WARNING);
    return {
      quad: candidate.quad,
      detected: true,
      confidence: Math.min(1, Math.max(0, candidate.area)),
    };
  } catch {
    return fallbackDetect(payload.target, NO_OUTLINE_WARNING);
  }
}

async function handleRender(id: number, payload: RenderPayload): Promise<RenderResult> {
  report(id, 5, "Opening photo…");
  const canvas = await decodeToCanvas(payload.input, payload.inputType);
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
    format === "png" ? undefined : Math.min(1, Math.max(0.1, payload.output.quality ?? 0.92));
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
