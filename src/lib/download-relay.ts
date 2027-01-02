import { sanitizeFilename } from "./format";

/**
 * Downloads relayed through the service worker as a real same-origin URL.
 *
 * Mobile browsers, standalone PWAs and in-app browsers often ignore or block
 * `blob:` anchor downloads, even on a fresh tap. A plain https URL handled by
 * the service worker with `Content-Disposition: attachment` behaves like a
 * normal file download (and the `?inline=1` variant opens the browser's file
 * viewer). When a service worker is not available the UI falls back to the
 * blob URL.
 */
const DOWNLOAD_CACHE = "student-toolkit-downloads";
const RELAY_PREFIX = "/__download/";
const CLEANUP_AFTER_MS = 10 * 60 * 1000;

export interface RelayLinks {
  /** Same-origin URL that downloads the file with its real filename. */
  download: string;
  /** Same-origin URL served inline so the browser can open its viewer. */
  open: string;
  /** Removes the cached file immediately (optional early cleanup). */
  release: () => void;
}

function randomId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch {
    // Fall through to the timestamp-based id.
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function waitForController(timeoutMs = 500): Promise<ServiceWorker | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  const container = navigator.serviceWorker;
  if (!container) return null;
  if (container.controller) return container.controller;
  try {
    return await new Promise<ServiceWorker | null>((resolve) => {
      let settled = false;
      const finish = (value: ServiceWorker | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        container.removeEventListener("controllerchange", onChange);
        resolve(value);
      };
      const onChange = () => finish(container.controller);
      const timer = window.setTimeout(() => finish(container.controller), timeoutMs);
      container.addEventListener("controllerchange", onChange);
      container.ready
        .then(() => finish(container.controller))
        .catch(() => finish(null));
    });
  } catch {
    return null;
  }
}

/** Confirms the active worker implements the download relay, not a stale one. */
async function hasRelaySupport(timeoutMs = 500): Promise<boolean> {
  const controller = await waitForController(timeoutMs);
  if (!controller) return false;
  try {
    return await new Promise<boolean>((resolve) => {
      const channel = new MessageChannel();
      let settled = false;
      const finish = (value: boolean) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        channel.port1.onmessage = null;
        if (channel.port1) channel.port1.close?.();
        resolve(value);
      };
      const timer = window.setTimeout(() => finish(false), timeoutMs);
      channel.port1.onmessage = (event: MessageEvent) => finish(Boolean(event.data && event.data.ok));
      channel.port1.start?.();
      controller.postMessage({ type: "student-toolkit:relay-check" }, [channel.port2]);
    });
  } catch {
    return false;
  }
}

export async function createRelayLinks(blob: Blob, filename: string): Promise<RelayLinks | null> {
  if (typeof window === "undefined" || typeof caches === "undefined") return null;
  if (!(await hasRelaySupport())) return null;
  try {
    const safeName = sanitizeFilename(filename, "download");
    const id = randomId();
    const path = `${RELAY_PREFIX}${id}/${encodeURIComponent(safeName)}`;
    const download = new URL(path, window.location.origin).href;
    const open = `${download}?inline=1`;
    const cache = await caches.open(DOWNLOAD_CACHE);
    const headers = new Headers({
      "Content-Type": blob.type || "application/octet-stream",
      "X-Download-Filename": encodeURIComponent(safeName),
    });
    await cache.put(download, new Response(blob, { status: 200, headers }));
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      window.clearTimeout(timer);
      void caches
        .open(DOWNLOAD_CACHE)
        .then((opened) => opened.delete(download))
        .catch(() => undefined);
    };
    const timer = window.setTimeout(release, CLEANUP_AFTER_MS);
    return { download, open, release };
  } catch {
    return null;
  }
}
