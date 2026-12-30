/// <reference lib="webworker" />
/**
 * Image processing worker.
 *
 * All heavy pixel work happens here so the interface never freezes:
 * decoding, rotation/flips, cropping, signature background cleanup,
 * colour adjustments, resizing, flattening transparency and compression
 * (including searching for the best quality that fits a target byte size).
 */
import { formatBytes } from "../lib/format";
import {
  clampNumber,
  cropToPixels,
  normalizeAngle,
  resolveTargetSize,
  rotatedBounds,
} from "../lib/image/math";
import {
  FORMAT_LABEL,
  FORMAT_MIME,
  type Adjustments,
  type CleanOptions,
  type CropArea,
  type ImageOpPayload,
  type ImageOpResult,
  type ImageWorkerRequest,
  type ImageWorkerResponse,
  type OutputFormat,
} from "../lib/image/types";

const scope = self as unknown as DedicatedWorkerGlobalScope;

type Ctx2D = OffscreenCanvasRenderingContext2D;

/* ───────────────────────────── Canvas helpers ───────────────────────────── */

function makeCanvas(width: number, height: number): OffscreenCanvas {
  return new OffscreenCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
}

function get2d(canvas: OffscreenCanvas): Ctx2D {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Your browser does not support the canvas features needed for image processing.");
  }
  return ctx;
}

function setHighQuality(ctx: Ctx2D): void {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
}

function parseHexColor(hex?: string | null): [number, number, number] {
  if (!hex) return [255, 255, 255];
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return [255, 255, 255];
  let value = match[1];
  if (value.length === 3) {
    value = value
      .split("")
      .map((character) => character + character)
      .join("");
  }
  const numeric = parseInt(value, 16);
  return [(numeric >> 16) & 255, (numeric >> 8) & 255, numeric & 255];
}

/* ───────────────────────────── Decode & orientation ───────────────────────────── */

async function decodeImage(input: ArrayBuffer, inputType: string): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(new Blob([input], { type: inputType }));
  } catch {
    throw new Error(
      "This image could not be opened. It may be damaged or use a variation of the format your browser cannot decode.",
    );
  }
}

function orientImage(bitmap: ImageBitmap, rotateDeg = 0, flipH = false, flipV = false): OffscreenCanvas {
  const degrees = normalizeAngle(Number.isFinite(rotateDeg) ? rotateDeg : 0);
  const bounds = rotatedBounds(bitmap.width, bitmap.height, degrees);
  const canvas = makeCanvas(bounds.width, bounds.height);
  const ctx = get2d(canvas);
  const radians = (degrees * Math.PI) / 180;

  ctx.translate(bounds.width / 2, bounds.height / 2);
  // Flips are applied in display space, so they wrap the rotation.
  if (flipH) ctx.scale(-1, 1);
  if (flipV) ctx.scale(1, -1);
  ctx.rotate(radians);
  setHighQuality(ctx);
  ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2, bitmap.width, bitmap.height);
  return canvas;
}

/* ───────────────────────────── Resize & crop ───────────────────────────── */

function resizeCanvas(source: OffscreenCanvas, width: number, height: number): OffscreenCanvas {
  const targetWidth = Math.max(1, Math.round(width));
  const targetHeight = Math.max(1, Math.round(height));
  if (source.width === targetWidth && source.height === targetHeight) return source;

  let current = source;
  let currentWidth = source.width;
  let currentHeight = source.height;

  // Step down by halves for large reductions — much cleaner than one big jump.
  while (currentWidth >= targetWidth * 2 && currentHeight >= targetHeight * 2) {
    const nextWidth = Math.max(targetWidth, Math.round(currentWidth / 2));
    const nextHeight = Math.max(targetHeight, Math.round(currentHeight / 2));
    const step = makeCanvas(nextWidth, nextHeight);
    const ctx = get2d(step);
    setHighQuality(ctx);
    ctx.drawImage(current, 0, 0, nextWidth, nextHeight);
    current = step;
    currentWidth = nextWidth;
    currentHeight = nextHeight;
  }

  const out = makeCanvas(targetWidth, targetHeight);
  const ctx = get2d(out);
  setHighQuality(ctx);
  ctx.drawImage(current, 0, 0, targetWidth, targetHeight);
  return out;
}

function cropCanvas(source: OffscreenCanvas, crop: CropArea): OffscreenCanvas {
  const rect = cropToPixels(source.width, source.height, crop);
  const out = makeCanvas(rect.width, rect.height);
  const ctx = get2d(out);
  ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
  return out;
}

