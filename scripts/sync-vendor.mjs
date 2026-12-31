#!/usr/bin/env node
/**
 * Copies vendored browser assets out of node_modules into public/.
 *
 * - PDF.js loads its worker as a separate module worker from the site root, so
 *   the legacy worker build (bundled polyfills for older browsers) must sit
 *   next to the exported pages.
 * - OpenCV.js is a ~13 MB WebAssembly-backed script that is loaded on demand by
 *   the scanner worker only. It is served as a static file instead of being
 *   bundled into the page JavaScript.
 * - Tesseract.js OCR assets (worker, WebAssembly LSTM core, English and Bangla
 *   traineddata) are copied the same way. Nothing is fetched from a CDN and
 *   nothing is loaded until the user starts an OCR job.
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODULES = path.join(ROOT, "node_modules");
const VENDOR = path.join(ROOT, "public", "vendor");

const ASSETS = [
  {
    source: path.join(MODULES, "pdfjs-dist", "legacy", "build", "pdf.worker.min.mjs"),
    target: path.join(ROOT, "public", "pdf.worker.min.mjs"),
    label: "PDF.js legacy worker (public/pdf.worker.min.mjs)",
  },
  {
    source: path.join(MODULES, "@techstark", "opencv-js", "dist", "opencv.js"),
    target: path.join(VENDOR, "opencv.js"),
    label: "OpenCV.js (public/vendor/opencv.js)",
  },
  // ── Tesseract.js (OCR) ────────────────────────────────────────────────────
  {
    source: path.join(MODULES, "tesseract.js", "dist", "worker.min.js"),
    target: path.join(VENDOR, "tesseract", "worker.min.js"),
    label: "Tesseract worker",
  },
  ...["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"].map(
    (file) => ({
      source: path.join(MODULES, "tesseract.js-core", file),
      target: path.join(VENDOR, "tesseract", "core", file),
      label: `Tesseract core (${file})`,
    }),
  ),
  ...["eng", "ben"].map((lang) => ({
    source: path.join(MODULES, "@tesseract.js-data", lang, "4.0.0_best_int", `${lang}.traineddata.gz`),
    target: path.join(VENDOR, "tesseract", "lang", `${lang}.traineddata.gz`),
    label: `Tesseract language model (${lang})`,
  })),
];

let copied = 0;
for (const asset of ASSETS) {
  if (!existsSync(asset.source)) {
    console.error(`Missing ${path.relative(ROOT, asset.source)}. Run \`npm install\` first.`);
    process.exit(1);
  }
  mkdirSync(path.dirname(asset.target), { recursive: true });
  const isCurrent =
    existsSync(asset.target) && statSync(asset.target).size === statSync(asset.source).size;
  if (!isCurrent) {
    copyFileSync(asset.source, asset.target);
    console.log(`Copied ${asset.label}`);
    copied += 1;
  }
}

if (copied === 0) console.log("Vendor assets up to date.");
