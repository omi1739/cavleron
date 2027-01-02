#!/usr/bin/env node
/**
 * Releases 1–6 smoke test.
 *
 * Serves the exported `out/` folder, drives a real Chrome/Chromium through every
 * tool, downloads the results and checks the actual files (dimensions, magic
 * bytes, page counts, rotations, transparency, text). Run `npm run build` first.
 *
 * Usage:
 *   npm run smoke
 *   CHROME_PATH="C:/path/to/chrome.exe" npm run smoke
 */
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { chromium } from "playwright-core";
import { PDFDocument, PDFDict, PDFName, StandardFonts, degrees, rgb } from "pdf-lib";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "out");
const WORK = path.join(tmpdir(), "student-toolkit-smoke");
const FIX = path.join(WORK, "fixtures");
const DL = path.join(WORK, "downloads");

/** Canonical origin, read from the app so the checks can never drift from it. */
const SITE_URL = /url:\s*"(https:\/\/[^"]+)"/.exec(
  readFileSync(path.join(ROOT, "src", "lib", "site.ts"), "utf8"),
)?.[1];
if (!SITE_URL) {
  console.error("Could not read siteConfig.url from src/lib/site.ts");
  process.exit(1);
}

if (!existsSync(path.join(OUT, "index.html"))) {
  console.error("No export found in out/. Run `npm run build` first.");
  process.exit(1);
}

/* ───────────────────────────── Static server ───────────────────────────── */

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".gz": "application/gzip",
  ".wasm": "application/wasm",
  ".pdf": "application/pdf",
};

// Mirrors public/_headers (without HTTPS-only upgrade-insecure-requests) so the
// smoke run proves the shipped CSP does not break workers, blobs or PDF.js.
const CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

const server = createServer(async (req, res) => {
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  try {
    const url = new URL(req.url, "http://localhost");
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith("/")) pathname += "index.html";
    let filePath = path.normalize(path.join(OUT, pathname));
    if (!filePath.startsWith(OUT)) {
      res.writeHead(403).end("Forbidden");
      return;
    }
    if (!existsSync(filePath) && !path.extname(filePath)) {
      const dirIndex = path.join(filePath, "index.html");
      if (existsSync(dirIndex)) filePath = dirIndex;
    }
    if (!existsSync(filePath) || !path.extname(filePath)) {
      const notFound = path.join(OUT, "404.html");
      res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
      res.end(existsSync(notFound) ? await readFile(notFound) : "Not found");
      return;
    }
    const body = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath).toLowerCase()] ?? "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(body);
  } catch (error) {
    res.writeHead(500).end(String(error));
  }
});

const port = await new Promise((resolve) => {
  server.listen(0, "127.0.0.1", () => resolve(server.address().port));
});
const BASE = `http://127.0.0.1:${port}`;

/* ───────────────────────────── Small helpers ───────────────────────────── */

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error("No Chrome/Edge found. Set CHROME_PATH to a Chromium-based browser.");
  return found;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function until(fn, { timeout = 15000, interval = 100, message = "condition" } = {}) {
  const started = Date.now();
  let lastError;
  while (Date.now() - started < timeout) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  throw new Error(`Timed out waiting for ${message}${lastError ? ` (${lastError.message})` : ""}`);
}

async function saveDataUrl(dataUrl, file) {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  await writeFile(file, Buffer.from(base64, "base64"));
}

/* ───────────────────────────── Image inspection ───────────────────────────── */

function jpegSize(bytes) {
  assert(bytes[0] === 0xff && bytes[1] === 0xd8, "not a JPEG");
  let i = 2;
  while (i < bytes.length) {
    if (bytes[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = bytes[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const length = bytes.readUInt16BE(i + 2);
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) return { height: bytes.readUInt16BE(i + 5), width: bytes.readUInt16BE(i + 7) };
    i += 2 + length;
  }
  throw new Error("JPEG dimensions not found");
}

function decodePng(bytes) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  assert(signature.every((b, i) => bytes[i] === b), "not a PNG");
  let pos = 8;
  let ihdr = null;
  const idat = [];
  while (pos < bytes.length) {
    const len = bytes.readUInt32BE(pos);
    const type = bytes.toString("ascii", pos + 4, pos + 8);
    const data = bytes.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") ihdr = data;
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  const width = ihdr.readUInt32BE(0);
  const height = ihdr.readUInt32BE(4);
  const bitDepth = ihdr[8];
  const colorType = ihdr[9];
  assert(bitDepth === 8 && ihdr[12] === 0, "unsupported PNG format in smoke helper");
  const bpp = colorType === 0 ? 1 : colorType === 2 ? 3 : colorType === 4 ? 2 : 4;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const pixels = Buffer.alloc(stride * height);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x += 1) {
      const a = x >= bpp ? out[x - bpp] : 0;
      const b = prev[x];
      const c = x >= bpp ? prev[x - bpp] : 0;
      let value = line[x];
      if (filter === 1) value += a;
      else if (filter === 2) value += b;
      else if (filter === 3) value += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[x] = value & 0xff;
    }
    prev = out;
  }
  return { width, height, colorType, bpp, pixels };
}

function isWebp(bytes) {
  return (
    bytes.length > 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  );
}

function isPng(bytes) {
  return bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
}

function isJpeg(bytes) {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function isPdf(bytes) {
  return bytes.length > 8 && bytes.subarray(0, 5).toString("latin1") === "%PDF-";
}

/** Parse the stored (uncompressed) entries written by the app's in-house ZIP writer. */
function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  const entries = [];
  let offset = 0;
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const name = decoder.decode(bytes.subarray(offset + 30, offset + 30 + nameLen));
    assert(method === 0, `ZIP entry ${name} should be stored, got method ${method}`);
    const dataStart = offset + 30 + nameLen + extraLen;
    entries.push({ name, data: bytes.subarray(dataStart, dataStart + compSize) });
    offset = dataStart + compSize;
  }
  assert(entries.length > 0, "ZIP archive contained no entries");
  return entries;
}

async function openPdfWithPdfJs(bytes, password) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  return pdfjs.getDocument({
    data: new Uint8Array(bytes),
    password,
    useSystemFonts: false,
    verbosity: 0,
  }).promise;
}

/** Extract the text of every page with PDF.js (runs in Node without a canvas). */
async function pdfPageTexts(bytes, password) {
  const doc = await openPdfWithPdfJs(bytes, password);
  try {
    const pages = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(
        content.items
          .map((item) => ("str" in item ? item.str : ""))
          .join("")
          .replace(/\s+/g, " ")
          .trim(),
      );
    }
    return pages;
  } finally {
    await doc.loadingTask.destroy();
  }
}

/* ───────────────────────────── Fixtures ───────────────────────────── */

await rm(WORK, { recursive: true, force: true });
await mkdir(FIX, { recursive: true });
await mkdir(DL, { recursive: true });

const browser = await chromium.launch({
  executablePath: findChrome(),
  headless: true,
  args: ["--disable-gpu", "--hide-scrollbars"],
});

const context = await browser.newContext({
  acceptDownloads: true,
  viewport: { width: 1360, height: 950 },
  serviceWorkers: "block",
});

const fixturePage = await context.newPage();
const imageDataUrls = await fixturePage.evaluate(() => {
  const seeded = (seed) => {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };

  // Photo — 1600×1200 landscape with lots of detail so JPEG quality matters.
  const photo = document.createElement("canvas");
  photo.width = 1600;
  photo.height = 1200;
  const p = photo.getContext("2d");
  const sky = p.createLinearGradient(0, 0, 0, 1200);
  sky.addColorStop(0, "#173f66");
  sky.addColorStop(0.5, "#d97b46");
  sky.addColorStop(1, "#f3d8a6");
  p.fillStyle = sky;
  p.fillRect(0, 0, 1600, 1200);
  p.fillStyle = "#ffe6a8";
  p.beginPath();
  p.arc(1080, 420, 120, 0, Math.PI * 2);
  p.fill();
  p.fillStyle = "#243c4c";
  p.beginPath();
  p.moveTo(0, 880);
  p.lineTo(320, 560);
  p.lineTo(620, 800);
  p.lineTo(900, 520);
  p.lineTo(1250, 830);
  p.lineTo(1600, 600);
  p.lineTo(1600, 1200);
  p.lineTo(0, 1200);
  p.closePath();
  p.fill();
  p.fillStyle = "#3b6072";
  p.beginPath();
  p.moveTo(0, 980);
  p.lineTo(400, 760);
  p.lineTo(760, 960);
  p.lineTo(1100, 720);
  p.lineTo(1600, 980);
  p.lineTo(1600, 1200);
  p.lineTo(0, 1200);
  p.closePath();
  p.fill();
  const rand = seeded(42);
  for (let i = 0; i < 40000; i += 1) {
    p.fillStyle = `rgba(${Math.floor(rand() * 255)},${Math.floor(rand() * 255)},${Math.floor(rand() * 255)},0.09)`;
    p.fillRect(rand() * 1600, rand() * 1200, 4, 4);
  }
  p.fillStyle = "rgba(255,255,255,0.9)";
  p.font = "bold 92px Georgia";
  p.fillText("Campus Lake", 84, 170);

  // Logo — 600×400 PNG with transparent corners and centre padding.
  const logo = document.createElement("canvas");
  logo.width = 600;
  logo.height = 400;
  const l = logo.getContext("2d");
  l.fillStyle = "#0c6b52";
  l.beginPath();
  l.roundRect(70, 80, 460, 240, 56);
  l.fill();
  l.fillStyle = "#e09a2f";
  l.beginPath();
  l.arc(460, 140, 44, 0, Math.PI * 2);
  l.fill();
  l.fillStyle = "#fffdf9";
  l.font = "bold 150px Georgia";
  l.textAlign = "center";
  l.textBaseline = "middle";
  l.fillText("ST", 280, 215);

  // Signature — 900×420 photo-like grey paper with a dark ink squiggle.
  const sig = document.createElement("canvas");
  sig.width = 900;
  sig.height = 420;
  const s = sig.getContext("2d");
  const paper = s.createLinearGradient(0, 0, 900, 420);
  paper.addColorStop(0, "#f2f0e9");
  paper.addColorStop(0.5, "#e7e4db");
  paper.addColorStop(1, "#dbd8ce");
  s.fillStyle = paper;
  s.fillRect(0, 0, 900, 420);
  const r2 = seeded(7);
  for (let i = 0; i < 8000; i += 1) {
    s.fillStyle = `rgba(110,105,95,${0.02 + r2() * 0.04})`;
    s.fillRect(r2() * 900, r2() * 420, 2 + r2() * 6, 2);
  }
  s.strokeStyle = "#16213a";
  s.lineWidth = 10;
  s.lineCap = "round";
  s.lineJoin = "round";
  s.beginPath();
  s.moveTo(110, 310);
  s.bezierCurveTo(150, 120, 200, 370, 255, 225);
  s.bezierCurveTo(285, 150, 305, 320, 355, 250);
  s.bezierCurveTo(405, 180, 425, 330, 475, 255);
  s.stroke();
  s.lineWidth = 8;
  s.beginPath();
  s.moveTo(170, 230);
  s.bezierCurveTo(300, 140, 420, 150, 520, 190);
  s.stroke();
  s.lineWidth = 7;
  s.beginPath();
  s.moveTo(150, 350);
  s.bezierCurveTo(320, 330, 520, 368, 720, 342);
  s.stroke();

  // Document photo — a white page with printed text, tilted on a dark desk.
  const doc = document.createElement("canvas");
  doc.width = 1200;
  doc.height = 1600;
  const d = doc.getContext("2d");
  const desk = d.createLinearGradient(0, 0, 1200, 1600);
  desk.addColorStop(0, "#3a3129");
  desk.addColorStop(1, "#241f1a");
  d.fillStyle = desk;
  d.fillRect(0, 0, 1200, 1600);
  const r3 = seeded(99);
  for (let i = 0; i < 6000; i += 1) {
    d.fillStyle = `rgba(255,255,255,${r3() * 0.05})`;
    d.fillRect(r3() * 1200, r3() * 1600, 3, 3);
  }
  d.save();
  d.beginPath();
  d.moveTo(170, 200);
  d.lineTo(1050, 150);
  d.lineTo(1090, 1440);
  d.lineTo(200, 1490);
  d.closePath();
  d.fillStyle = "#f8f6f1";
  d.fill();
  d.clip();
  d.fillStyle = "#1d2732";
  d.font = "bold 62px Georgia";
  d.fillText("Physics Lab Report", 300, 330);
  d.font = "34px Georgia";
  for (let i = 0; i < 16; i += 1) {
    d.fillStyle = i % 4 === 3 ? "#2f7d63" : "#28313b";
    d.fillRect(300, 420 + i * 58, i % 4 === 3 ? 480 : 700, 16);
  }
  d.restore();

  return {
    photo: photo.toDataURL("image/jpeg", 0.94),
    logo: logo.toDataURL("image/png"),
    signature: sig.toDataURL("image/png"),
    document: doc.toDataURL("image/jpeg", 0.92),
  };
});
await saveDataUrl(imageDataUrls.photo, path.join(FIX, "photo.jpg"));
await saveDataUrl(imageDataUrls.logo, path.join(FIX, "logo.png"));
await saveDataUrl(imageDataUrls.signature, path.join(FIX, "signature.png"));
await saveDataUrl(imageDataUrls.document, path.join(FIX, "document.jpg"));
await fixturePage.close();

