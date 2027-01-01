/**
 * Document scanner enhancement filters.
 *
 * Pure pixel operations on RGBA buffers (no canvas), so the same code runs in
 * the scanner worker and can be unit tested. Thresholds are derived from each
 * image's own histogram, which keeps results consistent across bright and dim
 * scans.
 */
import { clampNumber } from "../image/math";
import type { RgbaImage } from "./warp";

export type ScanFilter = "original" | "auto" | "color" | "grayscale" | "bw" | "highContrast" | "cleanup";

export interface ScanAdjustments {
  /** -100 … 100 */
  brightness?: number;
  /** -100 … 100 */
  contrast?: number;
  /** 0 … 100 — background and shadow removal strength */
  shadow?: number;
  /** 0 … 100 */
  sharpen?: number;
}

function luma(red: number, green: number, blue: number): number {
  return 0.299 * red + 0.587 * green + 0.114 * blue;
}

function buildHistogram(image: RgbaImage): { histogram: Float64Array; total: number } {
  const histogram = new Float64Array(256);
  const { data } = image;
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    const value = Math.round(luma(data[i], data[i + 1], data[i + 2]));
    histogram[value < 0 ? 0 : value > 255 ? 255 : value] += 1;
    total += 1;
  }
  return { histogram, total };
}

export function percentileValue(histogram: Float64Array, total: number, fraction: number): number {
  if (total <= 0) return 255;
  const target = total * fraction;
  let sum = 0;
  for (let value = 0; value < 256; value += 1) {
    sum += histogram[value];
    if (sum >= target) return value;
  }
  return 255;
}

/** Otsu's method: the threshold that best separates ink from paper. */
export function otsuThreshold(histogram: Float64Array, total: number): number {
  if (total <= 0) return 128;
  let weightedSum = 0;
  for (let value = 0; value < 256; value += 1) weightedSum += value * histogram[value];

  let backgroundWeight = 0;
  let backgroundSum = 0;
  let bestVariance = -1;
  let threshold = 128;

  for (let value = 0; value < 256; value += 1) {
    backgroundWeight += histogram[value];
    if (backgroundWeight === 0) continue;
    const foregroundWeight = total - backgroundWeight;
    if (foregroundWeight === 0) break;
    backgroundSum += value * histogram[value];
    const backgroundMean = backgroundSum / backgroundWeight;
    const foregroundMean = (weightedSum - backgroundSum) / foregroundWeight;
    const variance = backgroundWeight * foregroundWeight * (backgroundMean - foregroundMean) ** 2;
    if (variance > bestVariance) {
      bestVariance = variance;
      threshold = value;
    }
  }
  return threshold;
}

/**
 * Flatten uneven lighting: estimate the local paper brightness with a coarse
 * block grid and divide each pixel by it. Paper becomes white and ink keeps
 * its contrast, even in the shadow of a phone or hand.
 */
export function applyShadowRemoval(image: RgbaImage, strength: number): void {
  const amount = clampNumber(strength, 0, 100) / 100;
  if (amount <= 0) return;

  const { width, height, data } = image;
  const block = Math.max(8, Math.round(Math.min(width, height) / 28));
  const columns = Math.max(1, Math.ceil(width / block));
  const rows = Math.max(1, Math.ceil(height / block));
  const grid = new Float32Array(columns * rows);

  for (let y = 0; y < height; y += 1) {
    const row = Math.min(rows - 1, Math.floor(y / block));
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const value = luma(data[i], data[i + 1], data[i + 2]);
      const index = row * columns + Math.min(columns - 1, Math.floor(x / block));
      if (value > grid[index]) grid[index] = value;
    }
  }

  // Smooth the grid so block edges never show up in the result.
  const smoothed = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      let sum = 0;
      let count = 0;
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          const r = row + dr;
          const c = column + dc;
          if (r < 0 || r >= rows || c < 0 || c >= columns) continue;
          sum += grid[r * columns + c];
          count += 1;
        }
      }
      smoothed[row * columns + column] = sum / count;
    }
  }

  for (let y = 0; y < height; y += 1) {
    const gridRow = Math.min(rows - 1, Math.floor(y / block));
    for (let x = 0; x < width; x += 1) {
      const gridColumn = Math.min(columns - 1, Math.floor(x / block));
      const paper = Math.max(60, smoothed[gridRow * columns + gridColumn]);
      const factor = Math.min(2.4, 1 + (255 / paper - 1) * amount);
      if (factor === 1) continue;
      const i = (y * width + x) * 4;
      data[i] = data[i] * factor;
      data[i + 1] = data[i + 1] * factor;
      data[i + 2] = data[i + 2] * factor;
    }
  }
}

