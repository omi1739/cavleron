/**
 * Canvas-independent pixel work for the document scanner: perspective
 * correction (backward-mapped bilinear warp) and clean resizing.
 *
 * Everything here works on plain RGBA buffers, so it can run inside the
 * scanner worker and is covered by unit tests without a browser.
 */
import { outputSizeForQuad, rectToSourceHomography, type Point } from "./math";

export interface RgbaImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export type Rgb = [number, number, number];

export const MAX_WARP_DIMENSION = 6000;

export function createImage(width: number, height: number, fill: Rgb = [255, 255, 255]): RgbaImage {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = fill[0];
    data[i + 1] = fill[1];
    data[i + 2] = fill[2];
    data[i + 3] = 255;
  }
  return { data, width: w, height: h };
}

/** Bilinear sample of the source at (sx, sy); pixels outside the image use the fill colour. */
function sampleBilinear(
  source: RgbaImage,
  sx: number,
  sy: number,
  fill: Rgb,
  out: Uint8ClampedArray,
  offset: number,
): void {
  const { width, height, data } = source;
  if (!(sx > -1) || !(sy > -1) || sx > width || sy > height) {
    out[offset] = fill[0];
    out[offset + 1] = fill[1];
    out[offset + 2] = fill[2];
    out[offset + 3] = 255;
    return;
  }

  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const fx = sx - x0;
  const fy = sy - y0;
  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;

  const x1 = x0 + 1;
  const y1 = y0 + 1;
  const inX0 = x0 >= 0 && x0 < width;
  const inX1 = x1 >= 0 && x1 < width;
  const inY0 = y0 >= 0 && y0 < height;
  const inY1 = y1 >= 0 && y1 < height;
  const i00 = inX0 && inY0 ? (y0 * width + x0) * 4 : -1;
  const i10 = inX1 && inY0 ? (y0 * width + x1) * 4 : -1;
  const i01 = inX0 && inY1 ? (y1 * width + x0) * 4 : -1;
  const i11 = inX1 && inY1 ? (y1 * width + x1) * 4 : -1;

  let red = 0;
  let green = 0;
  let blue = 0;
  let missing = 0;

  if (i00 >= 0) {
    red += data[i00] * w00;
    green += data[i00 + 1] * w00;
    blue += data[i00 + 2] * w00;
  } else missing += w00;
  if (i10 >= 0) {
    red += data[i10] * w10;
    green += data[i10 + 1] * w10;
    blue += data[i10 + 2] * w10;
  } else missing += w10;
  if (i01 >= 0) {
    red += data[i01] * w01;
    green += data[i01 + 1] * w01;
    blue += data[i01 + 2] * w01;
  } else missing += w01;
  if (i11 >= 0) {
    red += data[i11] * w11;
    green += data[i11 + 1] * w11;
    blue += data[i11 + 2] * w11;
  } else missing += w11;

  out[offset] = red + fill[0] * missing;
  out[offset + 1] = green + fill[1] * missing;
  out[offset + 2] = blue + fill[2] * missing;
  out[offset + 3] = 255;
}

/**
 * Flatten the quad (in source pixel coordinates) onto an upright rectangle.
 * The longest side wins, so the document is never squashed.
 */