const FILES = {
  photo: path.join(FIX, "photo.jpg"),
  logo: path.join(FIX, "logo.png"),
  signature: path.join(FIX, "signature.png"),
  document: path.join(FIX, "document.jpg"),
  fake: path.join(FIX, "fake.jpg"),
  doc1: path.join(FIX, "doc1.pdf"),
  doc2: path.join(FIX, "doc2.pdf"),
  insights: path.join(FIX, "insights.pdf"),
  corrupt: path.join(FIX, "corrupt.pdf"),
};
await writeFile(FILES.fake, "This is plain text pretending to have a .jpg extension.");
await writeFile(FILES.corrupt, "%PDF-1.4\nthis file is deliberately broken and has no valid xref table\n%%EOF\n");

async function makePdf(file, pages) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  for (const spec of pages) {
    const page = pdf.addPage([spec.width, spec.height]);
    page.drawRectangle({ x: 24, y: 24, width: spec.width - 48, height: spec.height - 48, color: spec.color });
    page.drawText(spec.label, { x: 48, y: spec.height / 2, size: 24, font, color: rgb(1, 1, 1) });
    if (spec.rotate) page.setRotation(degrees(spec.rotate));
  }
  await writeFile(file, await pdf.save());
}

await makePdf(FILES.doc1, [
  { width: 400, height: 600, label: "Doc1 Page1", color: rgb(0.1, 0.4, 0.6) },
  { width: 400, height: 600, label: "Doc1 Page2", color: rgb(0.5, 0.3, 0.5), rotate: 90 },
  { width: 400, height: 600, label: "Doc1 Page3", color: rgb(0.6, 0.25, 0.2) },
]);
await makePdf(FILES.doc2, [
  { width: 500, height: 700, label: "Doc2 Page1", color: rgb(0.15, 0.5, 0.3) },
  { width: 600, height: 500, label: "Doc2 Page2", color: rgb(0.2, 0.2, 0.55) },
]);

// PDF Inspector fixture: metadata, two A4 pages (second blank) and one Letter landscape page.
{
  const pdf = await PDFDocument.create();
  pdf.setTitle("Insights Demo");
  pdf.setAuthor("Smoke Tester");
  pdf.setSubject("Checking metadata");
  pdf.setCreator("Student Toolkit Smoke");
  pdf.setProducer("Smoke Producer");
  pdf.setCreationDate(new Date("2026-01-15T10:30:00Z"));
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const first = pdf.addPage([595.28, 841.89]);
  first.drawRectangle({ x: 40, y: 40, width: 515, height: 760, color: rgb(0.2, 0.4, 0.7) });
  first.drawText("Report Cover", { x: 70, y: 700, size: 28, font, color: rgb(1, 1, 1) });
  pdf.addPage([595.28, 841.89]); // deliberately blank
  const last = pdf.addPage([792, 612]);
  for (let i = 0; i < 5; i += 1) {
    last.drawText("Landscape Notes line " + (i + 1), { x: 60, y: 540 - i * 44, size: 24, font, color: rgb(0, 0, 0) });
  }
  await writeFile(FILES.insights, await pdf.save());
}

/* ───────────────────────────── Page helpers ───────────────────────────── */

const results = [];
let currentPage = null;

async function openPage() {
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console.error: ${message.text()}`);
  });
  page._errors = errors;
  currentPage = page;
  return page;
}

async function step(name, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  PASS  ${name} (${Date.now() - started} ms)`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.log(`  FAIL  ${name}\n        ${String(error?.message ?? error).split("\n").join("\n        ")}`);
    if (currentPage && !currentPage.isClosed()) {
      const shot = path.join(WORK, `failure-${results.length}.png`);
      await currentPage.screenshot({ path: shot, fullPage: false }).catch(() => undefined);
      console.log(`        screenshot: ${shot}`);
    }
  }
}

async function upload(page, files, index = 0) {
  const input = page.locator('input[type="file"]').nth(index);
  await input.setInputFiles(Array.isArray(files) ? files : [files]);
}

async function downloadByClick(page, locator, timeout = 30000) {
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout }),
    locator.click(),
  ]);
  const suggested = download.suggestedFilename();
  const file = path.join(DL, `${Date.now()}-${suggested}`);
  await download.saveAs(file);
  return { suggested, file, bytes: await readFile(file) };
}

/**
 * Closes the full-screen "file is ready" sheet after checking it exposes a
 * real native download link (a threshold tap target for mobile browsers that
 * ignore programmatic downloads after async work).
 */
async function closeReadyDialog(page, expectedTitle) {
  const dialog = page
    .getByRole("dialog")
    .filter({ has: page.getByRole("button", { name: "Done", exact: true }) });
  await dialog.waitFor({ timeout: 30000 });
  if (expectedTitle) {
    const label = await dialog.getAttribute("aria-label");
    assert(label === expectedTitle, `expected ready dialog "${expectedTitle}", got "${label}"`);
  }
  const link = dialog.getByRole("link", { name: /^Download / }).first();
  const href = await link.getAttribute("href");
  const download = await link.getAttribute("download");
  assert(
    Boolean(href && (href.startsWith("blob:") || href.includes("/__download/"))),
    `ready dialog download link is not usable (${href})`,
  );
  if (href.includes("/__download/")) {
    // The service worker serves this URL as an attachment. A `download`
    // attribute would make Chromium bypass the worker and fail.
    assert(!download, "relayed download link must not use the download attribute");
  } else {
    assert(Boolean(download && download.length > 0), "ready dialog download link has no filename");
  }
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await dialog.waitFor({ state: "hidden", timeout: 10000 });
}

function segment(page, groupName, optionName) {
  return page.getByRole("group", { name: groupName }).getByRole("button", { name: optionName, exact: true });
}

function trackPageErrors(page) {
  return {
    assertClean(label) {
      // Ignore errors that are caused by deliberate failure-path tests.
      assert(
        page._errors.length === 0,
        `${label} logged browser errors:\n          ${page._errors.join("\n          ")}`,
      );
    },
  };
}

/* ───────────────────────────── Tests ───────────────────────────── */

console.log("\nStatic pages & assets");
await step("Home, legal pages, SEO files and brand assets respond", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  const home = await page.goto(`${BASE}/`, { waitUntil: "load" });
  assert(home.status() === 200, `home returned ${home.status()}`);
  assert((await page.locator("h1").count()) >= 1, "home has no h1");
  const categoryCards = page.locator('section[aria-label="Tool categories"] button');
  assert((await categoryCards.count()) === 6, `home should show 6 category cards, got ${await categoryCards.count()}`);
  for (const category of ["Image & Photo Tools", "PDF Tools", "Student Productivity"]) {
    await page.getByRole("button", { name: new RegExp(category) }).first().waitFor({ timeout: 5000 });
  }
  // Common tools stay one tap away without dumping the whole directory.
  assert(
    (await page.locator('section[aria-label="Common tools"] a[href="/photo-resizer/"]').count()) >= 1,
    "home should link to common tools",
  );
  assert(
    (await page.locator('main a[href="/routine-maker/"]').count()) === 0,
    "home should not list every tool card at once",
  );
  // Search still reaches every tool.
  await page.locator("#tool-search").fill("routine");
  await page.locator('main a[href="/routine-maker/"]').first().waitFor({ timeout: 5000 });
  await page.locator("#tool-search").fill("");
  // Opening a category shows its tools.
  await page.getByRole("button", { name: /PDF Tools/ }).first().click();
  await page.locator('main a[href="/pdf-merge/"]').first().waitFor({ timeout: 5000 });
  await page.getByRole("button", { name: "All categories" }).click();

  const ldScripts = await page.locator('script[type="application/ld+json"]').allTextContents();
  assert(ldScripts.length >= 1, "home JSON-LD missing");
  const ld = JSON.parse(ldScripts[0]);
  assert(Array.isArray(ld) && ld.some((item) => item["@type"] === "WebSite"), "home JSON-LD should include WebSite");
  assert(ld.some((item) => item["@type"] === "FAQPage"), "home JSON-LD should include FAQPage");
  assert((await page.locator("#faq").count()) === 1, "home FAQ anchor missing");

  for (const url of [
    "/about/",
    "/privacy/",
    "/terms/",
    "/contact/",
    "/sitemap.xml",
    "/robots.txt",
    "/manifest.webmanifest",
    "/og-image.png",
    "/favicon.ico",
    "/icons/icon-192.png",
    "/icons/icon-512.png",
    "/icons/icon-maskable-512.png",
    "/icons/apple-touch-icon.png",
    "/pdf.worker.min.mjs",
    "/vendor/opencv.js",
    "/sw.js",
  ]) {
    const response = await page.request.get(`${BASE}${url}`);
    assert(response.status() === 200, `${url} returned ${response.status()}`);
  }
  const manifest = await (await page.request.get(`${BASE}/manifest.webmanifest`)).json();
  assert(manifest.icons.length === 3, "manifest should list 3 icons");
  const missing = await page.request.get(`${BASE}/this-page-does-not-exist/`);
  assert(missing.status() === 404, `unknown route should be 404, got ${missing.status()}`);

  for (const slug of [
    "photo-resizer",
    "signature-resizer",
    "image-compress",
    "image-to-pdf",
    "image-converter",
    "crop-rotate",
    "pdf-merge",
    "document-scanner",
    "id-card-scanner",
    "cover-page-maker",
    "gpa-calculator",
    "cgpa-calculator",
    "attendance-calculator",
    "routine-maker",
    "study-planner",
    "exam-countdown",
    "deadline-tracker",
    "word-counter",
    "case-converter",
    "citation-formatter",
    "poster-designer",
    "pdf-split",
    "pdf-compress",
    "pdf-to-image",
    "pdf-page-manager",
    "pdf-annotate",
    "pdf-protect",
    "pdf-insights",
    "ocr",
    "qr-code-generator",
    "barcode-generator",
    "text-to-pdf",
    "text-to-image",
    "image-metadata",
  ]) {
    const response = await page.goto(`${BASE}/${slug}/`, { waitUntil: "domcontentloaded" });
    assert(response.status() === 200, `/${slug}/ returned ${response.status()}`);
    assert((await page.locator("h1").count()) === 1, `/${slug}/ should have one h1`);
    assert(
      (await page.locator('script[type="application/ld+json"]').count()) >= 1,
      `/${slug}/ is missing structured data`,
    );
    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    assert(canonical === `${SITE_URL}/${slug}/`, `unexpected canonical for /${slug}/: ${canonical}`);
  }

  // One page per tool category, added so every tool is a click away.
  const categoryIds = ["image", "scanner", "pdf", "student", "design", "utilities"];
  for (const category of categoryIds) {
    const response = await page.goto(`${BASE}/${category}/`, { waitUntil: "domcontentloaded" });
    assert(response.status() === 200, `/${category}/ returned ${response.status()}`);
    assert((await page.locator("h1").count()) === 1, `/${category}/ should have one h1`);
    const listed = await page
      .locator('section[aria-label="Tools in this category"] a[href$="/"]')
      .count();
    assert(listed >= 1, `/${category}/ should list its tools, found ${listed}`);
    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    assert(canonical === `${SITE_URL}/${category}/`, `unexpected canonical for /${category}/: ${canonical}`);
  }
  // An unknown category is a 404, not a blank page.
  const unknownCategory = await page.request.get(`${BASE}/not-a-category/`);
  assert(unknownCategory.status() === 404, `unknown category should be 404, got ${unknownCategory.status()}`);
  tracker.assertClean("static pages");
});