function flattenCanvas(source: OffscreenCanvas, colorHex?: string | null): OffscreenCanvas {
  const [r, g, b] = parseHexColor(colorHex);
  const out = makeCanvas(source.width, source.height);
  const ctx = get2d(out);
  ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(source, 0, 0);
  return out;
}

/* ───────────────────────────── Colour adjustments ───────────────────────────── */

function adjustPixels(canvas: OffscreenCanvas, adjust: Adjustments): void {
  const brightness = clampNumber(adjust.brightness ?? 0, -100, 100) * 1.275;
  const contrast = 1 + clampNumber(adjust.contrast ?? 0, -100, 100) / 100;
  const saturation = 1 + clampNumber(adjust.saturation ?? 0, -100, 100) / 100;
  if (!brightness && contrast === 1 && saturation === 1) return;

  const ctx = get2d(canvas);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    if (brightness) {
      r += brightness;
      g += brightness;
      b += brightness;
    }
    if (contrast !== 1) {
      r = (r - 128) * contrast + 128;
      g = (g - 128) * contrast + 128;
      b = (b - 128) * contrast + 128;
    }
    if (saturation !== 1) {
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      r = luma + (r - luma) * saturation;
      g = luma + (g - luma) * saturation;
      b = luma + (b - luma) * saturation;
    }

    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
  }

  ctx.putImageData(image, 0, 0);
}

function sharpenCanvas(canvas: OffscreenCanvas, amount: number): void {
  const strength = clampNumber(amount, 0, 100) / 200; // 0 … 0.5
  if (strength <= 0) return;

  const width = canvas.width;
  const height = canvas.height;
  const ctx = get2d(canvas);
  const source = ctx.getImageData(0, 0, width, height);
  const output = new ImageData(new Uint8ClampedArray(source.data), width, height);
  const src = source.data;
  const dst = output.data;

  for (let y = 0; y < height; y += 1) {
    const yUp = y > 0 ? y - 1 : y;
    const yDown = y < height - 1 ? y + 1 : y;
    for (let x = 0; x < width; x += 1) {
      const xLeft = x > 0 ? x - 1 : x;
      const xRight = x < width - 1 ? x + 1 : x;
      const i = (y * width + x) * 4;
      const iUp = (yUp * width + x) * 4;
      const iDown = (yDown * width + x) * 4;
      const iLeft = (y * width + xLeft) * 4;
      const iRight = (y * width + xRight) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const center = src[i + channel];
        dst[i + channel] =
          center +
          strength * (4 * center - src[iUp + channel] - src[iDown + channel] - src[iLeft + channel] - src[iRight + channel]);
      }
    }
  }

  ctx.putImageData(output, 0, 0);
}

/* ───────────────────────────── Signature background cleanup ───────────────────────────── */

function percentileFromHistogram(histogram: Float64Array, total: number, fraction: number): number {
  const target = total * fraction;
  let sum = 0;
  for (let value = 0; value < 256; value += 1) {
    sum += histogram[value];
    if (sum >= target) return value;
  }
  return 255;
}

/**
 * Removes the paper background around dark ink.
 *
 * Thresholds are derived from the image itself (its paper and ink luminance
 * percentiles), so the same settings behave sensibly on bright and dim scans.
 * Output is either transparent ink or ink composited onto pure white.
 */
