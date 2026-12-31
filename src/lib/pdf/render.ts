/**
 * Shared PDF.js page rendering helpers used by PDF to Image, PDF compression,
 * OCR, the PDF inspector (blank page detection) and password removal.
 *
 * PDF.js only runs on the main thread in this project, so these helpers create
 * a plain canvas page by page. Callers await one page at a time to keep memory
 * use predictable and to make progress reporting easy.
 */
import { ToolError } from "../errors";
import { LIMITS } from "../files";

export interface RenderPdfPageOptions {
  /** Output resolution. 72 DPI = 1 PDF point per pixel. */
  dpi: number;
  /** Paint a white background before drawing (scanned pages are never transparent). */
  whiteBackground?: boolean;
  /** Optional hook so the caller can cancel the running render. */
  onTask?: (task: { cancel: () => void } | null) => void;
  /** Give up early when the caller's cancel flag is set. */
  isCancelled?: () => boolean;
}

interface RenderablePage {
  pageNumber: number;
  getViewport: (params: { scale: number }) => { width: number; height: number };
  render: (params: { canvas: HTMLCanvasElement; viewport: unknown; background?: string }) => {
    cancel: () => void;
    promise: Promise<void>;
  };
}

export function clampDpi(dpi: number): number {
  if (!Number.isFinite(dpi)) return 150;
  return Math.max(36, Math.min(600, Math.round(dpi)));
}

/** Predict the pixel size of a page at a given DPI without rendering it. */
export function pagePixelSize(
  page: { getViewport: (params: { scale: number }) => { width: number; height: number } },
  dpi: number,
): { width: number; height: number } {
  const viewport = page.getViewport({ scale: clampDpi(dpi) / 72 });
  return { width: Math.max(1, Math.round(viewport.width)), height: Math.max(1, Math.round(viewport.height)) };
}

export function assertRenderableSize(
  page: { pageNumber: number; getViewport: (params: { scale: number }) => { width: number; height: number } },
  dpi: number,
  what = "page",
): { width: number; height: number } {
  const { width, height } = pagePixelSize(page, dpi);
  if (
    width > LIMITS.MAX_IMAGE_DIMENSION ||
    height > LIMITS.MAX_IMAGE_DIMENSION ||
    width * height > LIMITS.MAX_IMAGE_PIXELS
  ) {
    throw new ToolError(
      "too-large",
      `Page ${page.pageNumber} at ${clampDpi(dpi)} DPI would be ${width} × ${height} pixels, which is over the ${LIMITS.MAX_IMAGE_DIMENSION.toLocaleString()} px / ${LIMITS.MAX_IMAGE_PIXELS / 1_000_000} megapixel safety limit. Choose a lower resolution.`,
    );
  }
  return { width, height };
}

/**
 * Render one PDF page to a canvas at the requested DPI.
 * Throws a ToolError when the page would exceed the image safety limits.
 */
export async function renderPdfPageToCanvas(
  page: RenderablePage,
  options: RenderPdfPageOptions,
): Promise<HTMLCanvasElement> {
  const dpi = clampDpi(options.dpi);
  const { width, height } = assertRenderableSize(page, dpi, "page");
  if (options.isCancelled?.()) throw new ToolError("cancelled", "Processing was cancelled.");

  const viewport = page.getViewport({ scale: dpi / 72 });
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: !options.whiteBackground });
  if (!ctx) {
    throw new ToolError("no-canvas", "Your browser could not prepare a canvas for this page.");
  }
  if (options.whiteBackground !== false) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }

  const task = page.render({
    canvas,
    viewport,
    background: options.whiteBackground !== false ? "#ffffff" : undefined,
  });
  options.onTask?.(task);
  try {
    await task.promise;
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "RenderingCancelledException" || options.isCancelled?.()) {
      throw new ToolError("cancelled", "Processing was cancelled.");
    }
    throw new ToolError(
      "render-failed",
      `Page ${page.pageNumber} could not be drawn. It may use a font or feature this browser cannot render.`,
    );
  } finally {
    options.onTask?.(null);
  }
  if (options.isCancelled?.()) throw new ToolError("cancelled", "Processing was cancelled.");
  return canvas;
}

/** Convert a canvas to a Blob, verifying the browser actually supports the format. */
export function canvasToBlob(canvas: HTMLCanvasElement, type: "image/jpeg" | "image/png", quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new ToolError("encode-failed", "This page is too large for your browser to export. Try a lower resolution."));
          return;
        }
        if (blob.type !== type) {
          reject(new ToolError("encode-failed", `Your browser cannot encode ${type === "image/jpeg" ? "JPG" : "PNG"} images.`));
          return;
        }
        resolve(blob);
      },
      type,
      quality,
    );
  });
}

/** Release a canvas's backing store as soon as it is no longer needed. */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}
