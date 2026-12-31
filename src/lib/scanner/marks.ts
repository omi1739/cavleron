/**
 * Page marks: a text watermark and a placed signature, stamped onto a scanned
 * page after the scanner has corrected and enhanced it.
 *
 * Everything here runs on the main thread with the Canvas 2D API — the marks
 * are drawn over the finished page image, so they travel with the page into
 * the PDF and never touch the scanner worker.
 */

/** Where a signature sits on the page, in fractions of the page's own size. */
export interface SignaturePlacement {
  /** PNG data URL with a transparent background. */
  image: string;
  /** Left edge, 0–1. */
  x: number;
  /** Top edge, 0–1. */
  y: number;
  /** Width as a share of the page's width, 0.1–0.6. */
  width: number;
}

export interface PageMarks {
  watermark: string;
  signature: SignaturePlacement | null;
}

export const EMPTY_MARKS: PageMarks = { watermark: "", signature: null };

export const MAX_WATERMARK_LENGTH = 60;
export const SIGNATURE_MIN_WIDTH = 0.1;
export const SIGNATURE_MAX_WIDTH = 0.6;
export const SIGNATURE_DEFAULT_WIDTH = 0.32;

/** Marks that would not change the page at all. */
export function hasMarks(marks: PageMarks | null | undefined): boolean {
  if (!marks) return false;
  return Boolean(marks.watermark.trim()) || Boolean(marks.signature);
}

/** Trim and bound the watermark text; empty means "no watermark". */
export function normalizeWatermark(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_WATERMARK_LENGTH);
}

/** Keep a signature inside the page and within the allowed size range. */
export function clampSignature(signature: SignaturePlacement): SignaturePlacement {
  const width = Math.min(SIGNATURE_MAX_WIDTH, Math.max(SIGNATURE_MIN_WIDTH, signature.width));
  const x = Math.min(Math.max(0, signature.x), Math.max(0, 1 - width));
  const y = Math.min(Math.max(0, signature.y), 0.92);
  return { ...signature, width, x, y };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The signature image could not be loaded."));
    image.src = src;
  });
}

/** Repeated diagonal text, the way CamScanner stamps a document. */
function drawWatermark(ctx: CanvasRenderingContext2D, width: number, height: number, text: string) {
  const size = Math.max(16, Math.round(Math.min(width, height) * 0.055));
  const diagonal = Math.hypot(width, height);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate((-30 * Math.PI) / 180);
  ctx.font = `600 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.fillStyle = "rgba(22, 36, 45, 0.13)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const stepX = ctx.measureText(text).width + size * 3;
  const stepY = size * 4;
  const half = diagonal / 2 + stepY;
  for (let row = -half, index = 0; row <= half; row += stepY, index += 1) {
    // Offset alternate rows so the pattern does not line up in columns.
    const offset = index % 2 === 0 ? 0 : stepX / 2;
    for (let column = -half; column <= half; column += stepX) {
      ctx.fillText(text, column + offset, row);
    }
  }
  ctx.restore();
}

async function drawSignature(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  signature: SignaturePlacement,
) {
  let image: HTMLImageElement;
  try {
    image = await loadImage(signature.image);
  } catch {
    return; // A broken signature should never lose the page.
  }
  const naturalWidth = image.naturalWidth || 320;
  const naturalHeight = image.naturalHeight || 110;
  const placement = clampSignature(signature);
  const drawWidth = Math.max(8, placement.width * width);
  const drawHeight = drawWidth * (naturalHeight / naturalWidth);
  ctx.drawImage(image, placement.x * width, placement.y * height, drawWidth, drawHeight);
}

/**
 * Stamp the watermark and signature onto a finished page. Returns the source
 * blob untouched when there is nothing to draw, so unmarked pages cost nothing.
 */
export async function applyPageMarks(source: Blob, marks: PageMarks | null | undefined): Promise<Blob> {
  if (!hasMarks(marks)) return source;
  const watermark = normalizeWatermark(marks!.watermark);
  const signature = marks!.signature;

  const bitmap = await createImageBitmap(source);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return source;
    ctx.drawImage(bitmap, 0, 0);

    if (watermark) drawWatermark(ctx, canvas.width, canvas.height, watermark);
    if (signature) await drawSignature(ctx, canvas.width, canvas.height, signature);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.94));
    return blob ?? source;
  } finally {
    bitmap.close();
  }
}
