import { ToolError, toToolError } from "../errors";
import type {
  AnnotatePdfPayload,
  AssemblePageOp,
  ExtractGroup,
  IdCardPdfOptions,
  IdCardSide,
  ImagesToPdfInput,
  ImagesToPdfOptions,
  MergePagePayload,
  MergeSourcePayload,
  PdfExportResult,
  PdfImagePage,
  PdfWorkerRequest,
  PdfWorkerResponse,
  TextToPdfPayload,
} from "./types";

export interface PdfProgress {
  value: number;
  label?: string;
}

export interface PdfFileResult {
  blob: Blob;
  pageCount: number;
  size: number;
}

export interface PdfMultiFileResult {
  files: Array<{ name: string; blob: Blob; pageCount: number; size: number }>;
  pageCount: number;
}

interface PendingEntry {
  resolve: (result: PdfExportResult) => void;
  reject: (error: Error) => void;
  onProgress?: (progress: PdfProgress) => void;
}

let worker: Worker | null = null;
let counter = 0;
const pending = new Map<number, PendingEntry>();

function failAll(code: string, message: string): void {
  for (const entry of pending.values()) {
    entry.reject(new ToolError(code, message));
  }
  pending.clear();
}

function getWorker(): Worker {
  if (worker) return worker;
  try {
    worker = new Worker(new URL("../../workers/pdf.worker.ts", import.meta.url));
  } catch (error) {
    throw toToolError(error, "Your browser could not start the PDF processor. Please use a current browser.");
  }
  worker.addEventListener("message", (event: MessageEvent<PdfWorkerResponse>) => {
    const message = event.data;
    const entry = pending.get(message.id);
    if (!entry) return;
    if (message.type === "progress") {
      entry.onProgress?.({ value: message.value, label: message.label });
      return;
    }
    pending.delete(message.id);
    if (message.type === "done") {
      entry.resolve(message.result);
    } else {
      entry.reject(new ToolError(message.code ?? "pdf-error", message.message));
    }
  });
  worker.addEventListener("error", (event) => {
    event.preventDefault();
    worker?.terminate();
    worker = null;
    failAll(
      "worker-crashed",
      "The PDF tool stopped unexpectedly. Your device may be low on memory — close other tabs and try again.",
    );
  });
  worker.addEventListener("messageerror", () => {
    worker?.terminate();
    worker = null;
    failAll("worker-crashed", "The PDF tool could not read its own output. Please try again.");
  });
  return worker;
}

function toFileResult(result: PdfExportResult): PdfFileResult {
  return {
    blob: new Blob([result.buffer], { type: "application/pdf" }),
    pageCount: result.pageCount,
    size: result.size,
  };
}

function postRaw<T extends PdfWorkerRequest>(
  build: (id: number) => T,
  transfer: Transferable[],
  onProgress?: (progress: PdfProgress) => void,
): Promise<PdfExportResult> {
  let instance: Worker;
  try {
    instance = getWorker();
  } catch (error) {
    return Promise.reject(error);
  }

  const id = (counter += 1);
  return new Promise<PdfExportResult>((resolve, reject) => {
    pending.set(id, { onProgress, resolve, reject });
    try {
      instance.postMessage(build(id), transfer);
    } catch (error) {
      pending.delete(id);
      reject(toToolError(error));
    }
  });
}

async function post<T extends PdfWorkerRequest>(
  build: (id: number) => T,
  transfer: Transferable[],
  onProgress?: (progress: PdfProgress) => void,
): Promise<PdfFileResult> {
  return toFileResult(await postRaw(build, transfer, onProgress));
}

/** Cancel any running PDF job by terminating the worker (its memory is freed immediately). */
export function cancelPdfProcessing(): void {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  const cancelled = new ToolError("cancelled", "Processing was cancelled.");
  for (const entry of pending.values()) entry.reject(cancelled);
  pending.clear();
}

export function createPdfFromImages(
  images: ImagesToPdfInput[],
  options: ImagesToPdfOptions,
  onProgress?: (progress: PdfProgress) => void,
): Promise<PdfFileResult> {
  const transfer = images.map((image) => image.bytes);
  return post((id) => ({ id, type: "imagesToPdf", payload: { images, options } }), transfer, onProgress);
}

