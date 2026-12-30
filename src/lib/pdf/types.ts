import type { ImageKind } from "../files";

/* ───────────────────────────── Images → PDF ───────────────────────────── */

export type PdfPageSizeOption = "a4" | "letter" | "a3" | "original";
export type PdfOrientationOption = "auto" | "portrait" | "landscape";
export type PdfImageQuality = "original" | "high" | "medium" | "low";

export interface ImagesToPdfOptions {
  pageSize: PdfPageSizeOption;
  orientation: PdfOrientationOption;
  /** Margin on every side, in millimetres. */
  marginMm: number;
  quality: PdfImageQuality;
}

export interface ImagesToPdfInput {
  id: string;
  bytes: ArrayBuffer;
  kind: ImageKind;
  width: number;
  height: number;
  /** Clockwise rotation: 0, 90, 180 or 270. */
  rotation: number;
}

export interface ImagesToPdfPayload {
  images: ImagesToPdfInput[];
  options: ImagesToPdfOptions;
}

export interface PdfExportResult {
  buffer: ArrayBuffer;
  pageCount: number;
  /** Final byte length (same as buffer.byteLength, kept for convenience). */
  size: number;
}

/* ───────────────────────────── PDF Merge ───────────────────────────── */

export interface MergeSourcePayload {
  id: string;
  name: string;
  bytes: ArrayBuffer;
  pageCount: number;
}

export interface MergePagePayload {
  docId: string;
  /** 1-based page number in the source document. */
  pageNumber: number;
  /** Extra clockwise rotation to add on top of the page's existing rotation. */
  rotation: number;
}

export interface MergePdfsPayload {
  documents: MergeSourcePayload[];
  pages: MergePagePayload[];
}

/* ───────────────────────────── ID card → PDF ───────────────────────────── */

export type IdCardLayout = "single" | "separate";

export interface IdCardSide {
  bytes: ArrayBuffer;
  kind: ImageKind;
  /** Pixel size of the embedded image (used to keep its aspect ratio). */
  width: number;
  height: number;
  /** Extra clockwise rotation for this side (0, 90, 180 or 270). */
  rotation?: number;
}

export interface IdCardPdfOptions {
  pageSize: Exclude<PdfPageSizeOption, "original">;
  orientation: "portrait" | "landscape";
  marginMm: number;
  quality: PdfImageQuality;
  /** "single" places front and back on one page; "separate" gives each side its own page. */
  layout: IdCardLayout;
}

export interface IdCardPdfPayload {
  front: IdCardSide;
  back?: IdCardSide | null;
  options: IdCardPdfOptions;
}

/* ───────────────────────────── Worker messages ───────────────────────────── */

export type PdfWorkerRequest =
  | { id: number; type: "imagesToPdf"; payload: ImagesToPdfPayload }
  | { id: number; type: "mergePdfs"; payload: MergePdfsPayload }
  | { id: number; type: "idCardPdf"; payload: IdCardPdfPayload };

export type PdfWorkerResponse =
  | { id: number; type: "progress"; value: number; label?: string }
  | { id: number; type: "done"; result: PdfExportResult }
  | { id: number; type: "error"; message: string; code?: string };

export const PAGE_SIZE_LABEL: Record<PdfPageSizeOption, string> = {
  a4: "A4",
  letter: "US Letter",
  a3: "A3",
  original: "Original (image size)",
};
