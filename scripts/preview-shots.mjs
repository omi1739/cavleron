import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "out");
const SHOTS = path.join(tmpdir(), "student-toolkit-shots");
const FIX = path.join(tmpdir(), "student-toolkit-smoke", "fixtures");

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".xml": "application/xml; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".wasm": "application/wasm" };

const server = createServer((req, res) => {
  try {
    let pathname = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    if (pathname.endsWith("/")) pathname += "index.html";
    const file = path.join(OUT, pathname);
    if (!file.startsWith(OUT) || !statSync(file).isFile()) return void res.writeHead(404).end("nope");
    res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream", "Cache-Control": "no-store" });
    res.end(readFileSync(file));
  } catch {
    res.writeHead(500).end("err");
  }
});
const PORT = await new Promise((r) => server.listen(0, "127.0.0.1", () => r(server.address().port)));
const BASE = `http://127.0.0.1:${PORT}`;

function findChrome() {
  return [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].filter(Boolean).find((c) => existsSync(c));
}

await mkdir(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ["--disable-gpu", "--hide-scrollbars"] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: "block" });
const page = await context.newPage();

async function shot(name, url, after) {
  await page.goto(`${BASE}${url}`, { waitUntil: "load" });
  await page.waitForTimeout(600);
  if (after) await after();
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
  const heading = await page.locator("h1").first().textContent().catch(() => "(no h1)");
  console.log("saved", name, "| url:", page.url(), "| h1:", heading?.trim());
}

await shot("1-home", "/");
await shot("2-image-to-pdf-empty", "/image-to-pdf/");
await shot("3-pdf-category", "/pdf/");
await shot("4-document-scanner", "/document-scanner/");

const photo = path.join(FIX, "photo.jpg");
const logo = path.join(FIX, "logo.png");
if (existsSync(photo) && existsSync(logo)) {
  await shot("5-image-to-pdf-pages", "/image-to-pdf/", async () => {
    await page.locator('input[type="file"]').first().setInputFiles([photo, logo]);
    await page.getByText("Pages in your PDF").waitFor({ timeout: 20000 });
    await page.waitForTimeout(400);
  });
} else {
  console.log("skipped pages shot — fixtures missing (run `npm run smoke` first)");
}

await browser.close();
server.close();
console.log("shots in", SHOTS);