await step("Client-side navigation loads prefetched payloads without 404s", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  const failed = [];
  page.on("response", (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  await page.waitForTimeout(600);
  // The header's Tools menu reaches every category page.
  await page.getByRole("button", { name: /^Tools$/ }).click();
  await page.locator('a[href="/pdf/"]').first().waitFor({ state: "visible", timeout: 5000 });
  await page.keyboard.press("Escape");
  await page.locator('a[href="/photo-resizer/"]').first().click();
  await page.waitForURL("**/photo-resizer/", { timeout: 10000 });
  await page.locator('input[type="file"]').first().waitFor({ state: "attached", timeout: 15000 });
  assert((await page.locator("h1").innerText()).trim().length > 0, "tool page heading missing after navigation");
  assert(
    (await page.locator('a[href="/photo-resizer/"]').count()) >= 1,
    "header/footer should stay rendered after client navigation",
  );
  await page.getByRole("link", { name: "About", exact: true }).first().click();
  await page.waitForURL("**/about/", { timeout: 10000 });
  await page.locator("h1").waitFor({ timeout: 10000 });
  assert(failed.length === 0, `failed requests during navigation:\n          ${failed.join("\n          ")}`);
  tracker.assertClean("client navigation");
});

console.log("\nPhoto Resizer");
await step("Resizes 1600×1200 photo to 800×600 and downloads a real JPEG", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/photo-resizer/`);
  await upload(page, FILES.photo);
  await page.locator("#pr-width").waitFor({ timeout: 15000 });
  assert((await page.inputValue("#pr-width")) === "1600", "source width should be 1600");
  assert((await page.inputValue("#pr-height")) === "1200", "source height should be 1200");
  await page.fill("#pr-width", "800");
  assert((await page.inputValue("#pr-height")) === "600", "aspect lock should update height to 600");
  await page.getByRole("button", { name: /^Resize image$/ }).click();
  const button = page.getByRole("button", { name: /^Download photo-resized\.jpg$/ });
  await button.waitFor({ timeout: 20000 });
  const dl = await downloadByClick(page, button);
  assert(dl.suggested === "photo-resized.jpg", `unexpected filename ${dl.suggested}`);
  assert(isJpeg(dl.bytes), "download is not a JPEG");
  const dims = jpegSize(dl.bytes);
  assert(dims.width === 800 && dims.height === 600, `expected 800×600, got ${dims.width}×${dims.height}`);
  tracker.assertClean("photo resizer");
});

await step("Photo Resizer rejects a text file renamed to .jpg", async () => {
  const page = await openPage();
  await page.goto(`${BASE}/photo-resizer/`);
  await upload(page, FILES.fake);
  await page.getByRole("alert").filter({ hasText: /not a real JPG/i }).waitFor({ timeout: 10000 });
});

console.log("\nSignature Resizer & Cleaner");
await step("Cleans a paper signature to transparent PNG with auto-crop", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/signature-resizer/`);
  await upload(page, FILES.signature);
  await page.locator("#sig-width").waitFor({ timeout: 15000 });
  const preview = page.locator('img[alt="Signature preview after background cleanup"]');
  await preview.waitFor({ state: "visible", timeout: 20000 });
  await until(
    async () => page.evaluate(() => {
      const img = document.querySelector('img[alt="Signature preview after background cleanup"]');
      return Boolean(img && img.complete && img.naturalWidth > 0);
    }),
    { message: "signature preview image", timeout: 20000 },
  );
  // Auto-crop should shrink the 900×420 paper to the signature's bounds.
  await until(
    async () => Number(await page.inputValue("#sig-width")) < 900,
    { message: "auto-cropped width", timeout: 15000 },
  );
  await segment(page, "Background mode", "Transparent").click();
  await until(
    async () => (await preview.getAttribute("src"))?.startsWith("blob:"),
    { message: "transparent preview" },
  );
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /^Clean & prepare download$/ }).click();
  const button = page.getByRole("button", { name: /^Download .*-signature\.png$/ });
  await button.waitFor({ timeout: 25000 });
  const dl = await downloadByClick(page, button);
  assert(dl.suggested === "signature-signature.png", `unexpected filename ${dl.suggested}`);
  assert(isPng(dl.bytes), "signature download is not a PNG");
  const png = decodePng(dl.bytes);
  const expectedW = Number(await page.inputValue("#sig-width"));
  const expectedH = Number(await page.inputValue("#sig-height"));
  assert(png.width === expectedW && png.height === expectedH, `output ${png.width}×${png.height} != inputs ${expectedW}×${expectedH}`);
  assert(png.width < 900 && png.height < 420, "auto-crop did not trim the paper");
  assert(png.bpp === 4, "transparent PNG should have an alpha channel");
  let transparent = 0;
  let darkOpaque = 0;
  for (let i = 0; i < png.pixels.length; i += 4) {
    const alpha = png.pixels[i + 3];
    if (alpha === 0) transparent += 1;
    else if (alpha > 200 && 0.299 * png.pixels[i] + 0.587 * png.pixels[i + 1] + 0.114 * png.pixels[i + 2] < 110) darkOpaque += 1;
  }
  const total = png.width * png.height;
  assert(transparent / total > 0.2, `expected transparent background, only ${(100 * transparent / total).toFixed(1)}% transparent`);
  assert(darkOpaque > 300, `expected ink pixels, found ${darkOpaque}`);
  tracker.assertClean("signature resizer");
});

await step("Signature Resizer rejects WebP when only JPG/PNG are allowed", async () => {
  // Uses the converter to obtain a WebP file, then tries it as a signature.
  const converter = await openPage();
  await converter.goto(`${BASE}/image-converter/`);
  await upload(converter, FILES.logo);
  await segment(converter, "Target format", "WebP").click();
  await converter.getByRole("button", { name: /^Convert to WebP$/ }).click();
  await converter.getByText("Converted image is ready").waitFor({ timeout: 20000 });
  const dl = await downloadByClick(converter, converter.getByRole("button", { name: /^Download .*\.webp$/ }));
  const webpFile = path.join(FIX, "converted.webp");
  await writeFile(webpFile, dl.bytes);
  assert(isWebp(dl.bytes), "converter did not produce WebP");

  const page = await openPage();
  await page.goto(`${BASE}/signature-resizer/`);
  await upload(page, webpFile);
  await page.getByRole("alert").filter({ hasText: /accepts JPG, PNG files/i }).waitFor({ timeout: 10000 });
});

console.log("\nImage Compression");
await step("Compresses two images to WebP and downloads all results", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/image-compress/`);
  await upload(page, [FILES.photo, FILES.logo]);
  await page.getByText("Compression settings").waitFor({ timeout: 15000 });
  await segment(page, "Output format", "WebP").click();
  await page.getByRole("button", { name: /^Compress 2 images$/ }).click();
  await page.getByRole("button", { name: /^Download all \(2\)$/ }).waitFor({ timeout: 40000 });
  await page.getByText("All images are compressed").waitFor({ timeout: 10000 });

  const downloads = [];
  const onDownload = async (download) => {
    const suggested = download.suggestedFilename();
    const file = path.join(DL, `all-${downloads.length}-${suggested}`);
    await download.saveAs(file);
    downloads.push({ suggested, bytes: await readFile(file) });
  };
  page.on("download", (download) => void onDownload(download));
  await page.getByRole("button", { name: /^Download all \(2\)$/ }).click();
  await until(() => downloads.length === 2, { timeout: 15000, message: "two downloads" });
  const names = downloads.map((d) => d.suggested).sort();
  assert(names[0] === "logo-compressed.webp" && names[1] === "photo-compressed.webp", `unexpected names: ${names.join(", ")}`);
  for (const download of downloads) {
    assert(isWebp(download.bytes), `${download.suggested} is not WebP`);
  }
  const photoDownload = downloads.find((d) => d.suggested.startsWith("photo"));
  const originalPhotoSize = (await readFile(FILES.photo)).length;
  assert(photoDownload.bytes.length < originalPhotoSize, `WebP (${photoDownload.bytes.length}) should be smaller than original (${originalPhotoSize})`);
  tracker.assertClean("image compression");
});

await step("Target size mode keeps a JPEG under the requested limit", async () => {
  const page = await openPage();
  await page.goto(`${BASE}/image-compress/`);
  await upload(page, FILES.photo);
  await page.getByText("Compression settings").waitFor({ timeout: 15000 });
  await segment(page, "Compression method", "Target size").click();
  await page.locator("#cmp-target").fill("80");
  await segment(page, "Output format", "JPG").click();
  await page.getByRole("button", { name: /^Compress 1 image$/ }).click();
  await page.getByText("All images are compressed").waitFor({ timeout: 40000 });
  await page.getByText("Target met").first().waitFor({ timeout: 10000 });
  const dl = await downloadByClick(page, page.getByRole("button", { name: /^Download$/ }).first());
  assert(dl.suggested === "photo-compressed.jpg", `unexpected filename ${dl.suggested}`);
  assert(isJpeg(dl.bytes), "target output is not JPEG");
  assert(dl.bytes.length <= 80 * 1024, `result is ${dl.bytes.length} bytes, above 80 KB`);
  const dims = jpegSize(dl.bytes);
  assert(dims.width <= 1600 && dims.height <= 1200, "unexpected dimensions");
});

console.log("\nImages to PDF");
await step("Builds an A4 PDF from 3 reordered/rotated images and checks page geometry", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/image-to-pdf/`);
  await upload(page, [FILES.photo, FILES.logo, FILES.signature]);
  await page.getByText("Pages in your PDF").waitFor({ timeout: 15000 });
  await page.getByText("3 images → 3 pages").waitFor({ timeout: 10000 }).catch(() => undefined);
  // Order: photo, signature, logo (move page 3 earlier)
  await page.getByRole("button", { name: "Move page 3 earlier" }).click();
  // Rotate the signature page (now page 2) to portrait
  await page.getByRole("button", { name: "Rotate page 2 right" }).click();
  const dl = await downloadByClick(page, page.getByRole("button", { name: "Download as PDF", exact: true }));
  await page.getByText("Your PDF is ready").waitFor({ timeout: 30000 });
  assert(dl.suggested.endsWith(".pdf"), "not a PDF filename");
  assert(dl.bytes.subarray(0, 5).toString("ascii") === "%PDF-", "missing PDF header");

  // The ready sheet's own native link must download without any async work.
  const readyDialog = page.getByRole("dialog", { name: "Your PDF is ready" });
  await readyDialog.waitFor({ timeout: 30000 });
  const again = await downloadByClick(page, readyDialog.getByRole("link", { name: "Download PDF", exact: true }));
  assert(again.suggested.endsWith(".pdf"), "ready dialog PDF has no .pdf filename");
  assert(again.bytes.subarray(0, 5).toString("ascii") === "%PDF-", "ready dialog PDF missing header");
  await closeReadyDialog(page, "Your PDF is ready");

  const pdf = await PDFDocument.load(dl.bytes);
  assert(pdf.getPageCount() === 3, `expected 3 pages, got ${pdf.getPageCount()}`);
  const sizes = pdf.getPages().map((p) => p.getSize());
  // Page 1: photo 1600×1200, auto orientation → landscape A4. Page 2: rotated signature (420×900) → portrait. Page 3: logo 600×400 → landscape.
  assert(Math.abs(sizes[0].width - 841.89) < 0.5 && Math.abs(sizes[0].height - 595.28) < 0.5, `page 1 size ${sizes[0].width}×${sizes[0].height}`);
  assert(Math.abs(sizes[1].width - 595.28) < 0.5 && Math.abs(sizes[1].height - 841.89) < 0.5, `page 2 size ${sizes[1].width}×${sizes[1].height}`);
  assert(Math.abs(sizes[2].width - 841.89) < 0.5 && Math.abs(sizes[2].height - 595.28) < 0.5, `page 3 size ${sizes[2].width}×${sizes[2].height}`);
  tracker.assertClean("images to pdf");
});

