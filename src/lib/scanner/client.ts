import { ToolError, toToolError } from "../errors";
import { IMAGE_MIME, type ImageKind } from "../files";
import type { OutputFormat } from "../image/types";
import type { ScanAdjustments, ScanFilter } from "./enhance";
import type { Quad } from "./math";
import type {
  DetectResult,
  RenderPayload,
  RenderResult,
  ScannerWorkerRequest,
  ScannerWorkerResponse,
  ScanTarget,
} from "./types";

export interface RenderScanOptions {
  quad: Quad;
  filter: ScanFilter;
  adjust?: ScanAdjustments;
  /** Clockwise rotation applied to the finished page (0, 90, 180 or 270). */
  rotation?: number;
  /** Longest side of the output page. Null keeps the rectified resolution. */
  maxEdge?: number | null;
  output?: { format: OutputFormat; quality?: number };
}

export interface ScannedPage {
  blob: Blob;
  format: OutputFormat;
  mime: string;
  size: number;
  width: number;
  height: number;
  rectifiedWidth: number;
  rectifiedHeight: number;
}

interface PendingEntry {
  resolve: (message: ScannerWorkerResponse) => void;
  reject: (error: Error) => void;
  onProgress?: (value: number, label?: string) => void;
}

let worker: Worker | null = null;
let counter = 0;
const pending = new Map<number, PendingEntry>();

const WORKER_ERROR_MESSAGE =
  "The scanner stopped unexpectedly. Your device may be low on memory — close other tabs and try again.";

function failAll(code: string, message: string): void {
  for (const entry of pending.values()) entry.reject(new ToolError(code, message));
  pending.clear();
}

function getWorker(): Worker | null {
  if (typeof window === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("../../workers/scanner.worker.ts", import.meta.url));
    worker.addEventListener("message", (event: MessageEvent<ScannerWorkerResponse>) => {
      const message = event.data;
      const entry = pending.get(message.id);
      if (!entry) return;

      if (message.type === "progress") {
        entry.onProgress?.(message.value, message.label);
        return;
      }

      pending.delete(message.id);
      if (message.type === "error") {
        entry.reject(new ToolError(message.code ?? "scanner-error", message.message));
        return;
      }
      entry.resolve(message);
    });
    worker.addEventListener("error", (event) => {
      event.preventDefault();
      worker?.terminate();
      worker = null;
      failAll("worker-crashed", WORKER_ERROR_MESSAGE);
    });
    worker.addEventListener("messageerror", () => {
      worker?.terminate();
      worker = null;
      failAll("worker-crashed", "The scanner could not read its own output. Please try again.");
    });
    return worker;
  } catch {
    worker = null;
    return null;
  }
}

/**
 * Cancel every running scan request. The worker is terminated (freeing its
 * memory, including the loaded OpenCV module) and a fresh one starts on the
 * next request.
 */
export function cancelScanProcessing(): void {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  const cancelled = new ToolError("cancelled", "Processing was cancelled.");
  for (const entry of pending.values()) entry.reject(cancelled);
  pending.clear();
}

async function readBytes(source: Blob): Promise<ArrayBuffer> {
  try {
    return await source.arrayBuffer();
  } catch (error) {
    throw toToolError(error, "The selected photo could not be read. Please choose it again.");
  }
}

function postRequest(
  build: (id: number, input: ArrayBuffer) => ScannerWorkerRequest,
  input: ArrayBuffer,
  onProgress?: (value: number, label?: string) => void,
): Promise<ScannerWorkerResponse> {
  const instance = getWorker();
  if (!instance) {
    return Promise.reject(
      new ToolError(
        "no-worker",
        "Your browser could not start the scanner. Please use a current version of Chrome, Firefox, Safari or Edge.",
      ),
    );
  }

  const id = (counter += 1);
  return new Promise<ScannerWorkerResponse>((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    try {
      instance.postMessage(build(id, input), [input]);
    } catch (error) {
      pending.delete(id);
      reject(toToolError(error));
    }
  });
}

/** Find the page outline in a photo. "No outline found" resolves with `detected: false` rather than throwing. */
export async function detectDocumentQuad(
  source: Blob,
  sourceKind: ImageKind,
  target: ScanTarget = "document",
  onProgress?: (value: number, label?: string) => void,
): Promise<DetectResult> {
  const input = await readBytes(source);
  const message = await postRequest(
    (id, bytes) => ({ id, type: "detect", payload: { input: bytes, inputType: IMAGE_MIME[sourceKind], target } }),
    input,
    onProgress,
  );
  if (message.type !== "detected") {
    throw new ToolError("scanner-error", "The scanner returned an unexpected result. Please try again.");
  }
  return message.result;
}

/**
 * Find the page outline, retrying with the whole-frame "card" search when the
 * chosen mode comes back empty. The card pass looks for any neat rectangle
 * anywhere in the photo with a much smaller minimum size, so a page shot at an
 * odd angle or against a busy background still gets a real outline instead of
 * silently falling back to a fixed inset the user then has to drag by hand.
 *
 * Only used on captured photos — the live viewfinder runs the plain detector
 * so it stays cheap enough to poll several times a second.
 */
export async function detectPageOutline(
  source: Blob,
  sourceKind: ImageKind,
  target: ScanTarget = "document",
  onProgress?: (value: number, label?: string) => void,
): Promise<DetectResult> {
  const first = await detectDocumentQuad(source, sourceKind, target, onProgress);
  if (first.detected || target === "card") return first;
  const retry = await detectDocumentQuad(source, sourceKind, "card", onProgress);
  return retry.detected ? retry : first;
}

/** Perspective-correct, enhance and encode one scanned page. */
export async function renderScanPage(
  source: Blob,
  sourceKind: ImageKind,
  options: RenderScanOptions,
  onProgress?: (value: number, label?: string) => void,
): Promise<ScannedPage> {
  const input = await readBytes(source);
  const payload: RenderPayload = {
    input,
    inputType: IMAGE_MIME[sourceKind],
    quad: options.quad,
    filter: options.filter,
    adjust: options.adjust ?? {},
    rotation: options.rotation ?? 0,
    maxEdge: options.maxEdge ?? null,
    output: options.output ?? { format: "jpeg", quality: 0.92 },
  };

  const message = await postRequest((id) => ({ id, type: "render", payload }), input, onProgress);
  if (message.type !== "rendered") {
    throw new ToolError("scanner-error", "The scanner returned an unexpected result. Please try again.");
  }
  const result: RenderResult = message.result;
  return {
    blob: new Blob([result.buffer], { type: result.mime }),
    format: result.format,
    mime: result.mime,
    size: result.size,
    width: result.width,
    height: result.height,
    rectifiedWidth: result.rectifiedWidth,
    rectifiedHeight: result.rectifiedHeight,
  };
}
