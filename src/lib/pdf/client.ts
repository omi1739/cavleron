import { ToolError, toToolError } from "../errors";
import type {
  IdCardPdfOptions,
  IdCardSide,
  ImagesToPdfInput,
  ImagesToPdfOptions,
  MergePagePayload,
  MergeSourcePayload,
  PdfExportResult,
  PdfWorkerRequest,
  PdfWorkerResponse,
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

function post<T extends PdfWorkerRequest>(
  build: (id: number) => T,
  transfer: Transferable[],
  onProgress?: (progress: PdfProgress) => void,
): Promise<PdfFileResult> {
  let instance: Worker;
  try {
    instance = getWorker();
  } catch (error) {
    return Promise.reject(error);
  }

  const id = (counter += 1);
  return new Promise<PdfFileResult>((resolve, reject) => {
    pending.set(id, {
      onProgress,
      resolve: (result) => resolve(toFileResult(result)),
      reject,
    });
    try {
      instance.postMessage(build(id), transfer);
    } catch (error) {
      pending.delete(id);
      reject(toToolError(error));
    }
  });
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