await step("Original page size + no margins + reorder embeds images in the chosen order", async () => {
  const page = await openPage();
  await page.goto(`${BASE}/image-to-pdf/`);
  await upload(page, [FILES.photo, FILES.logo, FILES.signature]);
  await page.getByText("Pages in your PDF").waitFor({ timeout: 15000 });
  await page.getByRole("button", { name: "Move page 3 earlier" }).click(); // photo, signature, logo
  await segment(page, "PDF page size", "Original").click();
  await segment(page, "Page margins", "None").click();
  await segment(page, "Image quality", "Original").click();
  const dl = await downloadByClick(page, page.getByRole("button", { name: "Download as PDF", exact: true }));
  await page.getByText("Your PDF is ready").waitFor({ timeout: 30000 });
  await closeReadyDialog(page, "Your PDF is ready");
  const pdf = await PDFDocument.load(dl.bytes);
  const sizes = pdf.getPages().map((p) => p.getSize());
  // 96 DPI → 0.75 pt per pixel
  assert(Math.abs(sizes[0].width - 1200) < 1 && Math.abs(sizes[0].height - 900) < 1, `photo page ${sizes[0].width}×${sizes[0].height}`);
  assert(Math.abs(sizes[1].width - 675) < 1 && Math.abs(sizes[1].height - 315) < 1, `signature page ${sizes[1].width}×${sizes[1].height}`);
  assert(Math.abs(sizes[2].width - 450) < 1 && Math.abs(sizes[2].height - 300) < 1, `logo page ${sizes[2].width}×${sizes[2].height}`);

  const embedded = pdf.getPages().map((page) => {
    const xObjects = page.node.Resources()?.lookup(PDFName.of("XObject"), PDFDict);
    if (!xObjects) return null;
    for (const [, ref] of xObjects.entries()) {
      const stream = pdf.context.lookup(ref);
      const subtype = stream.dict.get(PDFName.of("Subtype"))?.toString();
      if (subtype === "/Image") {
        return {
          width: stream.dict.lookup(PDFName.of("Width"))?.asNumber?.(),
          height: stream.dict.lookup(PDFName.of("Height"))?.asNumber?.(),
        };
      }
    }
    return null;
  });
  assert(embedded[0]?.width === 1600 && embedded[0]?.height === 1200, `page 1 embeds ${JSON.stringify(embedded[0])}`);
  assert(embedded[1]?.width === 900 && embedded[1]?.height === 420, `page 2 embeds ${JSON.stringify(embedded[1])}`);
  assert(embedded[2]?.width === 600 && embedded[2]?.height === 400, `page 3 embeds ${JSON.stringify(embedded[2])}`);

  // Direct image downloads: multiple images come as one ZIP for JPG and PNG.
  for (const [label, ext] of [
    ["Download as JPG", ".jpg"],
    ["Download as PNG", ".png"],
  ]) {
    const zip = await downloadByClick(page, page.getByRole("button", { name: label, exact: true }), 60000);
    assert(zip.suggested.endsWith(".zip"), `${label}: expected a ZIP filename, got ${zip.suggested}`);
    assert(zip.bytes[0] === 0x50 && zip.bytes[1] === 0x4b, `${label}: not a ZIP archive`);
    const text = zip.bytes.toString("latin1");
    assert(text.includes(ext), `${label}: archive should contain ${ext} entries`);
    await closeReadyDialog(page);
  }
});

console.log("\nMobile export");
await step("Phone browsers get a full-screen ready sheet with Share / Save first and in-app guidance", async () => {
  const mobileContext = await browser.newContext({
    acceptDownloads: true,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/462.0.0.0]",
  });
  await mobileContext.addInitScript(() => {
    window.__shares = [];
    window.__copied = "";
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data) => {
        window.__shares.push(
          (data.files ?? []).map((file) => ({ name: file.name, type: file.type, size: file.size })),
        );
      },
    });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      value: (data) => Boolean(data && data.files && data.files.length > 0),
    });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.__copied = text;
        },
      },
    });
  });
  const mobile = await mobileContext.newPage();
  const failures = [];
  mobile.on("pageerror", (error) => failures.push(`pageerror: ${error.message}`));
  mobile.on("console", (message) => {
    if (message.type() === "error") failures.push(`console.error: ${message.text()}`);
  });
  try {
    await mobile.goto(`${BASE}/image-to-pdf/`, { waitUntil: "load" });
    await mobile.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, { timeout: 15000 });
    await mobile.getByText("Open this page in Chrome or Safari").waitFor({ timeout: 15000 });
    await mobile.getByRole("button", { name: "Copy link", exact: true }).click();
    await mobile.getByRole("button", { name: "Link copied", exact: true }).waitFor({ timeout: 5000 });
    assert(
      (await mobile.evaluate(() => window.__copied)).includes("/image-to-pdf/"),
      "copy link did not copy the page URL",
    );

    await upload(mobile, FILES.photo);
    await mobile.getByText("Pages in your PDF").waitFor({ timeout: 15000 });
    await mobile.getByRole("button", { name: "Download as PDF", exact: true }).click();
    const sheet = mobile.getByRole("dialog", { name: "Your PDF is ready" });
    await sheet.waitFor({ timeout: 30000 });
    await sheet.getByRole("button", { name: "Share / Save", exact: true }).waitFor({ timeout: 10000 });
    const layout = await sheet.evaluate((node) => {
      const shareButton = [...node.querySelectorAll("button")].find(
        (button) => button.textContent?.trim() === "Share / Save",
      );
      const downloadLink = [...node.querySelectorAll("a")].find(
        (link) => link.textContent?.trim() === "Download PDF",
      );
      const openLink = [...node.querySelectorAll("a")].find(
        (link) => link.textContent?.trim() === "Open in new tab",
      );
      const rect = (shareButton ?? downloadLink)?.getBoundingClientRect();
      return {
        hasShare: Boolean(shareButton),
        hasDownload: Boolean(downloadLink),
        shareFirst: Boolean(
          shareButton &&
            downloadLink &&
            shareButton.compareDocumentPosition(downloadLink) & Node.DOCUMENT_POSITION_FOLLOWING,
        ),
        sharePrimary: Boolean(shareButton?.className.includes("bg-brand-solid")),
        downloadHref: downloadLink?.getAttribute("href") ?? "",
        downloadName: downloadLink?.getAttribute("download") ?? "",
        openHref: openLink?.getAttribute("href") ?? "",
        actionBottom: rect ? rect.bottom : 99999,
        viewportHeight: window.innerHeight,
        viewportWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
      };
    });
    assert(layout.hasShare && layout.hasDownload, "ready sheet is missing Share / Save or Download PDF");
    assert(layout.shareFirst && layout.sharePrimary, "Share / Save should be the primary action on a phone");
    assert(
      layout.downloadHref.startsWith(`${BASE}/__download/`),
      `mobile download link is not relayed through the service worker (${layout.downloadHref})`,
    );
    assert(
      layout.openHref.startsWith(`${BASE}/__download/`) && layout.openHref.endsWith("?inline=1"),
      `mobile open link is not relayed through the service worker (${layout.openHref})`,
    );
    assert(
      layout.downloadName === "",
      `relayed download link must not set a download attribute (${layout.downloadName})`,
    );
    assert(
      layout.actionBottom <= layout.viewportHeight + 1,
      `primary action is below the fold (${layout.actionBottom} > ${layout.viewportHeight})`,
    );
    assert(
      layout.scrollWidth <= layout.viewportWidth + 1,
      `ready sheet overflows horizontally (${layout.scrollWidth})`,
    );

    await sheet.getByRole("button", { name: "Share / Save", exact: true }).click();
    await until(
      async () => (await mobile.evaluate(() => window.__shares.length)) > 0,
      { timeout: 5000, message: "navigator.share to be called" },
    );
    const shares = await mobile.evaluate(() => window.__shares);
    assert(shares.length === 1 && shares[0].length === 1, `expected one shared file, got ${JSON.stringify(shares)}`);
    assert(
      shares[0][0].name === "image-to-pdf.pdf" && shares[0][0].type === "application/pdf",
      `unexpected shared file ${JSON.stringify(shares[0][0])}`,
    );
    assert(shares[0][0].size > 0, "shared PDF is empty");

    // The fresh tap on the sheet's native download link also works on a phone.
    const tapped = await downloadByClick(mobile, sheet.getByRole("link", { name: "Download PDF", exact: true }));
    assert(tapped.suggested === "image-to-pdf.pdf", `unexpected mobile download filename ${tapped.suggested}`);
    assert(tapped.bytes.subarray(0, 5).toString("ascii") === "%PDF-", "mobile tapped PDF missing header");

    const inline = await mobile.evaluate(async (url) => {
      const response = await fetch(url);
      return {
        status: response.status,
        type: response.headers.get("content-type"),
        disposition: response.headers.get("content-disposition"),
      };
    }, layout.openHref);
    assert(
      inline.status === 200 && inline.type === "application/pdf",
      `inline relay response is wrong: ${JSON.stringify(inline)}`,
    );
    assert(
      Boolean(inline.disposition?.startsWith("inline")),
      `inline relay disposition is wrong: ${inline.disposition}`,
    );

    await sheet.getByRole("button", { name: "Copy page link", exact: true }).click();
    await sheet.getByRole("button", { name: "Page link copied", exact: true }).waitFor({ timeout: 5000 });
    assert(
      (await mobile.evaluate(() => window.__copied)).includes("/image-to-pdf/"),
      "ready sheet did not copy the page URL",
    );

    await sheet.getByRole("button", { name: "Done", exact: true }).click();
    await sheet.waitFor({ state: "hidden", timeout: 10000 });
    assert(failures.length === 0, `mobile export logged errors:\n          ${failures.join("\n          ")}`);
  } finally {
    await mobileContext.close();
  }
});

