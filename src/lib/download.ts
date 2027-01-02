import { sanitizeFilename } from "./format";

/**
 * Trigger a browser download for a Blob.
 *
 * The anchor is kept in the DOM (off-screen, not display:none) for a short
 * while because mobile Safari can silently cancel a blob download if the
 * anchor is hidden or removed synchronously inside the click. `target` is set
 * so a browser that ignores `download` opens the file in a new tab instead of
 * replacing the tool page.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = sanitizeFilename(filename, "download");
  anchor.target = "_blank";
  anchor.rel = "noopener";
  anchor.style.position = "fixed";
  anchor.style.left = "-9999px";
  anchor.style.top = "0";
  anchor.style.width = "1px";
  anchor.style.height = "1px";
  anchor.style.opacity = "0.01";
  anchor.setAttribute("aria-hidden", "true");
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 30_000);
}

/**
 * Attempt an automatic download only where browsers reliably allow it after
 * async work (desktop). On phones, tablets and in-app browsers the export UI
 * shows a full-screen "ready" sheet instead, and a fresh tap on its native
 * download / share button performs the save without being silently blocked.
 */
export function autoDownloadBlob(blob: Blob, filename: string): void {
  if (!prefersNativeShare()) downloadBlob(blob, filename);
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

const IN_APP_BROWSER_PATTERN =
  /FBAN|FBAV|FB_IAB|Messenger|Instagram|Threads|Line\/|MicroMessenger|; wv\b|WebView|Twitter|Telegram|Viber|WhatsApp|Snapchat|TikTok|BytedanceWebview|musical_ly|LinkedInApp|Pinterest|Reddit|Discord|Slack|Teams|KakaoTalk|Zalo|Tumblr|VKApp|OKApp|GSA\/|imo\b/i;

/**
 * True for the built-in WebViews of apps such as Facebook, Messenger,
 * Instagram, Telegram, WhatsApp, Viber, LINE, X/Twitter, TikTok, LinkedIn,
 * Snapchat, Pinterest and the Google app. Those WebViews usually block blob
 * downloads, so the UI offers Share / Save and an external-browser hint.
 */
export function looksLikeInAppBrowser(userAgent: string): boolean {
  if (!userAgent) return false;
  return IN_APP_BROWSER_PATTERN.test(userAgent);
}

export function isInAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return looksLikeInAppBrowser(navigator.userAgent || "");
}

export function isTouchDevice(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (navigator.maxTouchPoints ?? 0) > 0 || window.matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

/** True when the native share/save sheet is usually the most reliable way to save a file. */
export function prefersNativeShare(): boolean {
  return isInAppBrowser() || isStandalonePwa() || isTouchDevice();
}

/** Copy text to the clipboard with a legacy fallback for older WebViews. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Permission denied or insecure context — try the legacy path below.
  }
  try {
    if (typeof document === "undefined") return false;
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    area.style.top = "0";
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/** True when this browser can share a real file through the native share sheet. */
export function canShareFile(blob: Blob, filename: string): boolean {
  try {
    if (typeof navigator === "undefined" || typeof File === "undefined") return false;
    const share = (navigator as Navigator & { canShare?: (data: ShareData) => boolean }).canShare;
    if (typeof navigator.share !== "function" || typeof share !== "function") return false;
    const file = new File([blob], sanitizeFilename(filename, "download"), {
      type: blob.type || "application/octet-stream",
    });
    return share.call(navigator, { files: [file] });
  } catch {
    return false;
  }
}

/**
 * Open the phone's native share/save sheet for a file — lets users save a PDF
 * to Files/Drive even when a browser blocks blob downloads (e.g. in-app
 * browsers or standalone PWAs). Returns false when sharing is unavailable or
 * failed for a reason other than the user closing the sheet.
 */
export async function shareFile(blob: Blob, filename: string, title?: string): Promise<boolean> {
  try {
    if (typeof navigator === "undefined" || typeof navigator.share !== "function" || typeof File === "undefined") {
      return false;
    }
    const file = new File([blob], sanitizeFilename(filename, "download"), {
      type: blob.type || "application/octet-stream",
    });
    const share = (navigator as Navigator & { canShare?: (data: ShareData) => boolean }).canShare;
    if (typeof share === "function" && !share.call(navigator, { files: [file] })) return false;
    await navigator.share({ files: [file], title: title ?? filename });
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return true;
    return false;
  }
}
