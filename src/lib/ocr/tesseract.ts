/**
 * Shared Tesseract.js bootstrap.
 *
 * The OCR tool and the scanner's "recognize text" action need exactly the same
 * setup: language models are served from this site's own `/vendor/` directory,
 * the worker is never given a blob URL (the CSP forbids it), progress is
 * reported as 0–1 model progress, and the caller always terminates the worker
 * it asked for.
 */

export type OcrLanguage = "eng" | "ben" | "eng+ben";

export interface OcrWorker {
  recognize(image: HTMLCanvasElement | File | Blob): Promise<{ data: { text: string; confidence: number } }>;
  terminate(): Promise<unknown>;
}

export interface CreateOcrWorkerOptions {
  language: OcrLanguage;
  /** Model/recognising progress, 0–1. */
  onProgress?: (value: number) => void;
  /** Return true to abort as soon as the worker is ready. */
  isCancelled?: () => boolean;
}

export const OCR_LANGUAGE_OPTIONS: Array<{ value: OcrLanguage; label: string }> = [
  { value: "eng", label: "English" },
  { value: "ben", label: "Bangla" },
  { value: "eng+ben", label: "Both" },
];

/** Thrown when a run is cancelled before or during startup. */
export class OcrCancelledError extends Error {
  constructor() {
    super("Text recognition was cancelled.");
    this.name = "OcrCancelledError";
  }
}

export function isOcrCancelled(error: unknown): boolean {
  return error instanceof OcrCancelledError;
}

/**
 * Load the local OCR engine for one language and return it ready to use.
 * The language data is fetched from this site only, so the first run caches
 * the model in the browser and later runs start much faster.
 */
export async function createOcrWorker({
  language,
  onProgress,
  isCancelled,
}: CreateOcrWorkerOptions): Promise<OcrWorker> {
  const tesseract = await import("tesseract.js");
  if (isCancelled?.()) throw new OcrCancelledError();

  const worker = (await tesseract.createWorker(language, 1, {
    workerPath: "/vendor/tesseract/worker.min.js",
    corePath: "/vendor/tesseract/core",
    langPath: "/vendor/tesseract/lang",
    gzip: true,
    workerBlobURL: false,
    logger: (message: { status?: string; progress?: number }) => {
      if (message.status === "recognizing text" && typeof message.progress === "number") {
        onProgress?.(message.progress);
      }
    },
  })) as unknown as OcrWorker;

  // The run may have been cancelled while the model was still loading.
  if (isCancelled?.()) {
    await worker.terminate().catch(() => undefined);
    throw new OcrCancelledError();
  }
  return worker;
}