console.log("\nImage Converter");
await step("Converts 600×400 transparent PNG to JPG, flattening transparency to white", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/image-converter/`);
  await upload(page, FILES.logo);
  await page.getByText("Convert to", { exact: false }).first().waitFor({ timeout: 15000 });
  await segment(page, "Target format", "JPG").click();
  await page.getByRole("button", { name: /^Convert to JPG$/ }).click();
  await page.getByText("Converted image is ready").waitFor({ timeout: 20000 });
  const dl = await downloadByClick(page, page.getByRole("button", { name: /^Download logo\.jpg$/ }));
  assert(dl.suggested === "logo.jpg", `unexpected filename ${dl.suggested}`);
  assert(isJpeg(dl.bytes), "converted file is not a JPEG");
  const dims = jpegSize(dl.bytes);
  assert(dims.width === 600 && dims.height === 400, `expected 600×400, got ${dims.width}×${dims.height}`);

  // Sample a corner pixel (which was transparent in the PNG) inside the browser.
  const sample = await page.evaluate(async (base64) => {
    const img = new Image();
    img.src = `data:image/jpeg;base64,${base64}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    return Array.from(ctx.getImageData(4, 4, 1, 1).data);
  }, dl.bytes.toString("base64"));
  assert(sample[0] > 240 && sample[1] > 240 && sample[2] > 240, `corner should be flattened to white, got rgba(${sample.join(",")})`);
  tracker.assertClean("image converter");
});

console.log("\nCrop & Rotate");
await step("Rotates 1600×1200 photo 90° right and applies the default 5% trim (1080×1440)", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/crop-rotate/`);
  await upload(page, FILES.photo);
  await page.getByRole("button", { name: "90° right" }).waitFor({ timeout: 15000 });
  await page.getByRole("button", { name: "90° right" }).click();
  await page.getByRole("button", { name: /^Apply & prepare download$/ }).click();
  const button = page.getByRole("button", { name: /^Download edited image$/ });
  await button.waitFor({ timeout: 25000 });
  const dl = await downloadByClick(page, button);
  assert(dl.suggested === "edited-photo.jpg" || dl.suggested.endsWith(".jpg"), `unexpected filename ${dl.suggested}`);
  assert(isJpeg(dl.bytes), "output is not a JPEG");
  const dims = jpegSize(dl.bytes);
  assert(dims.width === 1080 && dims.height === 1440, `expected 1080×1440, got ${dims.width}×${dims.height}`);
  tracker.assertClean("crop and rotate");
});

console.log("\nPDF Merge");
await step("Merges two PDFs with reorder, rotate and removal; thumbnails render", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/pdf-merge/`);
  await upload(page, [FILES.doc1, FILES.doc2]);
  await page.getByText("Pages in the final PDF").waitFor({ timeout: 20000 });
  await until(
    async () => (await page.locator("article").count()) === 5,
    { message: "5 page cards", timeout: 15000 },
  );

  // Thumbnails render lazily through the PDF.js worker.
  const canvas = page.locator('canvas[role="img"]').first();
  await canvas.waitFor({ state: "visible", timeout: 20000 });
  const rendered = await canvas.evaluate((node) => ({ width: node.width, height: node.height }));
  assert(rendered.width > 20 && rendered.height > 20, `thumbnail canvas is empty: ${JSON.stringify(rendered)}`);

  // Order: D1P1, D1P2, D1P3, D2P1, D2P2 → move page 5 earlier → D2P2 before D2P1
  await page.getByRole("button", { name: "Move page 5 earlier" }).click();
  // Rotate D1P1 right (+90)
  await page.getByRole("button", { name: "Rotate page 1 right" }).click();
  // Remove D1P3 (now page 3)
  await page.getByRole("button", { name: "Remove page 3 from the merge" }).click();
  await until(async () => (await page.locator("article").count()) === 4, { message: "4 page cards" });

  // A broken PDF should be rejected with a friendly message and not added.
  await upload(page, FILES.corrupt);
  await page.getByRole("status").filter({ hasText: /corrupt\.pdf/ }).waitFor({ timeout: 15000 });
  assert((await page.locator("article").count()) === 4, "corrupt PDF must not add pages");

  await page.getByRole("button", { name: /^Merge 4 pages$/ }).click();
  const download = page.getByRole("button", { name: /^Download PDF$/ });
  await download.waitFor({ timeout: 30000 });
  const dl = await downloadByClick(page, download);
  const pdf = await PDFDocument.load(dl.bytes);
  assert(pdf.getPageCount() === 4, `expected 4 pages, got ${pdf.getPageCount()}`);
  const pages = pdf.getPages();
  const rotations = pages.map((p) => p.getRotation().angle);
  assert(JSON.stringify(rotations) === JSON.stringify([90, 90, 0, 0]), `unexpected rotations ${JSON.stringify(rotations)}`);
  const sizes = pages.map((p) => `${Math.round(p.getWidth())}x${Math.round(p.getHeight())}`);
  assert(JSON.stringify(sizes) === JSON.stringify(["400x600", "400x600", "600x500", "500x700"]), `unexpected order/sizes ${JSON.stringify(sizes)}`);
  tracker.assertClean("pdf merge");
});

console.log("\nPoster Designer");
await step("Edits a poster with text, shape, QR and image; drags, resizes, rotates, undoes; exports PNG and A4 PDF", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/poster-designer/`, { waitUntil: "load" });
  const canvas = page.locator('canvas[aria-label="Poster design canvas"]');
  await canvas.waitFor({ timeout: 20000 });
  const layersHeading = page.locator("h2", { hasText: /^Layers/ });
  const layerCount = async () => Number((await layersHeading.innerText()).match(/\((\d+)\)/)?.[1] ?? -1);
  const initialCount = await layerCount();
  assert(initialCount >= 4, `default template should have several layers, got ${initialCount}`);
  await until(
    async () => {
      const box = await canvas.evaluate((node) => ({ w: node.width, h: node.height }));
      return box.w > 100 && box.h > 100;
    },
    { message: "poster canvas backing store", timeout: 10000 },
  );

  // Add a text element and edit its content, font and alignment.
  await page.getByRole("button", { name: "Text", exact: true }).click();
  await until(async () => (await layerCount()) === initialCount + 1, { message: "text layer added" });
  await page.getByLabel("Text content").fill("Smoke Fest 2026");
  await page.getByRole("group", { name: "Font family" }).getByRole("button", { name: "Bangla", exact: true }).click();
  await page.getByRole("group", { name: "Text alignment" }).getByRole("button", { name: "Center", exact: true }).click();
  await page.getByLabel("Layer name").fill("Smoke title");

  // Add a QR code and point it at a real URL.
  await page.getByRole("button", { name: "QR code", exact: true }).click();
  await until(async () => (await layerCount()) === initialCount + 2, { message: "QR layer added" });
  await page.getByLabel("QR content").fill("https://example.com/smoke");

  // Add a rectangle and test keyboard nudging, pointer drag, resize and rotate.
  await page.getByRole("button", { name: "Rectangle", exact: true }).first().click();
  await until(async () => (await layerCount()) === initialCount + 3, { message: "rectangle layer added" });
  const readShape = async () => ({
    x: Number(await page.getByLabel("X", { exact: true }).inputValue()),
    y: Number(await page.getByLabel("Y", { exact: true }).inputValue()),
    w: Number(await page.getByLabel("Width", { exact: true }).inputValue()),
    h: Number(await page.getByLabel("Height", { exact: true }).inputValue()),
    rotation: Number(await page.getByLabel("Rotation °", { exact: true }).inputValue()),
  });
  const start = await readShape();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowRight");
  await until(async () => (await readShape()).x === start.x + 11, { message: "keyboard nudge +11px" });

  const box = await canvas.boundingBox();
  const docWidth = Number(await page.locator("#poster-width").inputValue());
  const docHeight = Number(await page.locator("#poster-height").inputValue());
  const scaleX = box.width / docWidth;
  const scaleY = box.height / docHeight;
  const shape = await readShape();
  const cx = box.x + (shape.x + shape.w / 2) * scaleX;
  const cy = box.y + (shape.y + shape.h / 2) * scaleY;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 40, cy + 24, { steps: 6 });
  await page.mouse.up();
  await until(async () => (await readShape()).x !== shape.x || (await readShape()).y !== shape.y, {
    message: "drag moved the rectangle",
    timeout: 5000,
  });
  const moved = await readShape();
  assert(moved.x > shape.x + 20 && moved.y > shape.y + 5, `drag did not move as expected: ${JSON.stringify(moved)} vs ${JSON.stringify(shape)}`);

  // Resize from the bottom-right corner handle.
  const seX = box.x + (moved.x + moved.w) * scaleX;
  const seY = box.y + (moved.y + moved.h) * scaleY;
  await page.mouse.move(seX, seY);
  await page.mouse.down();
  await page.mouse.move(seX + 50, seY + 35, { steps: 6 });
  await page.mouse.up();
  await until(async () => (await readShape()).w > moved.w + 20, { message: "corner resize grew width" });
  const resized = await readShape();
  assert(resized.h > moved.h + 10, `corner resize should grow height too (${moved.h} → ${resized.h})`);

  // Rotate using the round handle above the shape.
  const rotateDocX = resized.x + resized.w / 2;
  const rotateDocY = resized.y - 28 / scaleY;
  const rotX = box.x + rotateDocX * scaleX;
  const rotY = box.y + rotateDocY * scaleY;
  const centreX = box.x + rotateDocX * scaleX;
  const centreY = box.y + (resized.y + resized.h / 2) * scaleY;
  await page.mouse.move(rotX, rotY);
  await page.mouse.down();
  await page.mouse.move(centreX + 160, centreY, { steps: 8 });
  await page.mouse.up();
  await until(async () => (await readShape()).rotation > 10, { message: "rotate handle changed rotation" });
  const rotated = await readShape();
  assert(rotated.rotation >= 45 && rotated.rotation <= 135, `rotation should be near 90°, got ${rotated.rotation}`);

  // Undo restores the pre-rotation state; duplicate then delete.
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await until(async () => (await readShape()).rotation === 0, { message: "undo restored rotation" });
  await page.getByRole("button", { name: "Duplicate selected element" }).click();
  await until(async () => (await layerCount()) === initialCount + 4, { message: "duplicate layer" });
  await page.getByRole("button", { name: "Delete selected element" }).click();
  await until(async () => (await layerCount()) === initialCount + 3, { message: "delete layer" });

  // Add an image from the file input and make sure it becomes a layer.
  await page.getByLabel("Upload logo or image").setInputFiles(FILES.logo);
  await until(async () => (await layerCount()) === initialCount + 4, { message: "image layer added" });
  await page.waitForTimeout(250);

  // Export 1× PNG and verify its real pixel dimensions and that it is not blank.
  await page.getByRole("group", { name: "Export scale" }).getByRole("button", { name: "1×", exact: true }).click();
  const pngDl = await downloadByClick(page, page.getByRole("button", { name: "Download poster as PNG" }));
  assert(pngDl.suggested === "poster.png", `unexpected PNG name ${pngDl.suggested}`);
  assert(isPng(pngDl.bytes), "poster export is not a PNG");
  const png = decodePng(pngDl.bytes);
  assert(png.width === docWidth && png.height === docHeight, `expected ${docWidth}×${docHeight}, got ${png.width}×${png.height}`);
  let dark = 0;
  const channels = png.bpp;
  for (let i = 0; i < png.pixels.length; i += channels) {
    if (png.pixels[i] < 80 && png.pixels[i + 1] < 80 && png.pixels[i + 2] < 80) dark += 1;
  }
  assert(dark > 500, `poster PNG should contain visible artwork, only ${dark} dark pixels`);

  // Export the PDF and check it is one A4 page.
  await page.getByRole("group", { name: "Export format" }).getByRole("button", { name: "PDF", exact: true }).click();
  const pdfDl = await downloadByClick(page, page.getByRole("button", { name: "Download poster as PDF" }), 40000);
  assert(pdfDl.suggested === "poster.pdf", `unexpected PDF name ${pdfDl.suggested}`);
  const pdf = await PDFDocument.load(pdfDl.bytes);
  assert(pdf.getPageCount() === 1, `poster PDF should have 1 page, got ${pdf.getPageCount()}`);
  const pdfSize = pdf.getPage(0).getSize();
  assert(Math.abs(pdfSize.width - 595.28) < 0.6 && Math.abs(pdfSize.height - 841.89) < 0.6, `poster PDF page size ${pdfSize.width}×${pdfSize.height}`);
  tracker.assertClean("poster designer");
  await page.close();
});

console.log("\nPDF split");
await step("Splits a PDF by selected pages, ranges and every page; checks contents and ZIP archives", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/pdf-split/`, { waitUntil: "load" });
  await upload(page, FILES.doc1);
  await page.getByRole("button", { name: "Page 1 (not selected)" }).waitFor({ timeout: 30000 });

  await page.getByRole("button", { name: "Page 1 (not selected)" }).click();
  await page.getByRole("button", { name: "Page 3 (not selected)" }).click();
  await page.getByRole("button", { name: "Extract 2 pages to PDF" }).click();
  await page.getByRole("heading", { name: "Your PDF is ready" }).waitFor({ timeout: 30000 });
  const single = await downloadByClick(page, page.getByRole("button", { name: "Download PDF" }));
  assert(single.suggested === "doc1-selected.pdf", `unexpected split name ${single.suggested}`);
  assert(isPdf(single.bytes), "selected-pages output is not a PDF");
  const selectedDoc = await PDFDocument.load(single.bytes);
  assert(selectedDoc.getPageCount() === 2, `selected split should have 2 pages, got ${selectedDoc.getPageCount()}`);
  let texts = await pdfPageTexts(single.bytes);
  assert(
    texts[0].includes("Doc1 Page1") && texts[1].includes("Doc1 Page3"),
    `unexpected selected split text ${JSON.stringify(texts)}`,
  );

  await segment(page, "Split mode", "Page ranges").click();
  await page.locator("#split-ranges").fill("1-2, 3");
  await page.getByRole("button", { name: "Split into 2 PDFs" }).click();
  await page.getByRole("heading", { name: "2 PDFs are ready" }).waitFor({ timeout: 30000 });
  const zip = await downloadByClick(page, page.getByRole("button", { name: /^Download all \(2\) as ZIP$/ }));
  assert(zip.suggested === "doc1-split.zip", `unexpected split zip name ${zip.suggested}`);
  const entries = readZip(zip.bytes);
  assert(entries.length === 2, `expected 2 zip entries, got ${entries.length}`);
  const rangeA = await PDFDocument.load(entries[0].data);
  const rangeB = await PDFDocument.load(entries[1].data);
  assert(rangeA.getPageCount() === 2 && rangeB.getPageCount() === 1, "range split page counts are wrong");
  const rangeAText = await pdfPageTexts(entries[0].data);
  const rangeBText = await pdfPageTexts(entries[1].data);
  assert(
    rangeAText[0].includes("Doc1 Page1") && rangeAText[1].includes("Doc1 Page2"),
    `range A should contain pages 1 and 2, got ${JSON.stringify(rangeAText)}`,
  );
  assert(rangeBText[0].includes("Doc1 Page3"), `range B should contain page 3, got ${JSON.stringify(rangeBText)}`);

  await segment(page, "Split mode", "Every N pages").click();
  await page.getByRole("button", { name: "Split into 3 PDFs" }).click();
  await page.getByRole("heading", { name: "3 PDFs are ready" }).waitFor({ timeout: 30000 });
  const zip3 = await downloadByClick(page, page.getByRole("button", { name: /^Download all \(3\) as ZIP$/ }));
  const each = readZip(zip3.bytes);
  assert(each.length === 3, `expected 3 single-page PDFs, got ${each.length}`);
  for (const entry of each) {
    const eachDoc = await PDFDocument.load(entry.data);
    assert(eachDoc.getPageCount() === 1, `${entry.name} should have 1 page`);
  }
  tracker.assertClean("pdf split");
  await page.close();
});

