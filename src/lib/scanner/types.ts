import type { OutputFormat } from "../image/types";
import type { ScanAdjustments, ScanFilter } from "./enhance";
import type { Quad } from "./math";

/** What kind of document is being scanned — tunes edge detection. */
export type ScanTarget = "document" | "book" | "receipt" | "card";

export interface DetectPayload {
  input: ArrayBuffer;
  inputType: string;
  target: ScanTarget;
  /** Set for raw RGBA frames, so nothing has to be encoded. */
  width?: number;
  height?: number;
  /** True for live viewfinder frames (uses the trimmed, faster pass set). */
  live?: boolean;
}

/** `inputType` for a raw RGBA frame — bypasses image decoding completely. */
export const RAW_FRAME_TYPE = "image/raw";

export interface DetectResult {
  quad: Quad;
  /** False when no page outline was found and the inset fallback was used. */
  detected: boolean;
  /** 0–1 — how much of the photo the strongest candidate covered. */
  confidence: number;
  warning?: string;
}

export interface RenderPayload {
  input: ArrayBuffer;
  inputType: string;
  /** Set for raw RGBA pixels decoded on the main thread. */
  width?: number;
  height?: number;
  quad: Quad;
  filter: ScanFilter;
  adjust: ScanAdjustments;
  /** Final page rotation in clockwise degrees (0, 90, 180 or 270). */
  rotation?: number;
  /** Longest side of the rendered page; null keeps full resolution. */
  maxEdge?: number | null;
  output: { format: OutputFormat; quality?: number };
}

export interface RenderResult {
  buffer: ArrayBuffer;
  width: number;
  height: number;
  mime: string;
  format: OutputFormat;
  size: number;
  /** Size of the rectified page before the output rotation was applied. */
  rectifiedWidth: number;
  rectifiedHeight: number;
}

export type ScannerWorkerRequest =
  | { id: number; type: "detect"; payload: DetectPayload }
  | { id: number; type: "render"; payload: RenderPayload };

export type ScannerWorkerResponse =
  | { id: number; type: "progress"; value: number; label?: string }
  | { id: number; type: "detected"; result: DetectResult }
  | { id: number; type: "rendered"; result: RenderResult }
  | { id: number; type: "error"; message: string; code?: string };

export const SCAN_FILTER_OPTIONS: Array<{ id: ScanFilter; label: string; hint: string }> = [
  { id: "original", label: "Original", hint: "No changes — keep the photo as it is." },
  { id: "auto", label: "Auto-enhance", hint: "Takes out the light's colour cast and shadows, whitens the paper and keeps text crisp — the natural look." },
  { id: "color", label: "Colour", hint: "Keeps colour, stretches contrast and lifts saturation a little." },
  { id: "grayscale", label: "Grayscale", hint: "Removes colour and evens out the paper tone." },
  { id: "bw", label: "Black & white", hint: "Hard black text on white paper — best for plain text documents." },
  { id: "highContrast", label: "High contrast", hint: "Strong separation between ink and paper." },
  { id: "cleanup", label: "Document cleanup", hint: "Removes shadows and grey backgrounds, then sharpens the text." },
];

export const SCAN_TARGET_OPTIONS: Array<{ id: ScanTarget; label: string; hint: string }> = [
  { id: "document", label: "Document", hint: "Pages, notes, assignments and forms." },
  { id: "book", label: "Book page", hint: "Relaxed page shape — better for pages near a book spine." },
  { id: "receipt", label: "Receipt", hint: "Long, narrow strips such as bills and receipts." },
  { id: "card", label: "ID / card", hint: "Small cards — searches the whole frame for a neat rectangle." },
];

/** Longest side of the image used for edge detection (OpenCV runs on this copy). */
export const DETECT_MAX_EDGE = 1024;
/** Longest side of the interactive preview the editor renders while you tweak filters. */
export const SCAN_PREVIEW_EDGE = 900;
/** Longest side of each scanned page that goes into an export. */
export const SCAN_PAGE_EDGE = 2400;
/** How many pages one scanning session can hold. */
export const MAX_SCAN_PAGES = 30;

/**
 * Smallest share of the photo a page outline may cover and still be accepted,
 * per document type. Receipts and cards are legitimately small in the frame.
 */
export const SCAN_MIN_QUAD_AREA: Record<ScanTarget, number> = {
  document: 0.1,
  book: 0.1,
  receipt: 0.05,
  card: 0.02,
};

export const SCAN_FORMAT_LABEL: Record<OutputFormat, string> = {
  jpeg: "JPG",
  png: "PNG",
  webp: "WebP",
};
