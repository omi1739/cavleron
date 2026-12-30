/**
 * Lazy loader for PDF.js. Only called from interactive PDF tools, so the
 * library is downloaded the first time a user opens or merges a PDF.
 *
 * Uses PDF.js's "legacy" build so it keeps working in browsers that do not
 * ship the newest JavaScript built-ins (Chrome 136, Safari 18, etc.).
 */
type PdfJsModule = typeof import("pdfjs-dist");

let pdfjsPromise: Promise<PdfJsModule> | null = null;

export function loadPdfJs(): Promise<PdfJsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist/legacy/build/pdf.mjs")
      .then((pdfjs) => {
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        return pdfjs;
      })
      .catch((error) => {
        pdfjsPromise = null;
        throw error;
      });
  }
  return pdfjsPromise;
}

/** Turn a PDF.js loading error into a clear, user-safe message. */
export function describePdfOpenError(error: unknown, name: string): string {
  const errorName = error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : "";
  if (errorName === "PasswordException" || /password/i.test(message)) {
    return `“${name}” is password-protected or encrypted. Remove the password in a PDF app you trust, then add the unlocked copy.`;
  }
  if (errorName === "InvalidPDFException") {
    return `“${name}” could not be opened as a PDF. It may be damaged or not a real PDF file.`;
  }
  if (errorName === "MissingPDFException") {
    return `“${name}” could not be read. If it was moved, renamed or is still downloading, choose it again.`;
  }
  return `“${name}” could not be opened. It may be damaged or use a PDF feature this browser cannot read.`;
}
