/**
 * Pure helpers for the PDF Inspector (and shared by PDF Protect's
 * "remove password" flow). Kept free of browser APIs so they can be unit tested.
 */

/** Share of non-white pixels below which a rendered page is treated as blank. */
export const BLANK_COVERAGE_THRESHOLD = 0.002;

/** A pixel count brighter than or equal to this value (on any channel) counts as background. */
const WHITE_LEVEL = 245;

export interface InkStats {
  /** 0 – 1 share of pixels that are not near-white. */
  coverage: number;
  /** Pixels counted as ink. */
  inkPixels: number;
  totalPixels: number;
}

/**
 * Measure how much ink a page has. RGBA pixels that are near-white on all
 * three channels (and not transparent) are treated as background.
 */
export function computeInkStats(
  rgba: Uint8ClampedArray | Uint8Array,
  pixelCount: number,
  whiteLevel = WHITE_LEVEL,
): InkStats {
  if (pixelCount <= 0) return { coverage: 0, inkPixels: 0, totalPixels: 0 };
  let ink = 0;
  const limit = Math.min(pixelCount, Math.floor(rgba.length / 4));
  for (let index = 0; index < limit; index += 1) {
    const offset = index * 4;
    const r = rgba[offset];
    const g = rgba[offset + 1];
    const b = rgba[offset + 2];
    const a = rgba[offset + 3];
    if (a > 16 && (r < whiteLevel || g < whiteLevel || b < whiteLevel)) ink += 1;
  }
  return { coverage: ink / pixelCount, inkPixels: ink, totalPixels: pixelCount };
}

export function isBlankCoverage(coverage: number, threshold = BLANK_COVERAGE_THRESHOLD): boolean {
  if (!Number.isFinite(coverage)) return true;
  return coverage <= threshold;
}

export type PageOrientation = "portrait" | "landscape" | "square";

export function pageOrientation(widthPt: number, heightPt: number): PageOrientation {
  if (!Number.isFinite(widthPt) || !Number.isFinite(heightPt)) return "portrait";
  if (Math.abs(widthPt - heightPt) < 0.75) return "square";
  return widthPt > heightPt ? "landscape" : "portrait";
}

export function normalizeRotation(value: number): 0 | 90 | 180 | 270 {
  if (!Number.isFinite(value)) return 0;
  const normalized = ((((Math.round(value / 90) * 90) % 360) + 360) % 360) as 0 | 90 | 180 | 270;
  return normalized;
}

const PAPER_PRESETS: Array<{ name: string; width: number; height: number }> = [
  { name: "A3", width: 841.89, height: 1190.55 },
  { name: "A4", width: 595.28, height: 841.89 },
  { name: "A5", width: 419.53, height: 595.28 },
  { name: "Letter", width: 612, height: 792 },
  { name: "Legal", width: 612, height: 1008 },
];

/** Recognise common paper sizes (in either orientation) within a 2-point tolerance. */
export function paperName(widthPt: number, heightPt: number): string | null {
  const short = Math.min(widthPt, heightPt);
  const long = Math.max(widthPt, heightPt);
  for (const preset of PAPER_PRESETS) {
    if (Math.abs(short - preset.width) <= 2 && Math.abs(long - preset.height) <= 2) return preset.name;
  }
  return null;
}

export function pointsToMm(points: number): number {
  return (points / 72) * 25.4;
}

export function formatPageSize(widthPt: number, heightPt: number): string {
  const w = Math.round(widthPt * 100) / 100;
  const h = Math.round(heightPt * 100) / 100;
  const mmW = Math.round(pointsToMm(widthPt));
  const mmH = Math.round(pointsToMm(heightPt));
  return `${w} × ${h} pt (${mmW} × ${mmH} mm)`;
}

/** Read the PDF version from the `%PDF-x.y` header near the start of the file. */
export function readPdfVersion(bytes: Uint8Array): string | null {
  const limit = Math.min(bytes.length, 1024);
  let text = "";
  for (let index = 0; index < limit; index += 1) text += String.fromCharCode(bytes[index]);
  const match = /%PDF-(\d\.\d)/.exec(text);
  return match ? match[1] : null;
}

/**
 * Heuristic: an encrypted PDF's trailer contains an `/Encrypt` reference near
 * the end of the file. Used only to decide whether "remove password" is worth
 * offering — the real check is whether PDF.js asks for a password or the
 * producer flags it. Never used to bypass anything.
 */
export function hasEncryptMarker(bytes: Uint8Array): boolean {
  const start = Math.max(0, bytes.length - 8192);
  let text = "";
  for (let index = start; index < bytes.length; index += 1) text += String.fromCharCode(bytes[index]);
  return /\/Encrypt\b/.test(text);
}
