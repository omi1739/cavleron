import { sanitizeFilename } from "./format";

/** Trigger a browser download for a Blob. Uses a temporary object URL and cleans it up. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = sanitizeFilename(filename, "download");
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Give the browser a moment to start the download before releasing the URL.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function downloadText(text: string, filename: string, type = "text/plain;charset=utf-8"): void {
  downloadBlob(new Blob([text], { type }), filename);
}

/** Download several blobs one after another with a small gap (browsers may ask once for permission). */
export async function downloadBlobsSequentially(
  items: Array<{ blob: Blob; filename: string }>,
  gapMs = 350,
): Promise<void> {
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    downloadBlob(item.blob, item.filename);
    if (index < items.length - 1) {
      await new Promise((resolve) => window.setTimeout(resolve, gapMs));
    }
  }
}
