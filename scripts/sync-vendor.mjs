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
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const ASSETS = [
  {
    source: path.join(ROOT, "node_modules", "pdfjs-dist", "legacy", "build", "pdf.worker.min.mjs"),
    target: path.join(ROOT, "public", "pdf.worker.min.mjs"),
    label: "PDF.js legacy worker (public/pdf.worker.min.mjs)",
  },
  {
    source: path.join(ROOT, "node_modules", "@techstark", "opencv-js", "dist", "opencv.js"),
    target: path.join(ROOT, "public", "vendor", "opencv.js"),
    label: "OpenCV.js (public/vendor/opencv.js)",
  },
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