export function mergePdfs(
  documents: MergeSourcePayload[],
  pages: MergePagePayload[],
  onProgress?: (progress: PdfProgress) => void,
): Promise<PdfFileResult> {
  const transfer = documents.map((doc) => doc.bytes);
  return post((id) => ({ id, type: "mergePdfs", payload: { documents, pages } }), transfer, onProgress);
}

/** Place the front (and optional back) of an ID card on a PDF page or on separate pages. */
export function createIdCardPdf(
  front: IdCardSide,
  back: IdCardSide | null,
  options: IdCardPdfOptions,
  onProgress?: (progress: PdfProgress) => void,
): Promise<PdfFileResult> {
  const transfer = [front.bytes];
  if (back) transfer.push(back.bytes);
  return post(
    (id) => ({ id, type: "idCardPdf", payload: { front, back, options } }),
    transfer,
    onProgress,
  );
}

/** Extract one or more page groups from a PDF. Each group becomes its own PDF file. */
export async function extractPdfPages(
  bytes: ArrayBuffer,
  groups: ExtractGroup[],
  onProgress?: (progress: PdfProgress) => void,
): Promise<PdfMultiFileResult> {
  const raw = await postRaw((id) => ({ id, type: "extractPages", payload: { bytes, groups } }), [bytes], onProgress);
  const files = (raw.files ?? []).map((file) => ({
    name: file.name,
    blob: new Blob([file.buffer], { type: "application/pdf" }),
    pageCount: file.pageCount,
    size: file.size,
  }));
  return { files, pageCount: raw.pageCount };
}

/** Assemble a PDF from page operations: keep, reorder, rotate and duplicate source pages, or add blank pages. */
export function assemblePdf(
  bytes: ArrayBuffer | null,
  ops: AssemblePageOp[],
  title: string | undefined,
  onProgress?: (progress: PdfProgress) => void,
): Promise<PdfFileResult> {
  const transfer: Transferable[] = bytes ? [bytes] : [];
  return post((id) => ({ id, type: "assemblePdf", payload: { bytes, ops, title } }), transfer, onProgress);
}

/** Build a PDF whose pages are full-bleed images with exact point dimensions. */
export function createPdfFromImagePages(
  pages: PdfImagePage[],
  title: string | undefined,
  onProgress?: (progress: PdfProgress) => void,
): Promise<PdfFileResult> {
  return post(
    (id) => ({ id, type: "imagePagesPdf", payload: { pages, title } }),
    pages.map((page) => page.bytes),
    onProgress,
  );
}

/** Re-save a PDF with a compacted cross-reference table (lossless for page content). */
export function optimizePdf(bytes: ArrayBuffer, onProgress?: (progress: PdfProgress) => void): Promise<PdfFileResult> {
  return post((id) => ({ id, type: "optimizePdf", payload: { bytes } }), [bytes], onProgress);
}

/** Add watermarks, page numbers and text/shape/image annotations to a PDF. */
export function annotatePdf(
  payload: AnnotatePdfPayload,
  onProgress?: (progress: PdfProgress) => void,
): Promise<PdfFileResult> {
  const transfer: Transferable[] = [payload.bytes];
  for (const stamp of payload.stamps ?? []) {
    if (stamp.kind === "image") transfer.push(stamp.spec.bytes);
  }
  return post((id) => ({ id, type: "annotatePdf", payload }), transfer, onProgress);
}

/** Build a selectable-text PDF with English and Bangla support inside the PDF worker. */
export async function createTextPdf(
  payload: TextToPdfPayload,
  onProgress?: (progress: PdfProgress) => void,
): Promise<PdfFileResult & { replacedCharacters: string[] }> {
  const raw = await postRaw((id) => ({ id, type: "textToPdf", payload }), [], onProgress);
  return {
    ...toFileResult(raw),
    replacedCharacters: raw.replacedCharacters ?? [],
  };
}
