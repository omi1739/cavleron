#!/usr/bin/env node
/**
 * Works around a Next.js 16 static-export bug on Windows.
 *
 * With the segment cache enabled, the client prefetcher requests
 *   /about/__next.about.__PAGE__.txt
 * while `next build` on Windows writes that file to
 *   out/about/__next.about/__PAGE__.txt
 * because `path.relative` returns backslashes and Next only replaces forward
 * slashes when building the filename. On POSIX this script is a no-op.
 *
 * It walks `out/`, finds any `__next.*` directory and flattens the files inside
 * it back into the parent using dots, matching what the client expects.
 */
import { existsSync } from "node:fs";
import { readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "out");
const SEP = path.sep;

if (!existsSync(OUT)) {
  console.error("No out/ directory found. Run `next build` first.");
  process.exit(1);
}

async function collectFiles(dir, prefix = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const parts = [...prefix, entry.name];
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(path.join(dir, entry.name), parts)));
    } else {
      files.push(parts);
    }
  }
  return files;
}

let moved = 0;

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    if (entry.name.startsWith("__next.")) {
      const files = await collectFiles(full);
      for (const parts of files) {
        const target = path.join(dir, `${[entry.name, ...parts].join(".")}`);
        await rename(path.join(full, ...parts), target);
        moved += 1;
      }
      await rm(full, { recursive: true, force: true });
    } else {
      await walk(full);
    }
  }
}

await walk(OUT);

if (!SEP) process.exit(1);
console.log(moved === 0 ? "Export paths OK." : `Flattened ${moved} prefetch file(s) in out/.`);
