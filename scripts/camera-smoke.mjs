#!/usr/bin/env node
/**
 * Camera check for the Images → PDF scanner.
 *
 * The main smoke suite cannot exercise the camera (headless Chrome has no
 * capture device), so this script renders a real document in Chrome, writes it
 * out as a Y4M clip and feeds it to Chrome's fake camera. That lets it walk the
 * whole CamScanner flow: live edge detection over the viewfinder, Auto mode
 * firing the shutter by itself, Single mode crop-and-save with text recognition,
 * a watermark and a drawn signature on the captured page, Batch mode, Done and
 * the final PDF.
 *
 * Usage:
 *   npm run build && node scripts/camera-smoke.mjs
 *   CHROME_PATH="C:/path/to/chrome.exe" node scripts/camera-smoke.mjs
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { mkdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "out");
const WORK = path.join(tmpdir(), "student-toolkit-camera");
const VIDEO = path.join(WORK, "page.y4m");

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
  ".wasm": "application/wasm",
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith("/")) pathname += "index.html";
    const filePath = path.join(OUT, pathname);
    if (!filePath.startsWith(OUT) || !statSync(filePath).isFile()) {
      res.writeHead(404).end("not found");
      return;
    }
    const body = readFileSync(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(filePath).toLowerCase()] ?? "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(body);
  } catch {
    res.writeHead(500).end("error");
  }
});

const port = await new Promise((resolve) => {
  server.listen(0, "127.0.0.1", () => resolve(server.address().port));
});
const BASE = `http://127.0.0.1:${port}`;

/* ───────────────────────────── Fake camera feed ───────────────────────────── */

/**
 * Renders a portrait "document" in Chrome — a white page with real words on a
 * dark desk — and writes it out as a Y4M clip for the fake camera device.
 * Portrait matters: it keeps the auto-rotate rule from turning the text on its
 * side, exactly as a real photo of a page would behave.
 */
async function generateCameraClip(file, { width = 360, height = 480, frames = 200, fps = 15 } = {}) {
  const helper = await chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: ["--disable-gpu"],
  });
  let rgba;
  try {
    const page = await helper.newPage();
    const base64 = await page.evaluate(
      ({ w, h }) => {
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.fillStyle = "#2b2f36";
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = "#f8f7f3";
        ctx.fillRect(20, 15, w - 40, h - 30);
        ctx.strokeStyle = "#14181d";
        ctx.lineWidth = 4;
        ctx.strokeRect(20, 15, w - 40, h - 30);
        ctx.fillStyle = "#12161b";
        ctx.font = "bold 36px Arial, sans-serif";
        ctx.fillText("INVOICE", 46, 120);
        ctx.font = "30px Arial, sans-serif";
        ctx.fillText("Total 1500", 46, 190);
        ctx.fillText("12 June 2027", 46, 255);
        ctx.font = "26px Arial, sans-serif";
        ctx.fillText("Student Toolkit", 46, 325);
        const { data } = ctx.getImageData(0, 0, w, h);
        let binary = "";
        for (let index = 0; index < data.length; index += 0x8000) {
          binary += String.fromCharCode.apply(null, Array.from(data.subarray(index, index + 0x8000)));
        }
        return btoa(binary);
      },
      { w: width, h: height },
    );
    rgba = Buffer.from(base64, "base64");
  } finally {
    await helper.close();
  }

  const luma = Buffer.alloc(width * height);
  const u = Buffer.alloc((width / 2) * (height / 2));
  const v = Buffer.alloc((width / 2) * (height / 2));
  for (let row = 0; row < height; row += 1) {
    for (let col = 0; col < width; col += 1) {
      const offset = (row * width + col) * 4;
      const r = rgba[offset];
      const g = rgba[offset + 1];
      const b = rgba[offset + 2];
      luma[row * width + col] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      if (row % 2 === 0 && col % 2 === 0) {
        const index = (row / 2) * (width / 2) + col / 2;
        u[index] = Math.round(-0.169 * r - 0.331 * g + 0.5 * b + 128);
        v[index] = Math.round(0.5 * r - 0.419 * g - 0.081 * b + 128);
      }
    }
  }

  const header = Buffer.from(`YUV4MPEG2 W${width} H${height} F${fps}:1 Ip A1:1 C420\n`, "ascii");
  const frameHeader = Buffer.from("FRAME\n", "ascii");
  const frame = Buffer.concat([frameHeader, luma, u, v]);
  const chunks = [header];
  for (let index = 0; index < frames; index += 1) chunks.push(frame);
  writeFileSync(file, Buffer.concat(chunks));
}