export function warpToRect(
  source: RgbaImage,
  corners: Point[],
  options: { maxEdge?: number | null; fill?: Rgb } = {},
): RgbaImage {
  const fill = options.fill ?? [255, 255, 255];
  const natural = outputSizeForQuad(corners);
  let width = Math.min(MAX_WARP_DIMENSION, natural.width);
  let height = Math.min(MAX_WARP_DIMENSION, natural.height);
  const maxEdge = options.maxEdge ?? null;
  if (maxEdge && Math.max(width, height) > maxEdge) {
    const scale = maxEdge / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  // When the page is rendered smaller than it appears in the photo (an export
  // cap, or the editor's fast preview), pre-shrink the photo with an averaging
  // filter first. Point-sampling a 12 MP photo down to 900 px aliases text into
  // shimmer; averaging keeps letters clean and edges smooth.
  const shrink = Math.min(1, width / natural.width, height / natural.height);
  let sampledSource = source;
  let sampledCorners = corners;
  if (shrink < 0.85) {
    const scaledWidth = Math.max(1, Math.round(source.width * shrink));
    const scaledHeight = Math.max(1, Math.round(source.height * shrink));
    sampledSource = resizeImage(source, scaledWidth, scaledHeight);
    const scaleX = sampledSource.width / source.width;
    const scaleY = sampledSource.height / source.height;
    sampledCorners = corners.map((corner) => ({ x: corner.x * scaleX, y: corner.y * scaleY }));
  }

  const matrix = rectToSourceHomography(sampledCorners, width, height);
  if (!matrix) return createImage(width, height, fill);

  const out = createImage(width, height, fill);
  const data = out.data;

  for (let y = 0; y < height; y += 1) {
    const v = y + 0.5;
    for (let x = 0; x < width; x += 1) {
      const u = x + 0.5;
      const denominator = matrix[6] * u + matrix[7] * v + matrix[8];
      if (!Number.isFinite(denominator) || Math.abs(denominator) < 1e-9) continue;
      const sx = (matrix[0] * u + matrix[1] * v + matrix[2]) / denominator - 0.5;
      const sy = (matrix[3] * u + matrix[4] * v + matrix[5]) / denominator - 0.5;
      sampleBilinear(sampledSource, sx, sy, fill, data, (y * width + x) * 4);
    }
  }

  return out;
}

function axisWeights(sourceLength: number, targetLength: number): Array<Array<[number, number]>> {
  const scale = sourceLength / targetLength;
  const weights: Array<Array<[number, number]>> = [];
  for (let target = 0; target < targetLength; target += 1) {
    const start = target * scale;
    const end = (target + 1) * scale;
    const entries: Array<[number, number]> = [];
    const first = Math.floor(start);
    const last = Math.min(sourceLength - 1, Math.ceil(end) - 1);
    for (let index = first; index <= last; index += 1) {
      const overlap = Math.min(end, index + 1) - Math.max(start, index);
      if (overlap > 0) entries.push([index, overlap / scale]);
    }
    weights.push(entries);
  }
  return weights;
}

/**
 * Resize an image. Downscaling averages every source pixel that overlaps each
 * destination pixel (area / box filter) so details do not alias; upscaling
 * interpolates bilinearly.
 */
export function resizeImage(source: RgbaImage, width: number, height: number): RgbaImage {
  const targetWidth = Math.max(1, Math.round(width));
  const targetHeight = Math.max(1, Math.round(height));
  if (targetWidth === source.width && targetHeight === source.height) return source;

  const out = createImage(targetWidth, targetHeight);
  const scaleX = source.width / targetWidth;
  const scaleY = source.height / targetHeight;
  const fill: Rgb = [255, 255, 255];

  if (targetWidth <= source.width && targetHeight <= source.height) {
    const xWeights = axisWeights(source.width, targetWidth);
    const yWeights = axisWeights(source.height, targetHeight);
    const { data: src } = source;
    const { data: dst } = out;
    for (let y = 0; y < targetHeight; y += 1) {
      const rows = yWeights[y];
      for (let x = 0; x < targetWidth; x += 1) {
        const columns = xWeights[x];
        let red = 0;
        let green = 0;
        let blue = 0;
        let alpha = 0;
        let total = 0;
        for (const [sourceY, weightY] of rows) {
          const rowOffset = sourceY * source.width;
          for (const [sourceX, weightX] of columns) {
            const weight = weightX * weightY;
            const index = (rowOffset + sourceX) * 4;
            red += src[index] * weight;
            green += src[index + 1] * weight;
            blue += src[index + 2] * weight;
            alpha += src[index + 3] * weight;
            total += weight;
          }
        }
        const index = (y * targetWidth + x) * 4;
        if (total > 0) {
          dst[index] = red / total;
          dst[index + 1] = green / total;
          dst[index + 2] = blue / total;
          dst[index + 3] = alpha / total;
        }
      }
    }
    return out;
  }

  for (let y = 0; y < targetHeight; y += 1) {
    const sy = (y + 0.5) * scaleY - 0.5;
    for (let x = 0; x < targetWidth; x += 1) {
      const sx = (x + 0.5) * scaleX - 0.5;
      sampleBilinear(source, sx, sy, fill, out.data, (y * targetWidth + x) * 4);
    }
  }
  return out;
}

/** Shrink an image so neither side exceeds `maxEdge`. Never enlarges. */
export function scaleToMaxEdge(source: RgbaImage, maxEdge: number | null | undefined): RgbaImage {
  if (!maxEdge || maxEdge <= 0) return source;
  const longest = Math.max(source.width, source.height);
  if (longest <= maxEdge) return source;
  const scale = maxEdge / longest;
  return resizeImage(source, source.width * scale, source.height * scale);
}

