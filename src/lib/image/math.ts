/**
 * Pure image-dimension helpers. Shared by UI and worker code and covered by unit tests.
 */

export interface Size {
  width: number;
  height: number;
}

export const MAX_OUTPUT_DIMENSION = 12_000;
export const MAX_OUTPUT_PIXELS = 40_000_000;

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Fit within maxWidth × maxHeight while preserving aspect ratio. Never upscales. */
export function fitWithin(
  width: number,
  height: number,
  maxWidth?: number | null,
  maxHeight?: number | null,
): Size {
  let scale = 1;
  if (maxWidth && maxWidth > 0) scale = Math.min(scale, maxWidth / width);
  if (maxHeight && maxHeight > 0) scale = Math.min(scale, maxHeight / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Resolve the output dimensions from an image's current size and the user's request.
 * Exact resize wins over max bounds; otherwise the current size is kept.
 */
export function resolveTargetSize(
  width: number,
  height: number,
  options: { resize?: Size | null; maxWidth?: number | null; maxHeight?: number | null },
): Size {
  if (options.resize) {
    const w = Math.round(options.resize.width);
    const h = Math.round(options.resize.height);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) {
      throw new Error("Output dimensions must be at least 1 × 1 pixel.");
    }
    if (w > MAX_OUTPUT_DIMENSION || h > MAX_OUTPUT_DIMENSION) {
      throw new Error(`Output dimensions cannot exceed ${MAX_OUTPUT_DIMENSION.toLocaleString()} px on either side.`);
    }
    if (w * h > MAX_OUTPUT_PIXELS) {
      throw new Error("Those output dimensions are too large to process on this device. Try smaller dimensions.");
    }
    return { width: w, height: h };
  }
  return fitWithin(width, height, options.maxWidth, options.maxHeight);
}

/** Height for a given width, keeping aspect ratio (at least 1 px). */
export function heightForWidth(width: number, aspectWidth: number, aspectHeight: number): number {
  return Math.max(1, Math.round((width * aspectHeight) / aspectWidth));
}

/** Width for a given height, keeping aspect ratio (at least 1 px). */
export function widthForHeight(height: number, aspectWidth: number, aspectHeight: number): number {
  return Math.max(1, Math.round((height * aspectWidth) / aspectHeight));
}

/**
 * Bounding box dimensions of a rectangle rotated by an arbitrary angle (degrees).
 * Uses exact values for multiples of 90° so dimensions never drift by a pixel.
 */
export function rotatedBounds(width: number, height: number, degrees: number): Size {
  const normalized = ((degrees % 360) + 360) % 360;
  const quarter = Math.round(normalized / 90) * 90;
  if (Math.abs(normalized - quarter) < 1e-9) {
    const mod = ((quarter % 360) + 360) % 360;
    return mod === 90 || mod === 270 ? { width: height, height: width } : { width, height };
  }
  const rad = (normalized * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));
  return {
    width: Math.max(1, Math.round(width * absCos + height * absSin)),
    height: Math.max(1, Math.round(width * absSin + height * absCos)),
  };
}

/** Normalise any angle to the [0, 360) range. */
export function normalizeAngle(degrees: number): number {
  const value = ((degrees % 360) + 360) % 360;
  return Math.abs(value - 360) < 1e-9 ? 0 : value;
}

/** Convert a normalised crop rectangle into pixel coordinates, clamped to the image. */
export function cropToPixels(
  width: number,
  height: number,
  crop: { x: number; y: number; width: number; height: number },
): { x: number; y: number; width: number; height: number } {
  const x = clampNumber(Math.round(crop.x * width), 0, Math.max(0, width - 1));
  const y = clampNumber(Math.round(crop.y * height), 0, Math.max(0, height - 1));
  const w = clampNumber(Math.round(crop.width * width), 1, width - x);
  const h = clampNumber(Math.round(crop.height * height), 1, height - y);
  return { x, y, width: w, height: h };
}

/**
 * How much an image must be scaled to hit a byte target, assuming roughly
 * proportional scaling of JPEG/WebP size with quality. Used only as a starting
 * heuristic — the worker verifies with real encodes.
 */
export function estimateScaleForTarget(currentBytes: number, targetBytes: number): number {
  if (currentBytes <= targetBytes || currentBytes <= 0) return 1;
  return clampNumber(Math.sqrt(targetBytes / currentBytes) * 0.97, 0.3, 0.95);
}

/** Convert a percentage-based resize into pixel dimensions (at least 1 px). */
export function percentToSize(width: number, height: number, percent: number): Size {
  const factor = clampNumber(percent, 1, 1000) / 100;
  return {
    width: Math.max(1, Math.round(width * factor)),
    height: Math.max(1, Math.round(height * factor)),
  };
}