/* ───────────────────────────── Helpers ───────────────────────────── */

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

/**
 * Checks that a full-screen overlay is really pinned to the viewport: portaled
 * straight into document.body, no lingering transform (which can trap fixed
 * children), and covering the entire viewport edge to edge.
 */
async function expectFullscreen(target, selector, label) {
  const box = await target.evaluate((sel) => {
    const node = document.querySelector(sel);
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return {
      parentIsBody: node.parentElement === document.body,
      position: style.position,
      transform: style.transform,
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    };
  }, selector);
  assert(box, `${label}: not found`);
  assert(box.parentIsBody, `${label}: should be portaled into document.body`);
  assert(box.position === "fixed", `${label}: expected position fixed, got ${box.position}`);
  assert(box.transform === "none", `${label}: expected no transform, got ${box.transform}`);
  assert(box.left <= 0.5 && box.top <= 0.5, `${label}: should start at the viewport origin`);
  assert(
    Math.abs(box.width - box.viewportWidth) <= 1 && Math.abs(box.height - box.viewportHeight) <= 1,
    `${label}: should cover the whole viewport (${box.width}x${box.height} vs ${box.viewportWidth}x${box.viewportHeight})`,
  );
}

/** The video element itself should also fill the viewport behind the controls. */
async function expectVideoFullscreen(target, selector, label) {
  const box = await target.evaluate((sel) => {
    const node = document.querySelector(sel);
    if (!node) return null;
    const rect = node.getBoundingClientRect();
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    };
  }, selector);
  assert(box, `${label}: video not found`);
  assert(
    box.left <= 0.5 &&
      box.top <= 0.5 &&
      Math.abs(box.width - box.viewportWidth) <= 1 &&
      Math.abs(box.height - box.viewportHeight) <= 1,
    `${label}: video should fill the viewport (${box.width}x${box.height} vs ${box.viewportWidth}x${box.viewportHeight})`,
  );
}

let failed = 0;
async function step(name, fn) {
  const started = Date.now();
  try {
    await fn();
    console.log(`  PASS  ${name} (${Date.now() - started} ms)`);
  } catch (error) {
    failed += 1;
    console.log(`  FAIL  ${name}\n        ${String(error?.message ?? error).split("\n").join("\n        ")}`);
    if (page && !page.isClosed()) {
      const shot = path.join(WORK, `failure-${failed}.png`);
      await page.screenshot({ path: shot }).catch(() => undefined);
      console.log(`        screenshot: ${shot}`);
    }
  }
}

async function waitFor(pageFunction, { timeout = 30000, message = "condition", arg = null } = {}) {
  try {
    await page.waitForFunction(pageFunction, arg, { timeout, polling: 150 });
  } catch {
    throw new Error(`Timed out waiting for ${message}`);
  }
}

/** Number of thumbnails currently sitting in the camera's capture strip. */
async function shotCount() {
  return page.evaluate(() => document.querySelectorAll('[role="dialog"][aria-label="Scan with the camera"] ul li').length);
}

/** Wait until the strip shows `count` pages and none of them is still processing. */
async function waitForShots(count, timeout = 60000) {
  await waitFor(
    (expected) => {
      const items = document.querySelectorAll('[role="dialog"][aria-label="Scan with the camera"] ul li');
      if (items.length !== expected) return false;
      const busy = document.querySelector(
        '[role="dialog"][aria-label="Scan with the camera"] button[aria-label*="still processing"]',
      );
      return !busy;
    },
    { timeout, message: `${count} processed page(s) in the strip`, arg: count },
  );
  return shotCount();
}

/** Wait for processing to settle and report how many pages the strip holds. */
async function settleShots(timeout = 60000) {
  await waitFor(
    () =>
      !document.querySelector(
        '[role="dialog"][aria-label="Scan with the camera"] button[aria-label*="still processing"]',
      ),
    { timeout, message: "the capture strip to stop processing" },
  );
  const before = await shotCount();
  await page.waitForTimeout(1200);
  const after = await shotCount();
  assert(before === after, `the capture strip kept changing on its own (${before} → ${after})`);
  return after;
}

