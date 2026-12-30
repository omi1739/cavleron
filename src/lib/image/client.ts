import { ToolError, toToolError } from "../errors";
import { IMAGE_MIME, type ImageKind } from "../files";
import type {
  Adjustments,
  CleanOptions,
  CropArea,
  ImageOpResult,
  ImageWorkerRequest,
  ImageWorkerResponse,
  OutputFormat,
} from "./types";

export interface ProcessImageOptions {
  rotate?: number;
  flipH?: boolean;
  flipV?: boolean;
  crop?: CropArea | null;
  clean?: CleanOptions | null;
  adjust?: Adjustments | null;
  background?: string | null;
  resize?: { width: number; height: number } | null;
  maxWidth?: number | null;
  maxHeight?: number | null;
  output: { format: OutputFormat; quality?: number };
  targetBytes?: number | null;
}

export interface ProcessedImage {
  blob: Blob;
  format: OutputFormat;
  mime: string;
  size: number;
  width: number;
  height: number;
  preparedWidth: number;
  preparedHeight: number;
  originalWidth: number;
  originalHeight: number;
  quality: number;
  scale: number;
  targetMet: boolean;
  degraded: boolean;
  warnings: string[];
}

interface PendingRequest {
  resolve: (result: ImageOpResult) => void;
  reject: (error: Error) => void;
  onProgress?: (value: number) => void;
}

interface QueuedTask {
  source: Blob;
  sourceKind: ImageKind;
  options: ProcessImageOptions;
  onProgress?: (value: number) => void;
  resolve: (result: ProcessedImage) => void;
  reject: (error: Error) => void;
  started: boolean;
  requestId: number | null;
}

let worker: Worker | null = null;
let counter = 0;
const pending = new Map<number, PendingRequest>();
const queue: QueuedTask[] = [];
let active: QueuedTask | null = null;

const WORKER_ERROR_MESSAGE =
  "The image processor stopped unexpectedly. Your device may be low on memory — close other tabs and try again.";

function failAll(message: string, code: string): void {
  for (const entry of pending.values()) {
    entry.reject(new ToolError(code, message));
  }
  pending.clear();
  for (const task of queue) {
    task.reject(new ToolError(code, message));
  }
  queue.length = 0;
  if (active) {
    active.reject(new ToolError(code, message));
    active = null;
  }
}

function getWorker(): Worker | null {
  if (typeof window === "undefined") return null;
  if (worker) return worker;

  try {
    worker = new Worker(new URL("../../workers/image.worker.ts", import.meta.url));
    worker.addEventListener("message", (event: MessageEvent<ImageWorkerResponse>) => {
      const message = event.data;
      const entry = pending.get(message.id);
      if (!entry) return;

      if (message.type === "progress") {
        entry.onProgress?.(message.value);
        return;
      }

      pending.delete(message.id);
      if (message.type === "done") {
        entry.resolve(message.result);
      } else {
        entry.reject(new ToolError(message.code ?? "process-error", message.message));
      }
    });
    worker.addEventListener("error", (event) => {
      event.preventDefault();
      worker?.terminate();
      worker = null;
      failAll(WORKER_ERROR_MESSAGE, "worker-crashed");
    });
    worker.addEventListener("messageerror", () => {
      worker?.terminate();
      worker = null;
      failAll(WORKER_ERROR_MESSAGE, "worker-crashed");
    });
    return worker;
  } catch {
    worker = null;
    return null;
  }
}

function toProcessedImage(result: ImageOpResult): ProcessedImage {
  return {
    blob: new Blob([result.buffer], { type: result.mime }),
    format: result.format,
    mime: result.mime,
    size: result.size,
    width: result.width,
    height: result.height,
    preparedWidth: result.preparedWidth,
    preparedHeight: result.preparedHeight,
    originalWidth: result.originalWidth,
    originalHeight: result.originalHeight,
    quality: result.quality,
    scale: result.scale,
    targetMet: result.targetMet,
    degraded: result.degraded,
    warnings: result.warnings,
  };
}

function pump(): void {
  if (active || queue.length === 0) return;
  const task = queue.shift() as QueuedTask;
  active = task;
  task.started = true;

  const instance = getWorker();
  if (!instance) {
    active = null;
    task.reject(
      new ToolError(
        "no-worker",
        "Your browser could not start the image processor. Please use a current version of Chrome, Firefox, Safari or Edge.",
      ),
    );
    pump();
    return;
  }

  void (async () => {
    try {
      let input: ArrayBuffer;
      try {
        input = await task.source.arrayBuffer();
      } catch (error) {
        throw toToolError(error, "The selected image could not be read. Please choose it again.");
      }
      // The tool may have been cancelled while the file was being read.
      if (active !== task) return;

      const id = (counter += 1);
      task.requestId = id;

      const processed = await new Promise<ProcessedImage>((resolve, reject) => {
        pending.set(id, {
          onProgress: task.onProgress,
          resolve: (result) => resolve(toProcessedImage(result)),
          reject,
        });

        const request: ImageWorkerRequest = {
          id,
          type: "process",
          payload: { ...task.options, input, inputType: IMAGE_MIME[task.sourceKind] },
        };
        try {
          instance.postMessage(request, [input]);
        } catch (error) {
          pending.delete(id);
          reject(toToolError(error));
        }
      });

      if (active === task) active = null;
      task.resolve(processed);
    } catch (error) {
      if (active === task) active = null;
      task.reject(error instanceof Error ? error : toToolError(error));
    } finally {
      pump();
    }
  })();
}

/**
 * Cancel every queued and running image operation. The worker is terminated
 * (freeing its memory immediately) and a fresh one starts on the next request.
 */
export function cancelImageProcessing(): void {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  const cancelled = new ToolError("cancelled", "Processing was cancelled.");
  for (const entry of pending.values()) entry.reject(cancelled);
  pending.clear();
  // Let a task that is still reading its file notice the cancellation.
  const running = active;
  active = null;
  for (const task of queue) task.reject(cancelled);
  queue.length = 0;
  if (running) running.reject(cancelled);
}

/**
 * Process an image in the background worker. The input Blob is not modified.
 * Requests are queued so only one full-resolution image is processed at a time.
 */
export function processImage(
  source: Blob,
  sourceKind: ImageKind,
  options: ProcessImageOptions,
  onProgress?: (value: number) => void,
): Promise<ProcessedImage> {
  return new Promise<ProcessedImage>((resolve, reject) => {
    queue.push({ source, sourceKind, options, onProgress, resolve, reject, started: false, requestId: null });
    pump();
  });
}