/** Stretch contrast so the darkest ink sits at 0 and the paper at 255. */
export function applyLevels(image: RgbaImage, lowFraction = 0.005, highFraction = 0.995): void {
  const { histogram, total } = buildHistogram(image);
  const low = percentileValue(histogram, total, lowFraction);
  const high = percentileValue(histogram, total, highFraction);
  if (high - low < 8) return;

  const scale = 255 / (high - low);
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = (data[i] - low) * scale;
    data[i + 1] = (data[i + 1] - low) * scale;
    data[i + 2] = (data[i + 2] - low) * scale;
  }
}

export function applyBrightness(image: RgbaImage, amount: number): void {
  const offset = clampNumber(amount, -100, 100) * 1.275;
  if (offset === 0) return;
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    data[i] += offset;
    data[i + 1] += offset;
    data[i + 2] += offset;
  }
}

export function applyContrast(image: RgbaImage, amount: number): void {
  const factor = 1 + clampNumber(amount, -100, 100) / 100;
  if (factor === 1) return;
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = (data[i] - 128) * factor + 128;
    data[i + 1] = (data[i + 1] - 128) * factor + 128;
    data[i + 2] = (data[i + 2] - 128) * factor + 128;
  }
}

export function applySaturation(image: RgbaImage, factor: number): void {
  if (factor === 1) return;
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    const grey = luma(data[i], data[i + 1], data[i + 2]);
    data[i] = grey + (data[i] - grey) * factor;
    data[i + 1] = grey + (data[i + 1] - grey) * factor;
    data[i + 2] = grey + (data[i + 2] - grey) * factor;
  }
}

export function applyGrayscale(image: RgbaImage): void {
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    const grey = luma(data[i], data[i + 1], data[i + 2]);
    data[i] = grey;
    data[i + 1] = grey;
    data[i + 2] = grey;
  }
}

/**
 * Neutralise the light's colour cast using the brightest, most neutral part of
 * the photo as the paper reference (a white-patch estimate). A page shot under
 * warm indoor light or mixed daylight comes back looking like white paper
 * instead of yellow or blue, and unlike a whole-image average, dark ink or a
 * large coloured logo cannot skew the result. `strength` (0–1) limits how much
 * of the cast is removed so photos keep some of their own atmosphere.
 */
export function applyWhiteBalance(image: RgbaImage, strength = 0.6): void {
  const amount = clampNumber(strength, 0, 1);
  if (amount <= 0) return;
  const { data } = image;
  if (data.length < 4) return;

  const { histogram, total } = buildHistogram(image);
  const cut = percentileValue(histogram, total, 0.7);
  let sumRed = 0;
  let sumGreen = 0;
  let sumBlue = 0;
  let weight = 0;
  for (let i = 0; i < data.length; i += 4) {
    const red = data[i];
    const green = data[i + 1];
    const blue = data[i + 2];
    if (luma(red, green, blue) < cut) continue;
    // Near-neutral bright pixels are the most likely paper reference.
    const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
    const sampleWeight = 1 / (1 + spread / 32);
    sumRed += red * sampleWeight;
    sumGreen += green * sampleWeight;
    sumBlue += blue * sampleWeight;
    weight += sampleWeight;
  }
  if (weight <= 0) return;

  const red = sumRed / weight;
  const green = sumGreen / weight;
  const blue = sumBlue / weight;
  if (red < 1 || green < 1 || blue < 1) return;

  const target = 248;
  const mixGain = (channel: number) => clampNumber(1 + (target / channel - 1) * amount, 0.5, 2.6);
  const gainRed = mixGain(red);
  const gainGreen = mixGain(green);
  const gainBlue = mixGain(blue);
  if (Math.abs(gainRed - 1) < 0.003 && Math.abs(gainGreen - 1) < 0.003 && Math.abs(gainBlue - 1) < 0.003) return;

  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i] * gainRed;
    data[i + 1] = data[i + 1] * gainGreen;
    data[i + 2] = data[i + 2] * gainBlue;
  }
}

