import type { ImageKind } from "../files";
import type { TextToPdfOptions } from "../textpdf/layout";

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
  /** Several output PDFs from one job (PDF split). Empty buffer when used. */
  files?: PdfFileOutput[];
  /** Characters replaced with "?" when no available font could draw them (Text to PDF). */
  replacedCharacters?: string[];
}

export interface PdfFileOutput {
  name: string;
  buffer: ArrayBuffer;
  pageCount: number;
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

/* ───────────────────────────── PDF Split ───────────────────────────── */

export interface ExtractGroup {
  /** File name for the output PDF (no path). */
  name: string;
  /** 1-based page numbers in the source document. */
  pages: number[];
}

export interface ExtractPagesPayload {
  bytes: ArrayBuffer;
  groups: ExtractGroup[];
}

/* ───────────────────────────── Page manager ───────────────────────────── */

export type AssemblePageOp =
  | {
      kind: "source";
      /** 0-based page index in the source PDF. */
      pageIndex: number;
      /** Extra clockwise rotation on top of the page's existing rotation. */
      rotation?: number;
    }
  | { kind: "blank"; widthPt: number; heightPt: number };

export interface AssemblePdfPayload {
  /** Source PDF; may be null when every op is a blank page. */
  bytes: ArrayBuffer | null;
  ops: AssemblePageOp[];
  title?: string;
}

/* ───────────────────────────── Image pages → PDF ───────────────────────────── */

export interface PdfImagePage {
  bytes: ArrayBuffer;
  kind: "jpeg" | "png";
  widthPt: number;
  heightPt: number;
}

export interface ImagePagesPdfPayload {
  pages: PdfImagePage[];
  title?: string;
}

/* ───────────────────────────── Lossless re-save ───────────────────────────── */

export interface OptimizePdfPayload {
  bytes: ArrayBuffer;
}

/* ───────────────────────────── Annotations ───────────────────────────── */

export type PdfAnchor =
  | "top-left"
  | "top-center"
  | "top-right"
  | "middle-left"
  | "center"
  | "middle-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export interface WatermarkSpec {
  text: string;
  /** Font size in points. */
  fontSize: number;
  colorHex: string;
  /** 0.02 – 0.8 */
  opacity: number;
  /** Counter-clockwise angle in degrees. */
  angle: number;
  tile: boolean;
  /** "all" or 1-based page numbers. */
  pages: "all" | number[];
}

export interface PageNumberSpec {
  /** Supports {n} (current page number) and {total} (page count). */
  format: string;
  anchor: PdfAnchor;
  fontSize: number;
  colorHex: string;
  marginMm: number;
  pages: "all" | number[];
  /** Number printed on the first numbered page. */
  startAt: number;
}

export interface TextStampSpec {
  text: string;
  /** 1-based page number. */
  page: number;
  /** Top-left position as a percentage of page width/height. */
  xPct: number;
  yPct: number;
  fontSize: number;
  colorHex: string;
  /** Shrink the text if it would be wider than this share of the page. */
  maxWidthPct: number;
}

export interface RectStampSpec {
  /** 1-based page number. */
  page: number;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  strokeHex: string;
  /** 0 hides the border. */
  strokeWidth: number;
  fillHex: string | null;
  fillOpacity: number;
}

export interface ImageStampSpec {
  /** 1-based page number. */
  page: number;
  xPct: number;
  yPct: number;
  /** Width as a share of the page width; height follows the image's aspect ratio. */
  wPct: number;
  opacity: number;
  bytes: ArrayBuffer;
  kind: "jpeg" | "png";
}

export type AnnotationStamp =
  | { kind: "text"; spec: TextStampSpec }
  | { kind: "rect"; spec: RectStampSpec }
  | { kind: "image"; spec: ImageStampSpec };

export interface AnnotatePdfPayload {
  bytes: ArrayBuffer;
  watermark?: WatermarkSpec | null;
  pageNumbers?: PageNumberSpec | null;
  stamps?: AnnotationStamp[];
  title?: string;
}

/* ───────────────────────────── Text → PDF ───────────────────────────── */

export interface TextToPdfPayload {
  text: string;
  options: TextToPdfOptions;
  title?: string;
}

/* ───────────────────────────── Worker messages ───────────────────────────── */

export type PdfWorkerRequest =
  | { id: number; type: "imagesToPdf"; payload: ImagesToPdfPayload }
  | { id: number; type: "mergePdfs"; payload: MergePdfsPayload }
  | { id: number; type: "idCardPdf"; payload: IdCardPdfPayload }
  | { id: number; type: "extractPages"; payload: ExtractPagesPayload }
  | { id: number; type: "assemblePdf"; payload: AssemblePdfPayload }
  | { id: number; type: "imagePagesPdf"; payload: ImagePagesPdfPayload }
  | { id: number; type: "optimizePdf"; payload: OptimizePdfPayload }
  | { id: number; type: "annotatePdf"; payload: AnnotatePdfPayload }
  | { id: number; type: "textToPdf"; payload: TextToPdfPayload };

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