/** Close the full-screen "file is ready" sheet after checking its native download link. */
async function closeReadyDialog(expectedTitle) {
  const sheet = page
    .getByRole("dialog")
    .filter({ has: page.getByRole("button", { name: "Done", exact: true }) });
  await sheet.waitFor({ timeout: 30000 });
  if (expectedTitle) {
    const label = await sheet.getAttribute("aria-label");
    assert(label === expectedTitle, `expected ready sheet "${expectedTitle}", got "${label}"`);
  }
  const link = sheet.getByRole("link", { name: /^Download / }).first();
  const href = await link.getAttribute("href");
  const download = await link.getAttribute("download");
  assert(
    Boolean(href && (href.startsWith("blob:") || href.includes("/__download/"))),
    `ready sheet download link is not usable (${href})`,
  );
  if (href.includes("/__download/")) {
    assert(!download, "relayed download link must not use the download attribute");
  }
  await sheet.getByRole("button", { name: "Done", exact: true }).click();
  await sheet.waitFor({ state: "hidden", timeout: 10000 });
}

/* ───────────────────────────── Browser ───────────────────────────── */

await rm(WORK, { recursive: true, force: true });
await mkdir(WORK, { recursive: true });
await generateCameraClip(VIDEO);

const browser = await chromium.launch({
  executablePath: findChrome(),
  headless: true,
  args: [
    "--disable-gpu",
    "--hide-scrollbars",
    "--autoplay-policy=no-user-gesture-required",
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-video-capture=${VIDEO}`,
  ],
});

const context = await browser.newContext({
  acceptDownloads: true,
  viewport: { width: 430, height: 900 },
  serviceWorkers: "block",
  permissions: ["camera"],
});

let page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(`console.error: ${message.text()}`);
});

const dialog = () => page.getByRole("dialog", { name: "Scan with the camera" });
const editor = () => page.getByRole("dialog", { name: "Adjust the page you just scanned" });
const modeButton = (name) => page.getByRole("group", { name: "Capture mode" }).getByRole("button", { name });
const shutter = () => page.getByRole("button", { name: /^Capture photo/ });

console.log("\nCamera → Images to PDF");

await step("Opens the full-screen viewfinder with a live camera", async () => {
  // ?scan-debug turns on the on-screen detector stats.
  await page.goto(`${BASE}/image-to-pdf/?scan-debug`, { waitUntil: "load" });
  await page.getByRole("button", { name: "Scan with camera" }).first().click();
  await dialog().waitFor({ timeout: 15000 });
  await expectFullscreen(page, '[role="dialog"][aria-label="Scan with the camera"]', "camera");
  await waitFor(() => {
    const video = document.querySelector('[role="dialog"] video');
    return Boolean(video && video.videoWidth > 0 && video.videoHeight > 0);
  }, { timeout: 20000, message: "a live video frame" });
  await expectVideoFullscreen(page, '[role="dialog"][aria-label="Scan with the camera"] video', "camera");
  const overflow = await page.evaluate(() => document.body.style.overflow);
  assert(overflow === "hidden", `body scroll should be locked, got "${overflow}"`);
  const modes = await page.getByRole("group", { name: "Capture mode" }).getByRole("button").allTextContents();
  assert(modes.join("|") === "Single|Batch|Auto", `expected Single/Batch/Auto modes, got ${modes.join("|")}`);

  // The raw-frame detector must actually keep up — this is the number that
  // decides whether the viewfinder feels live or laggy.
  const hud = page.locator('[title*="Detector stats"]');
  await hud.waitFor({ timeout: 30000 });
  await waitFor(
    () => {
      const text = document.querySelector('[title*="Detector stats"]')?.textContent ?? "";
      const runs = /(\d+) runs\/s/.exec(text);
      return Boolean(runs && Number(runs[1]) >= 2);
    },
    { timeout: 30000, message: "the detector to report at least 2 runs per second" },
  );
  const stats = (await hud.textContent())?.trim() ?? "";
  console.log(`      detector: ${stats}`);
});

await step("Finds the page outline live and draws it over the viewfinder", async () => {
  await page.getByText(/Page found/).first().waitFor({ timeout: 45000 });
  await waitFor(
    () => {
      const svg = document.querySelector('[role="dialog"][aria-label="Scan with the camera"] svg polygon');
      return Boolean(svg && svg.getAttribute("points")?.split(" ").length === 4);
    },
    { timeout: 20000, message: "the live outline polygon over the video" },
  );
});

await step("Auto mode fires the shutter by itself once the page is steady", async () => {
  await modeButton("Auto").click();
  await waitFor(
    () =>
      document.querySelectorAll('[role="dialog"][aria-label="Scan with the camera"] ul li').length >= 1,
    { timeout: 60000, message: "an automatically captured page" },
  );
  await modeButton("Single").click();
  const captured = await settleShots();
  assert(captured >= 1, `auto mode should have captured at least one page, got ${captured}`);
});

await step("Single mode crops, reads the text, marks the page and saves it", async () => {
  const before = await shotCount();
  await shutter().click();
  await editor().waitFor({ timeout: 15000 });
  await expectFullscreen(page, '[role="dialog"][aria-label="Adjust the page you just scanned"]', "page editor");
  await waitFor(
    () => {
      const button = [...document.querySelectorAll('[role="dialog"] button')].find(
        (node) => node.textContent?.trim() === "Save page",
      );
      return Boolean(button && !button.disabled);
    },
    { timeout: 60000, message: "the Save page button to finish detecting edges" },
  );

  // Text recognition on the corrected page, CamScanner-style.
  await editor().getByRole("button", { name: "Recognize text" }).click();
  const textDialog = page.getByRole("dialog", { name: "Recognized text" });
  await textDialog.waitFor({ timeout: 15000 });
  const textarea = textDialog.locator('textarea[aria-label="Recognized text"]');
  await textarea.waitFor({ state: "visible", timeout: 180000 });
  const text = await textarea.inputValue();
  assert(/invoice/i.test(text), `OCR should read the captured page, got ${JSON.stringify(text.slice(0, 200))}`);
  assert(/1500/.test(text), `OCR should read the amount, got ${JSON.stringify(text.slice(0, 200))}`);
  await textDialog.getByRole("button", { name: "Back to the page" }).click();
  await textDialog.waitFor({ state: "hidden", timeout: 10000 });

  // Watermark text, then a signature drawn on the pad and placed on the page.
  await editor().getByLabel("Watermark text").fill("Student Toolkit");
  const pad = editor().getByRole("img", { name: "Signature drawing pad" });
  const box = await pad.boundingBox();
  assert(box && box.width > 0, "the signature pad should be visible");
  await page.mouse.move(box.x + 24, box.y + 78);
  await page.mouse.down();
  for (let index = 1; index <= 8; index += 1) {
    await page.mouse.move(box.x + 24 + index * 32, box.y + 78 - Math.sin(index) * 34);
  }
  await page.mouse.up();
  await editor().getByRole("button", { name: "Use signature" }).click();
  await editor().getByRole("group", { name: "Signature position" }).waitFor({ timeout: 10000 });
  await editor().locator('img[alt^="Signature on the page"]').waitFor({ state: "visible", timeout: 10000 });

  await editor().getByRole("button", { name: "Save page" }).click();
  await editor().waitFor({ state: "hidden", timeout: 30000 });
  const after = await waitForShots(before + 1);
  assert(after === before + 1, `expected ${before + 1} pages after saving, got ${after}`);
});

await step("Batch mode stacks one more page and waits for it to finish", async () => {
  const before = await shotCount();
  await modeButton("Batch").click();
  await page.getByRole("button", { name: "Capture photo in batch mode" }).click();
  const after = await waitForShots(before + 1);
  assert(after === before + 1, `expected ${before + 1} pages after the batch shot, got ${after}`);
});

await step("View PDF previews the captured pages as a PDF and downloads it", async () => {
  const total = await shotCount();
  await page.getByRole("button", { name: "View captured pages as PDF" }).click();
  const preview = page.getByRole("dialog", { name: "PDF preview" });
  await preview.waitFor({ timeout: 30000 });
  await expectFullscreen(page, '[role="dialog"][aria-label="PDF preview"]', "PDF preview");
  await waitFor(
    (expected) => {
      const images = document.querySelectorAll('[role="dialog"][aria-label="PDF preview"] img');
      return images.length === expected;
    },
    { timeout: 60000, message: `${total} rendered page(s) in the PDF preview`, arg: total },
  );
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    preview.getByRole("link", { name: "Download PDF" }).click(),
  ]);
  const file = path.join(WORK, `preview-${download.suggestedFilename()}`);
  await download.saveAs(file);
  const bytes = await readFile(file);
  assert(bytes.subarray(0, 5).toString("ascii") === "%PDF-", "preview PDF missing header");
  assert(download.suggestedFilename().endsWith(".pdf"), "preview PDF has no .pdf filename");
  await preview.getByRole("button", { name: "Close PDF preview" }).click();
  await preview.waitFor({ state: "hidden", timeout: 10000 });
});

await step("Done moves the captured pages into the PDF page list", async () => {
  const total = await shotCount();
  await page.getByRole("button", { name: `Done (${total})` }).last().click();
  await dialog().waitFor({ state: "hidden", timeout: 15000 });
  await page.getByText("Pages in your PDF").waitFor({ timeout: 15000 });
  await waitFor(
    (expected) => document.querySelectorAll('button[aria-label^="Remove page"]').length === expected,
    { timeout: 30000, message: `${total} pages in the list`, arg: total },
  );
  const overflow = await page.evaluate(() => document.body.style.overflow);
  assert(overflow !== "hidden", "body scroll should be released after the camera closes");
});

await step("Download as PDF/JPG/PNG save the captured pages straight away", async () => {
  const total = await page.evaluate(
    () => document.querySelectorAll('button[aria-label^="Remove page"]').length,
  );
  const pdfPromise = page.waitForEvent("download", { timeout: 60000 });
  await page.getByRole("button", { name: "Download as PDF", exact: true }).click();
  const pdfDownload = await pdfPromise;
  const pdfFile = path.join(WORK, pdfDownload.suggestedFilename());
  await pdfDownload.saveAs(pdfFile);
  const pdfBytes = await readFile(pdfFile);
  assert(pdfBytes.subarray(0, 5).toString("ascii") === "%PDF-", "missing PDF header");
  assert(pdfDownload.suggestedFilename().endsWith(".pdf"), "not a PDF filename");
  await page.getByText("Your PDF is ready").waitFor({ timeout: 60000 });
  const readySheet = page.getByRole("dialog", { name: "Your PDF is ready" });
  await readySheet.waitFor({ timeout: 15000 });
  // A fresh tap on the sheet's own native link must download the PDF too.
  const freshPromise = page.waitForEvent("download", { timeout: 30000 });
  await readySheet.getByRole("link", { name: /^Download PDF$/ }).click();
  const freshDownload = await freshPromise;
  const freshFile = path.join(WORK, `fresh-${freshDownload.suggestedFilename()}`);
  await freshDownload.saveAs(freshFile);
  const freshBytes = await readFile(freshFile);
  assert(freshDownload.suggestedFilename().endsWith(".pdf"), "ready sheet did not download a PDF");
  assert(freshBytes.subarray(0, 5).toString("ascii") === "%PDF-", "ready sheet PDF missing header");
  await closeReadyDialog("Your PDF is ready");

  // Multiple images download as one ZIP archive: check both image formats.
  for (const [label, extension] of [
    ["Download as JPG", "jpg"],
    ["Download as PNG", "png"],
  ]) {
    const imagePromise = page.waitForEvent("download", { timeout: 60000 });
    await page.getByRole("button", { name: label, exact: true }).click();
    const imageDownload = await imagePromise;
    const name = imageDownload.suggestedFilename();
    const imageFile = path.join(WORK, `images-${name}`);
    await imageDownload.saveAs(imageFile);
    const imageBytes = await readFile(imageFile);
    if (total > 1) {
      assert(name.endsWith(".zip"), `expected a ZIP for ${extension} pages, got ${name}`);
      assert(imageBytes[0] === 0x50 && imageBytes[1] === 0x4b, `${label}: not a ZIP archive`);
    } else {
      assert(name.toLowerCase().endsWith(`.${extension}`), `unexpected ${label} filename ${name}`);
    }
    await closeReadyDialog();
  }
});

await step("Document scanner uses the same full-screen camera", async () => {
  const docPage = await context.newPage();
  const docErrors = [];
  docPage.on("pageerror", (error) => docErrors.push(`pageerror: ${error.message}`));
  docPage.on("console", (message) => {
    if (message.type() === "error") docErrors.push(`console.error: ${message.text()}`);
  });
  try {
    await docPage.goto(`${BASE}/document-scanner/`, { waitUntil: "load" });
    await docPage.getByRole("button", { name: "Scan with camera" }).first().click();
    const session = docPage.getByRole("dialog", { name: "Scan with the camera" });
    await session.waitFor({ timeout: 15000 });
    await docPage.waitForFunction(
      () => {
        const video = document.querySelector('[role="dialog"] video');
        return Boolean(video && video.videoWidth > 0);
      },
      null,
      { timeout: 20000 },
    );
    const modes = await docPage
      .getByRole("group", { name: "Capture mode" })
      .getByRole("button")
      .allTextContents();
    assert(modes.join("|") === "Single|Batch|Auto", `document scanner modes: ${modes.join("|")}`);

    // Single mode: the shutter opens the crop screen with the outline already found.
    await docPage.getByRole("button", { name: "Capture photo", exact: true }).click();
    const editor = docPage.getByRole("dialog", { name: "Adjust the page you just scanned" });
    await editor.waitFor({ timeout: 15000 });
    await docPage.waitForFunction(
      () => {
        const button = [...document.querySelectorAll('[role="dialog"] button')].find(
          (node) => node.textContent?.trim() === "Save page",
        );
        return Boolean(button && !button.disabled);
      },
      null,
      { timeout: 60000 },
    );
    await editor.getByRole("button", { name: "Save page" }).click();
    await editor.waitFor({ state: "hidden", timeout: 30000 });

    // Done hands the corrected page to the document scanner's page list.
    await docPage.getByRole("button", { name: "Done (1)" }).last().click();
    await session.waitFor({ state: "hidden", timeout: 15000 });
    await docPage.getByText("1 page scanned").waitFor({ timeout: 60000 });
    assert(docErrors.length === 0, `document scanner camera errors:\n          ${docErrors.join("\n          ")}`);
  } finally {
    await docPage.close();
  }
});

await step("ID card scanner opens a full-screen camera and hands the photo back", async () => {
  const cardPage = await context.newPage();
  const cardErrors = [];
  cardPage.on("pageerror", (error) => cardErrors.push(`pageerror: ${error.message}`));
  cardPage.on("console", (message) => {
    if (message.type() === "error") cardErrors.push(`console.error: ${message.text()}`);
  });
  try {
    await cardPage.goto(`${BASE}/id-card-scanner/`, { waitUntil: "load" });
    await cardPage.getByRole("button", { name: "Use the camera" }).first().click();
    const camera = cardPage.getByRole("dialog", { name: "Camera capture" });
    await camera.waitFor({ timeout: 15000 });
    await expectFullscreen(cardPage, '[role="dialog"][aria-label="Camera capture"]', "ID card camera");
    const locked = await cardPage.evaluate(() => document.body.style.overflow);
    assert(locked === "hidden", `ID card camera should lock body scroll, got "${locked}"`);

    await camera.getByRole("button", { name: "Start camera" }).click();
    await cardPage.waitForFunction(
      () => {
        const video = document.querySelector('[role="dialog"][aria-label="Camera capture"] video');
        return Boolean(video && video.videoWidth > 0 && video.videoHeight > 0);
      },
      null,
      { timeout: 20000 },
    );
    await expectVideoFullscreen(
      cardPage,
      '[role="dialog"][aria-label="Camera capture"] video',
      "ID card camera",
    );

    await camera.getByRole("button", { name: "Capture front" }).click();
    await camera.waitFor({ state: "hidden", timeout: 15000 });
    await cardPage.locator('img[alt="Corrected front of the card"]').waitFor({ timeout: 90000 });
    const released = await cardPage.evaluate(() => document.body.style.overflow);
    assert(released !== "hidden", "body scroll should be released after the ID card camera closes");
    assert(cardErrors.length === 0, `ID card camera errors:\n          ${cardErrors.join("\n          ")}`);
  } finally {
    await cardPage.close();
  }
});

await step("The camera ran without logging browser errors", async () => {
  assert(errors.length === 0, `browser errors:\n          ${errors.join("\n          ")}`);
});

await browser.close();
server.close();

console.log(failed === 0 ? "\nAll camera checks passed." : `\n${failed} camera check(s) failed.`);
process.exit(failed === 0 ? 0 : 1);