/** Hard black-and-white using an Otsu threshold. Returns the threshold used. */
export function applyOtsuThreshold(image: RgbaImage): number {
  const { histogram, total } = buildHistogram(image);
  const threshold = otsuThreshold(histogram, total);
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) {
    const value = luma(data[i], data[i + 1], data[i + 2]) >= threshold ? 255 : 0;
    data[i] = value;
    data[i + 1] = value;
    data[i + 2] = value;
  }
  return threshold;
}

/** Unsharp mask (cross kernel) for crisper text edges. */
export function applySharpen(image: RgbaImage, amount: number): void {
  const strength = clampNumber(amount, 0, 100) / 140;
  if (strength <= 0) return;

  const { width, height, data } = image;
  const source = new Uint8ClampedArray(data);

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
        const center = source[i + channel];
        data[i + channel] =
          center +
          strength *
            (4 * center -
              source[iUp + channel] -
              source[iDown + channel] -
              source[iLeft + channel] -
              source[iRight + channel]);
      }
    }
  }
}
function runNamedFilter(image: RgbaImage, filter: ScanFilter): void {
  switch (filter) {
    case "original":
      return;
    case "auto":
      // The CamScanner-style default: pull the light's colour cast out using
      // the paper as a white reference, flatten shadows, snap the paper to
      // white and ink to black, then sharpen so text stays crisp.
      applyWhiteBalance(image, 0.72);
      applyShadowRemoval(image, 74);
      applyLevels(image, 0.006, 0.985);
      applySaturation(image, 1.06);
      applyContrast(image, 6);
      applySharpen(image, 24);
      return;
    case "color":
      applyWhiteBalance(image, 0.35);
      applyShadowRemoval(image, 35);
      applyLevels(image, 0.004, 0.996);
      applySaturation(image, 1.16);
      applyContrast(image, 7);
      applySharpen(image, 12);
      return;
    case "grayscale":
      applyGrayscale(image);
      applyShadowRemoval(image, 62);
      applyLevels(image, 0.006, 0.985);
      applyContrast(image, 12);
      applySharpen(image, 18);
      return;
    case "bw":
      applyShadowRemoval(image, 78);
      applyGrayscale(image);
      applyLevels(image, 0.01, 0.99);
      applyOtsuThreshold(image);
      return;
    case "highContrast":
      applyShadowRemoval(image, 70);
      applyLevels(image, 0.01, 0.99);
      applyContrast(image, 45);
      applySharpen(image, 15);
      return;
    case "cleanup":
      applyWhiteBalance(image, 0.78);
      applyShadowRemoval(image, 86);
      applyLevels(image, 0.01, 0.98);
      applySaturation(image, 1.02);
      applyContrast(image, 12);
      applySharpen(image, 28);
      return;
    default:
      return;
  }
}

/**
 * Apply a named filter and then the user's fine adjustments, in place.
 * Order: filter → shadow reduction → brightness → contrast → sharpening.
 */
export function applyScanFilter(image: RgbaImage, filter: ScanFilter, adjust: ScanAdjustments = {}): void {
  runNamedFilter(image, filter);

  const shadow = clampNumber(adjust.shadow ?? 0, 0, 100);
  if (shadow > 0) applyShadowRemoval(image, shadow);

  const brightness = clampNumber(adjust.brightness ?? 0, -100, 100);
  if (brightness !== 0) applyBrightness(image, brightness);

  const contrast = clampNumber(adjust.contrast ?? 0, -100, 100);
  if (contrast !== 0) applyContrast(image, contrast);

  const sharpen = clampNumber(adjust.sharpen ?? 0, 0, 100);
  if (sharpen > 0) applySharpen(image, sharpen);
}


