/**
 * Password protection for PDFs.
 *
 * Encryption runs in its own Web Worker using `pdf-lib-plus-encrypt` (an MIT
 * fork of pdf-lib with AES encryption support). That library can encrypt a
 * PDF but cannot open an encrypted one — decrypting an authorised copy is done
 * separately in the PDF Protect tool with PDF.js and the user's known password.
 */
import { ToolError } from "../errors";

export interface ProtectPermissions {
  printing: boolean;
  copying: boolean;
  modifying: boolean;
  annotating: boolean;
}

export interface ProtectPdfPayload {
  bytes: ArrayBuffer;
  /** Required to open the PDF. */
  userPassword: string;
  /** Optional; defaults to the user password. Avoids restrictions for the owner. */
  ownerPassword?: string;
  permissions: ProtectPermissions;
}

export type ProtectWorkerRequest = { id: number; payload: ProtectPdfPayload };
export type ProtectWorkerResponse =
  | { id: number; type: "progress"; value: number; label?: string }
  | { id: number; type: "done"; buffer: ArrayBuffer; size: number }
  | { id: number; type: "error"; message: string };

let worker: Worker | null = null;
let counter = 0;
let active: {
  resolve: (value: { blob: Blob; size: number }) => void;
  reject: (error: Error) => void;
  onProgress?: (progress: { value: number; label?: string }) => void;
} | null = null;

function getWorker(): Worker {
  if (worker) return worker;
  try {
    worker = new Worker(new URL("../../workers/protect.worker.ts", import.meta.url));
  } catch (error) {
    throw new ToolError("worker-failed", "Your browser could not start the PDF protection worker. Please use a current browser.");
  }
  worker.addEventListener("message", (event: MessageEvent<ProtectWorkerResponse>) => {
    const message = event.data;
    const entry = active;
    if (!entry) return;
    if (message.type === "progress") {
      entry.onProgress?.({ value: message.value, label: message.label });
      return;
    }
    active = null;
    if (message.type === "done") {
      entry.resolve({ blob: new Blob([message.buffer], { type: "application/pdf" }), size: message.size });
    } else {
      entry.reject(new ToolError("protect-failed", message.message));
    }
  });
  worker.addEventListener("error", (event) => {
    event.preventDefault();
    worker?.terminate();
    worker = null;
    active?.reject(new ToolError("worker-crashed", "The PDF protection worker stopped unexpectedly. Close other tabs and try again."));
    active = null;
  });
  return worker;
}

/** Stop any running encryption job and release its worker memory. */
export function cancelProtect(): void {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  active?.reject(new ToolError("cancelled", "Processing was cancelled."));
  active = null;
}

/** Encrypt a PDF with AES using pdf-lib-plus-encrypt in a dedicated worker. */
export function encryptPdf(
  payload: ProtectPdfPayload,
  onProgress?: (progress: { value: number; label?: string }) => void,
): Promise<{ blob: Blob; size: number }> {
  let instance: Worker;
  try {
    instance = getWorker();
  } catch (error) {
    return Promise.reject(error);
  }
  const id = (counter += 1);
  return new Promise((resolve, reject) => {
    active = { resolve, reject, onProgress };
    try {
      instance.postMessage({ id, payload }, [payload.bytes]);
    } catch (error) {
      active = null;
      reject(new ToolError("send-failed", "The PDF could not be sent to the protection worker."));
    }
  });
}

export const PROTECT_LIMITS = {
  MIN_PASSWORD_LENGTH: 4,
  MAX_PASSWORD_LENGTH: 128,
  MAX_PAGES: 1500,
} as const;