function cleanCanvas(canvas: OffscreenCanvas, clean: CleanOptions, adjust?: Adjustments | null): OffscreenCanvas {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = get2d(canvas);
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;

  const histogram = new Float64Array(256);
  let opaquePixels = 0;
  for (let i = 0; i < data.length; i += 4) {
    // Already-transparent pixels say nothing about the paper tone.
    if (data[i + 3] < 16) continue;
    const luma = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    histogram[luma] += 1;
    opaquePixels += 1;
  }

  const paper = opaquePixels < 32 ? 255 : Math.max(120, percentileFromHistogram(histogram, opaquePixels, 0.85));
  const ink = opaquePixels < 32 ? 0 : Math.min(paper - 40, percentileFromHistogram(histogram, opaquePixels, 0.02));
  const strength = clampNumber(clean.strength, 0, 100) / 100;
  const cut = clampNumber(paper - strength * 80, ink + 20, 255);
  const inkCut = Math.max(0, cut - (35 + strength * 55));
  const range = Math.max(1, cut - inkCut);

  const brightness = clampNumber(adjust?.brightness ?? 0, -100, 100) * 1.275;
  const contrast = 1 + clampNumber(adjust?.contrast ?? 0, -100, 100) / 100;
  const saturation = 1 + clampNumber(adjust?.saturation ?? 0, -100, 100) / 100;
  const whiteMode = clean.mode === "white";

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const sourceAlpha = data[i + 3] / 255;

      // Pixels that are already transparent stay background in both modes.
      if (sourceAlpha < 0.06) {
        if (whiteMode) {
          data[i] = 255;
          data[i + 1] = 255;
          data[i + 2] = 255;
          data[i + 3] = 255;
        } else {
          data[i] = 0;
          data[i + 1] = 0;
          data[i + 2] = 0;
          data[i + 3] = 0;
        }
        continue;
      }

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;

      const raw = (cut - luma) / range;
      const t = raw <= 0 ? 0 : raw >= 1 ? 1 : raw;
      const alpha = t * t * (3 - 2 * t) * sourceAlpha;

      if (clean.autoCrop && t > 0.15) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }

      let rr = r;
      let gg = g;
      let bb = b;

      if (brightness) {
        rr += brightness;
        gg += brightness;
        bb += brightness;
      }
      if (contrast !== 1) {
        rr = (rr - 128) * contrast + 128;
        gg = (gg - 128) * contrast + 128;
        bb = (bb - 128) * contrast + 128;
      }
      if (saturation !== 1) {
        const luma2 = 0.299 * rr + 0.587 * gg + 0.114 * bb;
        rr = luma2 + (rr - luma2) * saturation;
        gg = luma2 + (gg - luma2) * saturation;
        bb = luma2 + (bb - luma2) * saturation;
      }

      // Keep the ink crisp: mid-tone pixels that survive become a little darker.
      const darken = 1 - 0.25 * strength * alpha;
      rr *= darken;
      gg *= darken;
      bb *= darken;

      if (whiteMode) {
        data[i] = 255 * (1 - alpha) + rr * alpha;
        data[i + 1] = 255 * (1 - alpha) + gg * alpha;
        data[i + 2] = 255 * (1 - alpha) + bb * alpha;
        data[i + 3] = 255;
      } else {
        data[i] = rr;
        data[i + 1] = gg;
        data[i + 2] = bb;
        data[i + 3] = Math.round(alpha * 255);
      }
    }
  }

  ctx.putImageData(image, 0, 0);

  if (clean.autoCrop && maxX > minX && maxY > minY && maxX - minX > 2 && maxY - minY > 2) {
    const boxWidth = maxX - minX + 1;
    const boxHeight = maxY - minY + 1;
    const pad = Math.max(6, Math.round(Math.max(boxWidth, boxHeight) * 0.05));
    const x0 = Math.max(0, minX - pad);
    const y0 = Math.max(0, minY - pad);
    const x1 = Math.min(width, maxX + 1 + pad);
    const y1 = Math.min(height, maxY + 1 + pad);
    return cropCanvas(canvas, {
      x: x0 / width,
      y: y0 / height,
      width: (x1 - x0) / width,
      height: (y1 - y0) / height,
    });
  }

  return canvas;
}

/* ───────────────────────────── Base pipeline ───────────────────────────── */

function prepareBase(bitmap: ImageBitmap, payload: ImageOpPayload): OffscreenCanvas {
  let canvas = orientImage(bitmap, payload.rotate ?? 0, Boolean(payload.flipH), Boolean(payload.flipV));

  if (payload.clean) {
    canvas = cleanCanvas(canvas, payload.clean, payload.adjust);
  } else {
    if (payload.adjust) {
      adjustPixels(canvas, payload.adjust);
      if ((payload.adjust.sharpness ?? 0) > 0) sharpenCanvas(canvas, payload.adjust.sharpness ?? 0);
    }
    if (payload.crop) canvas = cropCanvas(canvas, payload.crop);
  }

  if (payload.clean && payload.crop) canvas = cropCanvas(canvas, payload.crop);

  const target = resolveTargetSize(canvas.width, canvas.height, {
    resize: payload.resize,
    maxWidth: payload.maxWidth,
    maxHeight: payload.maxHeight,
  });
  canvas = resizeCanvas(canvas, target.width, target.height);

  const format = payload.output.format;
  if (format === "jpeg" || payload.background) {
    canvas = flattenCanvas(canvas, payload.background ?? "#ffffff");
  }
  return canvas;
}