console.log("\nPDF to image");
await step("Converts selected PDF pages to JPG and PNG at 150 DPI, single and as a ZIP", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/pdf-to-image/`, { waitUntil: "load" });
  await upload(page, FILES.doc1);
  await page.getByRole("heading", { name: /^Preview/ }).waitFor({ timeout: 30000 });
  await segment(page, "Pages to convert", "Pages").click();
  await page.locator("#p2i-range").fill("1, 3");
  await page.getByRole("button", { name: "Convert 2 pages to JPG" }).click();
  await page.getByRole("heading", { name: "2 images are ready" }).waitFor({ timeout: 60000 });
  const zip = await downloadByClick(page, page.getByRole("button", { name: /^Download all \(2\) as ZIP$/ }));
  assert(zip.suggested === "doc1-images-jpg.zip", `unexpected image zip name ${zip.suggested}`);
  const entries = readZip(zip.bytes);
  assert(entries.length === 2, `expected 2 images, got ${entries.length}`);
  assert(
    entries[0].name === "doc1-page-01.jpg" && entries[1].name === "doc1-page-03.jpg",
    `unexpected image names ${entries.map((entry) => entry.name).join(", ")}`,
  );
  for (const entry of entries) {
    assert(isJpeg(entry.data), `${entry.name} is not a JPEG`);
    const size = jpegSize(entry.data);
    assert(
      Math.abs(size.width - 833) <= 1 && Math.abs(size.height - 1250) <= 1,
      `${entry.name} has unexpected size ${size.width}x${size.height}`,
    );
  }

  await segment(page, "Image format", "PNG").click();
  await page.locator("#p2i-range").fill("2");
  await page.getByRole("button", { name: "Convert 1 page to PNG" }).click();
  await page.getByRole("heading", { name: "Your image is ready" }).waitFor({ timeout: 60000 });
  const pngDl = await downloadByClick(page, page.getByRole("button", { name: "Download image" }));
  assert(pngDl.suggested === "doc1-page-02.png", `unexpected PNG name ${pngDl.suggested}`);
  const png = decodePng(pngDl.bytes);
  assert(
    Math.abs(png.width - 1250) <= 1 && Math.abs(png.height - 833) <= 1,
    `rotated PNG size ${png.width}x${png.height} should be 1250x833`,
  );
  tracker.assertClean("pdf to image");
  await page.close();
});

console.log("\nPDF compression");
await step("Rebuilds without losing text, then rasterizes to a target size with warning and acknowledgement", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/pdf-compress/`, { waitUntil: "load" });
  await upload(page, FILES.doc1);
  const losslessButton = page.getByRole("button", { name: "Rebuild PDF without losing quality" });
  await losslessButton.waitFor({ timeout: 30000 });
  await losslessButton.click();
  await page.getByRole("heading", { name: "Compressed PDF is ready" }).waitFor({ timeout: 30000 });
  const lossless = await downloadByClick(page, page.getByRole("button", { name: "Download compressed PDF" }));
  assert(lossless.suggested === "doc1-compressed.pdf", `unexpected compressed name ${lossless.suggested}`);
  const losslessDoc = await PDFDocument.load(lossless.bytes);
  assert(losslessDoc.getPageCount() === 3, `lossless PDF should have 3 pages, got ${losslessDoc.getPageCount()}`);
  const losslessTexts = await pdfPageTexts(lossless.bytes);
  assert(
    losslessTexts[0].includes("Doc1 Page1") && losslessTexts[2].includes("Doc1 Page3"),
    `lossless text missing: ${JSON.stringify(losslessTexts)}`,
  );

  await segment(page, "Compression method", "Rasterize pages").click();
  const rasterButton = page.getByRole("button", { name: "Rasterize and compress 3 pages" });
  assert(await rasterButton.isDisabled(), "rasterize button must be disabled before acknowledgement");
  await page.locator("#compress-ack").check();
  await page.locator("#compress-dpi").selectOption("72");
  await page.locator("#compress-target").fill("1");
  await rasterButton.click();
  await page.getByText(/target is too small/i).waitFor({ timeout: 10000 });
  await page.locator("#compress-target").fill("500");
  await rasterButton.click();
  await page.getByRole("heading", { name: "Compressed PDF is ready" }).waitFor({ timeout: 60000 });
  await page.getByText(/Target met:/).waitFor({ timeout: 5000 });
  const raster = await downloadByClick(page, page.getByRole("button", { name: "Download compressed PDF" }));
  const rasterDoc = await PDFDocument.load(raster.bytes);
  assert(rasterDoc.getPageCount() === 3, `raster PDF should have 3 pages, got ${rasterDoc.getPageCount()}`);
  const sizes = rasterDoc.getPages().map((p) => `${Math.round(p.getWidth())}x${Math.round(p.getHeight())}`);
  assert(
    JSON.stringify(sizes) === JSON.stringify(["400x600", "600x400", "400x600"]),
    `unexpected raster page sizes ${JSON.stringify(sizes)}`,
  );
  const rasterTexts = await pdfPageTexts(raster.bytes);
  assert(
    rasterTexts.every((text) => text === ""),
    `raster PDF should not contain selectable text, got ${JSON.stringify(rasterTexts)}`,
  );
  tracker.assertClean("pdf compression");
  await page.close();
});

