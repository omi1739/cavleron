#!/usr/bin/env node
/**
 * Copies vendored browser assets out of node_modules into public/.
 *
 * PDF.js loads its worker as a separate module worker from the site root, so
 * the legacy worker build (bundled polyfills for older browsers) must sit next
 * to the exported pages.
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(ROOT, "node_modules", "pdfjs-dist", "legacy", "build", "pdf.worker.min.mjs");
const target = path.join(ROOT, "public", "pdf.worker.min.mjs");

if (!existsSync(source)) {
  console.error(`Missing ${path.relative(ROOT, source)}. Run \`npm install\` first.`);
  process.exit(1);
}

mkdirSync(path.dirname(target), { recursive: true });

const isCurrent = existsSync(target) && statSync(target).size === statSync(source).size;
if (isCurrent) {
  console.log("Vendor assets up to date.");
} else {
  copyFileSync(source, target);
  console.log("Copied PDF.js legacy worker to public/pdf.worker.min.mjs");
}