/* ───────────────────────────── Encoding ───────────────────────────── */

async function encodeCanvas(canvas: OffscreenCanvas, format: OutputFormat, quality: number): Promise<Blob> {
  const mime = FORMAT_MIME[format];
  const normalizedQuality = format === "png" ? undefined : clampNumber(quality, 0.01, 1);
  let blob: Blob;
  try {
    blob = await canvas.convertToBlob({ type: mime, quality: normalizedQuality });
  } catch {
    throw new Error("The processed image could not be encoded. Try a smaller output size or a different format.");
  }
  if (blob.type !== mime) {
    throw new Error(
      `Your browser cannot create ${FORMAT_LABEL[format]} files. Please choose a different output format.`,
    );
  }
  return blob;
}

interface TargetSearchResult {
  blob: Blob;
  width: number;
  height: number;
  quality: number;
  scale: number;
  targetMet: boolean;
  degraded: boolean;
  warnings: string[];
}

const MIN_SCALE = 0.15;

async function encodeWithTarget(
  base: OffscreenCanvas,
  format: OutputFormat,
  targetBytes: number,
  report: (value: number) => void,
): Promise<TargetSearchResult> {
  const warnings: string[] = [];
  const minQuality = 0.05;
  const maxQuality = 0.95;
  let encodes = 0;
  const tick = () => {
    encodes += 1;
    report(Math.min(95, 22 + encodes * 7));
  };

  const scaledCanvas = (scale: number) =>
    scale === 1
      ? base
      : resizeCanvas(base, Math.max(1, Math.round(base.width * scale)), Math.max(1, Math.round(base.height * scale)));

  if (format === "png") {
    // PNG has no quality setting: approach the target by reducing dimensions.
    let scale = 1;
    let blob: Blob | null = null;
    let finalCanvas = base;
    for (let attempt = 0; attempt < 14; attempt += 1) {
      finalCanvas = scaledCanvas(scale);
      blob = await encodeCanvas(finalCanvas, "png", 1);
      tick();
      if (blob.size <= targetBytes) break;
      if (scale <= MIN_SCALE + 0.001) break;
      const ratio = Math.sqrt(targetBytes / blob.size);
      const jump = Math.min(0.9, Math.max(0.3, ratio * 0.97));
      scale = Math.max(MIN_SCALE, scale * jump);
    }
    const targetMet = Boolean(blob && blob.size <= targetBytes);
    if (scale < 0.999) {
      warnings.push(
        `PNG is a lossless format, so the image was scaled down to ${Math.round(scale * 100)}% of its ${base.width} × ${base.height} px size to approach the target.`,
      );
    }
    if (!targetMet) {
      warnings.push(
        `The smallest PNG this tool could produce was ${formatBytes(blob?.size ?? 0)}. Try JPG or WebP for a much smaller file.`,
      );
    }
    return {
      blob: blob as Blob,
      width: finalCanvas.width,
      height: finalCanvas.height,
      quality: 1,
      scale,
      targetMet,
      degraded: scale < 0.7 || !targetMet,
      warnings,
    };
  }

  // JPG / WebP: for each resolution, binary-search the highest quality that fits.
  let scale = 1;
  let bestBlob: Blob | null = null;
  let bestQuality = maxQuality;
  let bestWidth = base.width;
  let bestHeight = base.height;
  let targetMet = false;

  for (let scaleAttempt = 0; scaleAttempt < 8; scaleAttempt += 1) {
    const canvas = scaledCanvas(scale);

    const top = await encodeCanvas(canvas, format, maxQuality);
    tick();
    if (top.size <= targetBytes) {
      bestBlob = top;
      bestQuality = maxQuality;
      bestWidth = canvas.width;
      bestHeight = canvas.height;
      targetMet = true;
      break;
    }

    const floor = await encodeCanvas(canvas, format, minQuality);
    tick();
    let smallest = floor.size <= top.size ? floor : top;
    let smallestQuality = floor.size <= top.size ? minQuality : maxQuality;

    if (floor.size <= targetBytes) {
      let lo = minQuality;
      let hi = maxQuality;
      let bestAtScale: Blob = floor;
      let bestQualityAtScale = minQuality;
      for (let step = 0; step < 7; step += 1) {
        const mid = (lo + hi) / 2;
        const candidate = await encodeCanvas(canvas, format, mid);
        tick();
        if (candidate.size <= targetBytes) {
          bestAtScale = candidate;
          bestQualityAtScale = mid;
          lo = mid;
        } else {
          hi = mid;
        }
      }
      bestBlob = bestAtScale;
      bestQuality = bestQualityAtScale;
      bestWidth = canvas.width;
      bestHeight = canvas.height;
      targetMet = true;
      break;
    }

    // Even the lowest quality is too big: reduce resolution and try again.
    const ratio = Math.sqrt(targetBytes / smallest.size);
    const nextScale = Math.max(MIN_SCALE, scale * Math.min(0.82, Math.max(0.3, ratio * 0.95)));
    if (nextScale >= scale - 0.002 || scale <= MIN_SCALE + 0.001) {
      bestBlob = smallest;
      bestQuality = smallestQuality;
      bestWidth = canvas.width;
      bestHeight = canvas.height;
      targetMet = false;
      break;
    }
    scale = nextScale;
  }

  if (!bestBlob) {
    throw new Error("The image could not be compressed. Please try again.");
  }

  const finalQuality = bestQuality;
  const scaled = scale < 0.995;
  if (scaled) {
    warnings.push(
      `The image was scaled down to ${Math.round(scale * 100)}% (${bestWidth} × ${bestHeight} px) to get closer to the target size.`,
    );
  }
  if (!targetMet) {
    warnings.push(
      `The target size could not be reached. The smallest result this tool could produce is ${formatBytes(bestBlob.size)}. Try a smaller image or a stronger format such as WebP.`,
    );
  }
  const degraded = !targetMet || finalQuality < 0.45 || scale < 0.75;
  if (targetMet && degraded) {
    warnings.push(
      "Reaching the target required a large drop in quality or resolution. Check the preview carefully before downloading.",
    );
  }

  return {
    blob: bestBlob,
    width: bestWidth,
    height: bestHeight,
    quality: finalQuality,
    scale,
    targetMet,
    degraded,
    warnings,
  };
}