console.log("\nPDF page manager");
await step("Reorders, rotates, duplicates, deletes and adds a blank page; extracts selected pages", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/pdf-page-manager/`, { waitUntil: "load" });
  await upload(page, FILES.doc1);
  await until(async () => (await page.locator("article").count()) === 3, { message: "3 page cards", timeout: 30000 });
  await until(
    async () => /400\D+600 pt/.test(await page.locator("article").first().innerText()),
    { message: "real page dimensions load", timeout: 15000 },
  );

  await page.getByRole("button", { name: "Duplicate page 1" }).click();
  await until(async () => (await page.locator("article").count()) === 4, { message: "duplicate added" });
  await page.getByRole("button", { name: "Rotate page 2 right" }).click();
  await page.getByRole("button", { name: "Delete page 3" }).click();
  await until(async () => (await page.locator("article").count()) === 3, { message: "page deleted" });
  await page.getByRole("button", { name: "Add blank page" }).click();
  await until(async () => (await page.locator("article").count()) === 4, { message: "blank page added" });
  await page.getByRole("button", { name: "Move page 4 earlier" }).click();
  await page.getByRole("button", { name: "Save PDF (4 pages)" }).click();
  await page.getByRole("heading", { name: "Your edited PDF is ready" }).waitFor({ timeout: 60000 });
  const editedDl = await downloadByClick(page, page.getByRole("button", { name: "Download PDF" }));
  assert(editedDl.suggested === "doc1-edited.pdf", `unexpected edited name ${editedDl.suggested}`);
  const edited = await PDFDocument.load(editedDl.bytes);
  assert(edited.getPageCount() === 4, `edited PDF should have 4 pages, got ${edited.getPageCount()}`);
  const rotations = edited.getPages().map((p) => p.getRotation().angle);
  assert(
    JSON.stringify(rotations) === JSON.stringify([0, 90, 0, 0]),
    `unexpected edited rotations ${JSON.stringify(rotations)}`,
  );
  const editedSizes = edited.getPages().map((p) => `${Math.round(p.getWidth())}x${Math.round(p.getHeight())}`);
  assert(
    JSON.stringify(editedSizes) === JSON.stringify(["400x600", "400x600", "400x600", "400x600"]),
    `unexpected edited page sizes ${JSON.stringify(editedSizes)}`,
  );
  const editedTexts = await pdfPageTexts(editedDl.bytes);
  assert(
    JSON.stringify(editedTexts) === JSON.stringify(["Doc1 Page1", "Doc1 Page1", "", "Doc1 Page3"]),
    `unexpected edited page contents ${JSON.stringify(editedTexts)}`,
  );

  await page.getByRole("button", { name: "Reset pages" }).click();
  await until(async () => (await page.locator("article").count()) === 3, { message: "reset to 3 pages" });
  await page.locator('input[aria-label="Select page 1 for extraction"]').check();
  await page.locator('input[aria-label="Select page 3 for extraction"]').check();
  await page.getByRole("button", { name: "Extract 2 selected pages" }).click();
  await page.getByRole("heading", { name: "Selected pages extracted" }).waitFor({ timeout: 30000 });
  const extractDl = await downloadByClick(page, page.getByRole("button", { name: "Download extracted PDF" }));
  assert(extractDl.suggested === "doc1-extracted.pdf", `unexpected extracted name ${extractDl.suggested}`);
  const extracted = await PDFDocument.load(extractDl.bytes);
  assert(extracted.getPageCount() === 2, `extracted PDF should have 2 pages, got ${extracted.getPageCount()}`);
  const extractedTexts = await pdfPageTexts(extractDl.bytes);
  assert(
    extractedTexts[0].includes("Doc1 Page1") && extractedTexts[1].includes("Doc1 Page3"),
    `unexpected extracted text ${JSON.stringify(extractedTexts)}`,
  );
  tracker.assertClean("pdf page manager");
  await page.close();
});

console.log("\nPDF annotate");
await step("Adds watermark, page numbers, text, shapes and a signature image; rejects non-Latin text", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/pdf-annotate/`, { waitUntil: "load" });
  await upload(page, FILES.doc1);
  await page.locator("#wm-text").waitFor({ timeout: 30000 });

  // Non-Latin annotation text is refused with a clear message.
  await page.locator("#wm-enabled").click();
  await page.locator("#wm-text").fill("\u0985");
  await page.getByRole("button", { name: "Apply annotations" }).click();
  await page.getByText(/only supports English \/ Latin characters/i).waitFor({ timeout: 10000 });
  await page.locator("#wm-text").fill("DRAFT SMOKE");

  await segment(page, "Annotation type", "Page numbers").click();
  await page.locator("#pn-enabled").click();

  await segment(page, "Annotation type", "Text").click();
  await page.getByRole("button", { name: "Add text annotation" }).click();

  await segment(page, "Annotation type", "Shapes").click();
  await page.getByRole("button", { name: "Add shape" }).click();
  await segment(page, "Shape style", "Highlight").click();
  await page.getByRole("button", { name: "Add shape" }).click();

  await segment(page, "Annotation type", "Image").click();
  await page.locator("#stamp-image").setInputFiles(FILES.signature);
  await page.getByText("Selected: signature.png (PNG)").waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "Add image to annotations" }).click();
  await page.getByRole("heading", { name: /Individual annotations \(4\)/ }).waitFor({ timeout: 10000 });

  await page.getByRole("button", { name: "Apply annotations" }).click();
  await page.getByRole("heading", { name: "Annotated PDF is ready" }).waitFor({ timeout: 60000 });
  const annotatedDl = await downloadByClick(page, page.getByRole("button", { name: "Download annotated PDF" }));
  assert(annotatedDl.suggested === "doc1-annotated.pdf", `unexpected annotated name ${annotatedDl.suggested}`);
  assert(isPdf(annotatedDl.bytes), "annotated output is not a PDF");
  const annotatedDoc = await PDFDocument.load(annotatedDl.bytes);
  assert(annotatedDoc.getPageCount() === 3, `annotated PDF should have 3 pages, got ${annotatedDoc.getPageCount()}`);
  const annotatedRaw = Buffer.from(annotatedDl.bytes).toString("latin1");
  assert(/\/Subtype\s*\/Image/.test(annotatedRaw), "signature image was not embedded in the PDF");
  const annotatedTexts = await pdfPageTexts(annotatedDl.bytes);
  for (let index = 0; index < 3; index += 1) {
    const text = annotatedTexts[index];
    assert(/DRAFT\s*SMOKE/.test(text), `page ${index + 1} is missing the watermark: ${JSON.stringify(text)}`);
    assert(
      new RegExp(`Page\\s*${index + 1}\\s*of\\s*3`).test(text),
      `page ${index + 1} is missing its page number: ${JSON.stringify(text)}`,
    );
  }
  assert(/Approved/.test(annotatedTexts[0]), `text annotation missing on page 1: ${JSON.stringify(annotatedTexts[0])}`);
  tracker.assertClean("pdf annotate");
  await page.close();
});

console.log("\nPDF protect");
await step("Encrypts with AES-256, enforces the password and builds an authorised flattened unlocked copy", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/pdf-protect/`, { waitUntil: "load" });
  await upload(page, FILES.doc1);
  await page.locator("#protect-password").waitFor({ timeout: 30000 });

  await page.locator("#protect-password").fill("open123");
  await page.locator("#protect-confirm").fill("open124");
  await page.getByRole("button", { name: "Protect PDF with password" }).click();
  await page.getByText("The two passwords do not match.").waitFor({ timeout: 10000 });
  await page.locator("#protect-confirm").fill("open123");
  await page.getByRole("button", { name: "Advanced: set a separate owner password" }).click();
  await page.locator("#protect-owner").fill("owner456");
  await page.getByRole("button", { name: "Protect PDF with password" }).click();
  await page.getByRole("heading", { name: "Protected PDF is ready" }).waitFor({ timeout: 30000 });
  const protectedDl = await downloadByClick(page, page.getByRole("button", { name: "Download doc1-protected.pdf" }));
  assert(protectedDl.suggested === "doc1-protected.pdf", `unexpected protected name ${protectedDl.suggested}`);
  assert(isPdf(protectedDl.bytes), "protected file is not a PDF");
  const raw = Buffer.from(protectedDl.bytes).toString("latin1");
  assert(/\/CFM\s*\/AESV3\b/.test(raw), "expected the AESV3 (256-bit AES) crypt filter");
  assert(/\/V\s+5\b/.test(raw) && /\/R\s+5\b/.test(raw), "expected revision-5 encryption dictionary");
  assert(!/\/AESV2\b/.test(raw), "must not silently downgrade to AES-128");

  let rejected = false;
  try {
    await openPdfWithPdfJs(protectedDl.bytes);
  } catch (error) {
    rejected = error?.name === "PasswordException";
  }
  assert(rejected, "protected PDF opened without a password");
  rejected = false;
  try {
    await openPdfWithPdfJs(protectedDl.bytes, "wrongpass");
  } catch (error) {
    rejected = error?.name === "PasswordException";
  }
  assert(rejected, "protected PDF opened with the wrong password");
  const locked = await openPdfWithPdfJs(protectedDl.bytes, "open123");
  assert(locked.numPages === 3, `protected PDF should have 3 pages, got ${locked.numPages}`);
  const perms = await locked.getPermissions();
  assert(perms.has(4) && perms.has(32), `expected printing and annotation permissions, got ${[...perms]}`);
  assert(
    !perms.has(8) && !perms.has(16) && !perms.has(1024),
    `editing, copying and assembly should be blocked, got ${[...perms]}`,
  );
  const lockedPage = await locked.getPage(1);
  const lockedText = (await lockedPage.getTextContent()).items
    .map((item) => ("str" in item ? item.str : ""))
    .join("");
  assert(lockedText.includes("Doc1 Page1"), `protected PDF text could not be decrypted: ${lockedText}`);
  await locked.loadingTask.destroy();

  // Unlock copy flow using the protected download as input (saved under a clean name).
  const protectedFixture = path.join(FIX, "doc1-protected.pdf");
  await writeFile(protectedFixture, protectedDl.bytes);
  await segment(page, "Protection action", "Remove a password (unlock copy)").click();
  await upload(page, protectedFixture);
  await page.locator("#unlock-password").waitFor({ timeout: 30000 });
  const unlockButton = page.getByRole("button", { name: "Remove password and build unlocked copy" });
  assert(await unlockButton.isDisabled(), "unlock must require the authorisation checkbox");
  await page.locator("#unlock-authorized").check();
  await page.locator("#unlock-password").fill("wrongpass");
  await unlockButton.click();
  await page.getByText(/did not unlock this PDF/i).waitFor({ timeout: 30000 });
  await page.locator("#unlock-password").fill("open123");
  await unlockButton.click();
  await page.getByRole("heading", { name: "Unlocked copy is ready" }).waitFor({ timeout: 90000 });
  const unlockedDl = await downloadByClick(page, page.getByRole("button", { name: "Download doc1-protected-unlocked.pdf" }), 60000);
  assert(unlockedDl.suggested === "doc1-protected-unlocked.pdf", `unexpected unlocked name ${unlockedDl.suggested}`);
  const unlockedRaw = Buffer.from(unlockedDl.bytes).toString("latin1");
  assert(!/\/Encrypt\b/.test(unlockedRaw), "unlocked copy should not be encrypted");
  const unlockedDoc = await PDFDocument.load(unlockedDl.bytes);
  assert(unlockedDoc.getPageCount() === 3, `unlocked copy should have 3 pages, got ${unlockedDoc.getPageCount()}`);
  const unlockedTexts = await pdfPageTexts(unlockedDl.bytes);
  assert(
    unlockedTexts.every((text) => text === ""),
    `unlocked copy should be flattened without selectable text, got ${JSON.stringify(unlockedTexts)}`,
  );
  tracker.assertClean("pdf protect");
  await page.close();
});

console.log("\nPDF insights");
await step("Reads metadata and page sizes, and flags the blank page in a mixed-size PDF", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/pdf-insights/`, { waitUntil: "load" });
  await upload(page, FILES.insights);
  await page.getByRole("heading", { name: "Document metadata" }).waitFor({ timeout: 30000 });
  await page.getByText("Insights Demo", { exact: true }).waitFor({ timeout: 15000 });
  await page.getByText("Smoke Tester", { exact: true }).waitFor({ timeout: 15000 });
  await page.getByText("Checking metadata", { exact: true }).waitFor({ timeout: 15000 });
  assert((await page.getByText("PDF 1.7", { exact: true }).count()) >= 1, "PDF version badge missing");
  await page.getByText("2 different page sizes").waitFor({ timeout: 15000 });

  await until(async () => (await page.locator("tbody tr").count()) === 3, { message: "3 page rows", timeout: 15000 });
  const rows = page.locator("tbody tr");
  const row1 = await rows.nth(0).innerText();
  const row2 = await rows.nth(1).innerText();
  const row3 = await rows.nth(2).innerText();
  assert(/A4/.test(row1) && /Portrait/.test(row1) && /595\.28 .*841\.89 pt/.test(row1), `unexpected row 1: ${row1}`);
  assert(/A4/.test(row2) && /Portrait/.test(row2), `unexpected row 2: ${row2}`);
  assert(/Letter/.test(row3) && /Landscape/.test(row3) && /792 .* 612 pt/.test(row3), `unexpected row 3: ${row3}`);
  assert(/210 .* 297 mm/.test(row1), `row 1 should show millimetres: ${row1}`);
  assert(/0\u00b0/.test(row1), `row 1 should show stored rotation: ${row1}`);

  await page.getByRole("button", { name: "Scan for blank pages" }).click();
  await page.getByText(/1 page looks blank:\s*2/).waitFor({ timeout: 60000 });
  assert((await page.getByText("0.000% ink").count()) >= 1, "blank page should report 0.000% ink");
  await page.getByText("Show ink coverage for all pages").click();
  const coverageDetails = page
    .locator("details")
    .filter({ hasText: "Show ink coverage for all pages" });
  assert((await coverageDetails.locator("li").count()) === 3, "coverage details should list all 3 pages");
  tracker.assertClean("pdf insights");
  await page.close();
});

