import { ToolError } from "./errors";
import { formatBytes } from "./format";

export type ImageKind = "jpeg" | "png" | "webp";
export type FileKind = ImageKind | "pdf" | "unknown";

export const IMAGE_MIME: Record<ImageKind, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export const IMAGE_EXTENSION: Record<ImageKind, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
};

export const IMAGE_LABEL: Record<ImageKind, string> = {
  jpeg: "JPG",
  png: "PNG",
  webp: "WebP",
};

/** Hard limits applied before any file is decoded. */
export const LIMITS = {
  MAX_IMAGE_BYTES: 50 * 1024 * 1024,
  MAX_IMAGE_PIXELS: 40_000_000,
  MAX_IMAGE_DIMENSION: 12_000,
  MAX_PDF_BYTES: 100 * 1024 * 1024,
  MAX_PDF_FILES: 20,
  MAX_PDF_PAGES: 1500,
  MAX_BATCH_IMAGES: 20,
  MAX_IMAGES_TO_PDF: 50,
  OUTPUT_MAX_DIMENSION: 12_000,
  OUTPUT_MAX_PIXELS: 40_000_000,
} as const;

function startsWith(bytes: Uint8Array, offset: number, expected: number[]): boolean {
  if (bytes.length < offset + expected.length) return false;
  for (let i = 0; i < expected.length; i += 1) {
    if (bytes[offset + i] !== expected[i]) return false;
  }
  return true;
}

function asciiAt(bytes: Uint8Array, offset: number, text: string): boolean {
  return startsWith(
    bytes,
    offset,
    Array.from(text, (character) => character.charCodeAt(0)),
  );
}

/** Identify a file from its actual bytes — never from its extension or declared MIME type. */
export function sniffBytes(bytes: Uint8Array): FileKind {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (startsWith(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (bytes.length >= 12 && asciiAt(bytes, 0, "RIFF") && asciiAt(bytes, 8, "WEBP")) return "webp";
  // The PDF specification allows the header to appear within the first 1024 bytes.
  const searchLength = Math.min(bytes.length - 5, 1024);
  for (let i = 0; i <= searchLength; i += 1) {
    if (asciiAt(bytes, i, "%PDF-")) return "pdf";
  }
  return "unknown";
}

export async function sniffBlob(blob: Blob): Promise<FileKind> {
  const head = new Uint8Array(await blob.slice(0, 1024).arrayBuffer());
  return sniffBytes(head);
}

export interface ImageValidationOptions {
  /** Image kinds accepted by the tool. Defaults to all supported kinds. */
  allowed?: ImageKind[];
  maxBytes?: number;
  label?: string;
}

export interface ValidatedImage {
  kind: ImageKind;
  mime: string;
  extension: string;
  size: number;
  name: string;
}

/** Validate that a file is a real, supported image within size limits. */
export async function validateImageFile(
  file: File,
  options: ImageValidationOptions = {},
): Promise<ValidatedImage> {
  const { allowed = ["jpeg", "png", "webp"], maxBytes = LIMITS.MAX_IMAGE_BYTES } = options;
  const label = options.label ?? "image";

  if (!file || file.size === 0) {
    throw new ToolError("empty-file", `“${file?.name || "This file"}” is empty. Please choose another ${label}.`);
  }
  if (file.size > maxBytes) {
    throw new ToolError(
      "too-large",
      `“${file.name}” is ${formatBytes(file.size)}. The limit is ${formatBytes(maxBytes)} per ${label} — try compressing it first.`,
    );
  }

  const kind = await sniffBlob(file);
  if (kind !== "jpeg" && kind !== "png" && kind !== "webp") {
    throw new ToolError(
      "unsupported-type",
      `“${file.name}” is not a real JPG, PNG or WebP image. Files are checked by their contents, not just the extension.`,
    );
  }
  if (!allowed.includes(kind)) {
    const names = allowed.map((item) => IMAGE_LABEL[item]).join(", ");
    throw new ToolError(
      "unsupported-type",
      `“${file.name}” is a ${IMAGE_LABEL[kind]} image. This tool accepts ${names} files.`,
    );
  }

  return {
    kind,
    mime: IMAGE_MIME[kind],
    extension: IMAGE_EXTENSION[kind],
    size: file.size,
    name: file.name,
  };
}

export interface ImageDimensions {
  width: number;
  height: number;
}

/**
 * Decode an image just far enough to read its dimensions and enforce pixel limits.
 * Throws a friendly ToolError when the browser cannot decode it or it is too big.
 */
export async function inspectImage(
  blob: Blob,
  kind: ImageKind,
  options: { checkDecode?: boolean } = {},
): Promise<ImageDimensions> {
  const typedBlob = blob instanceof File && blob.type === IMAGE_MIME[kind] ? blob : new Blob([blob], { type: IMAGE_MIME[kind] });
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(typedBlob);
  } catch {
    throw new ToolError(
      "decode-failed",
      "This image could not be opened. It may be damaged or use a feature your browser does not support.",
    );
  }
  const { width, height } = bitmap;
  bitmap.close?.();

  if (width < 1 || height < 1) {
    throw new ToolError("decode-failed", "This image has invalid dimensions and cannot be processed.");
  }
  if (width > LIMITS.MAX_IMAGE_DIMENSION || height > LIMITS.MAX_IMAGE_DIMENSION) {
    throw new ToolError(
      "too-many-pixels",
      `This image is ${width} × ${height} pixels. Images wider or taller than ${LIMITS.MAX_IMAGE_DIMENSION.toLocaleString()} px are not supported on this device.`,
    );
  }
  if (width * height > LIMITS.MAX_IMAGE_PIXELS) {
    throw new ToolError(
      "too-many-pixels",
      `This image is ${width} × ${height} px (${(width * height / 1_000_000).toFixed(1)} megapixels). The limit is ${LIMITS.MAX_IMAGE_PIXELS / 1_000_000} megapixels — resize or compress it first.`,
    );
  }
  return { width, height };
}

/** Validate the PDF signature and size. Returns the raw bytes ready for pdf-lib. */
export async function validatePdfFile(
  file: File,
  maxBytes: number = LIMITS.MAX_PDF_BYTES,
): Promise<{ bytes: ArrayBuffer; size: number; name: string }> {
  if (!file || file.size === 0) {
    throw new ToolError("empty-file", `“${file?.name || "This file"}” is empty. Please choose another PDF.`);
  }
  if (file.size > maxBytes) {
    throw new ToolError(
      "too-large",
      `“${file.name}” is ${formatBytes(file.size)}. The limit is ${formatBytes(maxBytes)} per PDF.`,
    );
  }
  const kind = await sniffBlob(file);
  if (kind !== "pdf") {
    throw new ToolError(
      "unsupported-type",
      `“${file.name}” is not a valid PDF. Files are checked by their contents, not just the extension.`,
    );
  }
  const bytes = await file.arrayBuffer();
  return { bytes, size: file.size, name: file.name };
}