/* ───────────────────────────── Message handling ───────────────────────────── */

async function handleProcess(id: number, payload: ImageOpPayload): Promise<void> {
  const report = (value: number) => {
    const message: ImageWorkerResponse = { id, type: "progress", value };
    scope.postMessage(message);
  };

  report(4);
  const bitmap = await decodeImage(payload.input, payload.inputType);
  const originalWidth = bitmap.width;
  const originalHeight = bitmap.height;
  report(12);

  let base: OffscreenCanvas;
  try {
    base = prepareBase(bitmap, payload);
  } finally {
    bitmap.close();
  }
  report(24);

  const preparedWidth = base.width;
  const preparedHeight = base.height;
  const format = payload.output.format;
  let blob: Blob;
  let width = base.width;
  let height = base.height;
  let quality = format === "png" ? 1 : clampNumber(payload.output.quality ?? 0.9, 0.1, 1);
  let scale = 1;
  let targetMet = true;
  let degraded = false;
  let warnings: string[] = [];

  if (payload.targetBytes && payload.targetBytes > 0) {
    const result = await encodeWithTarget(base, format, payload.targetBytes, (value) =>
      report(Math.max(24, Math.min(96, value))),
    );
    blob = result.blob;
    width = result.width;
    height = result.height;
    quality = result.quality;
    scale = result.scale;
    targetMet = result.targetMet;
    degraded = result.degraded;
    warnings = result.warnings;
  } else {
    blob = await encodeCanvas(base, format, quality);
  }

  report(97);
  const buffer = await blob.arrayBuffer();
  const result: ImageOpResult = {
    buffer,
    mime: blob.type,
    format,
    size: blob.size,
    width,
    height,
    preparedWidth,
    preparedHeight,
    originalWidth,
    originalHeight,
    quality,
    scale,
    targetMet,
    degraded,
    warnings,
  };
  const message: ImageWorkerResponse = { id, type: "done", result };
  scope.postMessage(message, [buffer]);
  report(100);
}

// Requests run strictly one after another so progress messages stay meaningful
// and only one full-resolution canvas is alive at a time.
let queue: Promise<void> = Promise.resolve();

scope.addEventListener("message", (event: MessageEvent<ImageWorkerRequest>) => {
  const request = event.data;
  if (!request || request.type !== "process") return;

  queue = queue.then(() =>
    handleProcess(request.id, request.payload).catch((error: unknown) => {
      const message: ImageWorkerResponse = {
        id: request.id,
        type: "error",
        code: "process-error",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Something went wrong while processing this image. Please try again.",
      };
      scope.postMessage(message);
    }),
  );
});