console.log("\nDocument scanner");
await step("Detects a page, corrects perspective, enhances it and exports a 1-page PDF", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/document-scanner/`, { waitUntil: "load" });
  await upload(page, FILES.document);
  // Edge detection runs in the scanner worker (OpenCV.js is fetched on demand).
  const preview = page.locator('img[alt="Preview of the corrected and enhanced page"]').first();
  await preview.waitFor({ timeout: 90000 });
  const previewBox = await preview.boundingBox();
  assert(previewBox && previewBox.width > 80 && previewBox.height > 80, "corrected preview is empty");
  // OpenCV detection on this clean photo should find the page, not fall back.
  await page.getByText("The page was found and straightened automatically").waitFor({ timeout: 30000 });
  // The page is straightened automatically — no manual four-corner dragging.
  assert(
    (await page.getByRole("button", { name: /^(Top|Bottom)-(left|right) corner/i }).count()) === 0,
    "manual corner handles should no longer be offered",
  );

  await page.getByRole("button", { name: "Add page to document" }).click();
  await page.getByText("1 page scanned").waitFor({ timeout: 90000 });
  // Preview renders the captured pages and Download PDF saves them.
  await page.getByRole("button", { name: "Preview PDF" }).click();
  const pdfPreview = page.getByRole("dialog", { name: "PDF preview" });
  await pdfPreview.waitFor({ timeout: 30000 });
  await pdfPreview.locator("img").first().waitFor({ timeout: 30000 });
  await pdfPreview.getByRole("button", { name: "Close PDF preview" }).click();
  await pdfPreview.waitFor({ state: "hidden", timeout: 10000 });

  // Direct single-page image downloads.
  const jpg = await downloadByClick(page, page.getByRole("button", { name: "Download as JPG", exact: true }));
  assert(jpg.suggested.toLowerCase().endsWith(".jpg"), `unexpected JPG filename ${jpg.suggested}`);
  assert(jpg.bytes[0] === 0xff && jpg.bytes[1] === 0xd8, "JPG download is not a JPEG");
  await closeReadyDialog(page, "Your JPG image is ready");
  const png = await downloadByClick(page, page.getByRole("button", { name: "Download as PNG", exact: true }));
  assert(png.suggested.toLowerCase().endsWith(".png"), `unexpected PNG filename ${png.suggested}`);
  assert(isPng(png.bytes), "PNG download is not a PNG");
  await closeReadyDialog(page, "Your PNG image is ready");

  const dl = await downloadByClick(page, page.getByRole("button", { name: "Download as PDF", exact: true }));
  await page.getByText("Your PDF is ready").waitFor({ timeout: 60000 });
  await closeReadyDialog(page, "Your PDF is ready");
  assert(dl.suggested.endsWith(".pdf"), `unexpected filename ${dl.suggested}`);
  assert(dl.bytes.subarray(0, 5).toString("ascii") === "%PDF-", "missing PDF header");
  const pdf = await PDFDocument.load(dl.bytes);
  assert(pdf.getPageCount() === 1, `expected 1 page, got ${pdf.getPageCount()}`);
  const size = pdf.getPage(0).getSize();
  assert(
    Math.abs(size.width - 595.28) < 0.5 && Math.abs(size.height - 841.89) < 0.5,
    `unexpected page size ${size.width}x${size.height}`,
  );
  tracker.assertClean("document scanner");
  await page.close();
});

console.log("\nID card scanner");
await step("ID card scanner cleans a card photo and exports a 1-page PDF", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/id-card-scanner/`, { waitUntil: "load" });
  await page.getByRole("heading", { name: "Front of the card", exact: true }).waitFor({ timeout: 15000 });
  await upload(page, FILES.document, 0);
  // The corrected front preview appears once the camera-side worker finishes.
  await page.locator('img[alt="Corrected front of the card"]').waitFor({ timeout: 90000 });
  const dl = await downloadByClick(page, page.getByRole("button", { name: "Download as PDF", exact: true }));
  await page.getByText("Your ID card PDF is ready").waitFor({ timeout: 60000 });
  await closeReadyDialog(page, "Your ID card PDF is ready");
  assert(dl.suggested === "id-card.pdf", `unexpected filename ${dl.suggested}`);
  const pdf = await PDFDocument.load(dl.bytes);
  assert(pdf.getPageCount() === 1, `expected 1 page with only a front, got ${pdf.getPageCount()}`);
  tracker.assertClean("id card scanner");
  await page.close();
});

console.log("\nCover page maker");
await step("Draws a cover page, downloads PNG and A4 PDF, and saves it in the browser", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/cover-page-maker/`, { waitUntil: "load" });
  await page.locator("#cover-university").fill("Example University");
  await page.locator("#cover-studentName").fill("Ayesha Rahman");
  await page.locator("#cover-courseCode").fill("PHY 101");
  await until(
    async () => {
      const box = await page
        .locator('canvas[aria-label="Cover page preview"]')
        .evaluate((node) => ({ w: node.width, h: node.height }));
      return box.w === 900 && box.h > 1000;
    },
    { message: "cover preview canvas", timeout: 20000 },
  );
  const png = await downloadByClick(page, page.getByRole("button", { name: "Download PNG" }));
  assert(png.suggested.endsWith(".png"), `unexpected PNG filename ${png.suggested}`);
  assert(isPng(png.bytes), "cover PNG is not a PNG");
  const decoded = decodePng(png.bytes);
  assert(decoded.width === 1240, `cover PNG width ${decoded.width}`);
  const pdfDl = await downloadByClick(page, page.getByRole("button", { name: "Download A4 PDF" }));
  const doc = await PDFDocument.load(pdfDl.bytes);
  assert(doc.getPageCount() === 1, "cover PDF should be 1 page");
  const size = doc.getPage(0).getSize();
  assert(Math.abs(size.width - 595.28) < 0.5 && Math.abs(size.height - 841.89) < 0.5, "cover PDF should be A4 portrait");
  await page.getByRole("button", { name: "Save design" }).click();
  await page.getByText("was saved in this browser").waitFor({ timeout: 10000 });
  await page.getByRole("button", { name: "Open" }).first().waitFor({ timeout: 5000 });
  tracker.assertClean("cover page maker");
  await page.close();
});

console.log("\nStudy tools");
await step("GPA calculator, attendance calculator and word counter give correct results", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);
  await page.goto(`${BASE}/gpa-calculator/`, { waitUntil: "load" });
  await page.getByText("3.77").first().waitFor({ timeout: 10000 });

  await page.goto(`${BASE}/attendance-calculator/`, { waitUntil: "load" });
  await page.getByText("You can still miss 4 more classes").waitFor({ timeout: 10000 });

  await page.goto(`${BASE}/word-counter/`, { waitUntil: "load" });
  await page.locator("#wc-text").fill("One two three.");
  await page.getByText("3", { exact: true }).first().waitFor({ timeout: 5000 });
  tracker.assertClean("study tools");
  await page.close();
});

console.log("\nGenerators");
await step("QR preview renders Bangla content and every barcode format draws bars", async () => {
  const page = await openPage();
  const tracker = trackPageErrors(page);

  // QR: non-Latin content must actually reach the preview canvas.
  await page.goto(`${BASE}/qr-code-generator/`, { waitUntil: "load" });
  await page.locator("#qr-text").fill("বাংলা টেকসুইকিট");
  await page.locator('canvas[aria-label="QR code preview"]').waitFor({ timeout: 15000 });
  const qr = await page.locator('canvas[aria-label="QR code preview"]').evaluate((node) => {
    const ctx = node.getContext("2d");
    if (!ctx || !node.width) return { width: 0, dark: 0 };
    const data = ctx.getImageData(0, 0, node.width, node.height).data;
    let dark = 0;
    for (let index = 0; index < data.length; index += 4) if (data[index] < 128) dark += 1;
    return { width: node.width, dark };
  });
  assert(qr.width > 0 && qr.dark > 200, `QR preview looks blank (${qr.width}px wide, ${qr.dark} dark pixels)`);
  const svgDl = await downloadByClick(page, page.getByRole("button", { name: "Download SVG (vector)" }));
  assert(svgDl.suggested.endsWith(".svg"), `unexpected SVG filename ${svgDl.suggested}`);
  assert(svgDl.bytes.toString("utf8").includes("<svg"), "QR SVG download is not SVG markup");

  // Barcode: UPC-A used to throw ("UPCA is not a function") because JsBarcode
  // registers the encoder as `UPC`.
  await page.goto(`${BASE}/barcode-generator/`, { waitUntil: "load" });
  for (const format of ["CODE128", "CODE39", "EAN13", "EAN8", "UPCA", "ITF14"]) {
    await page.locator("#bc-format").selectOption(format);
    await until(
      async () => {
        const bars = await page
          .locator('svg[aria-label="Barcode preview"]')
          .evaluate((node) => node.querySelectorAll("rect").length);
        return bars > 5;
      },
      { message: `${format} barcode preview`, timeout: 10000 },
    );
  }
  assert((await page.getByText("Could not draw barcode").count()) === 0, "a barcode format failed to render");
  tracker.assertClean("generators");
  await page.close();
});

console.log("\nService worker");
await step("Registers the service worker on the home page", async () => {
  const swContext = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  const page = await swContext.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "load" });
  const registered = await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return "unsupported";
    const registration = await Promise.race([
      navigator.serviceWorker.ready.then(() => "ready"),
      new Promise((resolve) => setTimeout(() => resolve("timeout"), 8000)),
    ]);
    return registration;
  });
  await swContext.close();
  assert(registered === "ready", `service worker did not become ready (${registered})`);
});

/* ───────────────────────────── Report ───────────────────────────── */

await browser.close();
server.close();

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
if (failed.length > 0) {
  for (const failure of failed) console.log(`- ${failure.name}: ${failure.error?.message ?? failure.error}`);
  process.exit(1);
}
