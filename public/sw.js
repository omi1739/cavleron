/*
 * Student Toolkit service worker.
 *
 * - Caches only the application's own static assets and pages.
 * - Never caches uploaded files: tools work on Blob/ArrayBuffer data in memory,
 *   which never passes through this worker.
 * - Same-origin GET requests only; cross-origin requests are ignored.
 */
const VERSION = "student-toolkit-v18";
const STATIC_CACHE = `${VERSION}-static`;
const PAGE_CACHE = `${VERSION}-pages`;
const DOWNLOAD_CACHE = "student-toolkit-downloads";
const PRECACHE_URLS = ["/"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(PAGE_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("student-toolkit-") && key !== STATIC_CACHE && key !== PAGE_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/pdf.worker.min.mjs" ||
    url.pathname === "/vendor/opencv.js" ||
    url.pathname.startsWith("/vendor/tesseract/") ||
    url.pathname.startsWith("/fonts/") ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/favicon.ico" ||
    url.pathname === "/og-image.png"
  );
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok && response.type === "basic") {
    cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

/**
 * Serves files prepared by the app under /__download/... as a real download
 * response. This avoids blob: URL downloads, which many mobile browsers and
 * standalone PWAs silently ignore.
 */
async function serveDownload(url) {
  try {
    const cache = await caches.open(DOWNLOAD_CACHE);
    const key = `${url.origin}${url.pathname}`;
    const cached = await cache.match(key);
    if (!cached) {
      return new Response("This download has expired. Go back and create the file again.", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    let name = "download";
    try {
      name = decodeURIComponent(cached.headers.get("X-Download-Filename") || "download");
    } catch {
      name = cached.headers.get("X-Download-Filename") || "download";
    }
    const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    const inline = url.searchParams.get("inline") === "1";
    const headers = new Headers();
    headers.set("Content-Type", cached.headers.get("Content-Type") || "application/octet-stream");
    headers.set(
      "Content-Disposition",
      `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    );
    headers.set("Cache-Control", "no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    // Read the cached blob so the response has a stable, complete body with a
    // Content-Length; streaming cached.body directly can cancel in mobile
    // download managers.
    const body = await cached.blob();
    headers.set("Content-Length", String(body.size));
    return new Response(body, { status: 200, headers });
  } catch {
    return new Response("The download could not be prepared.", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === "basic") {
      cache.put(request, response.clone()).catch(() => undefined);
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    const home = await cache.match("/");
    if (home) return home;
    return new Response(
      "<!doctype html><title>Offline — Student Toolkit</title><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><body style=\"font-family:system-ui;padding:2rem;line-height:1.6\"><h1>You are offline</h1><p>This page has not been saved for offline use yet. Reconnect and try again.</p><p><a href=\"/\">Student Toolkit home</a></p></body>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}

// Lets pages detect that this worker version supports /__download/ relaying
// (an older active worker would ignore the probe and the page falls back to a
// blob link instead of navigating to a missing path).
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "student-toolkit:relay-check" && event.ports[0]) {
    event.ports[0].postMessage({ ok: true, version: VERSION });
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  if (url.pathname.startsWith("/__download/")) {
    event.respondWith(serveDownload(url));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(cacheFirst(request));
  }
});
