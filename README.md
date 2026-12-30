# Student Toolkit

Free, browser-based photo, PDF and student productivity tools. No account, no watermark, and files are processed on the user's device with Canvas, Web Workers and JavaScript libraries — nothing is uploaded to a server.

Built with Next.js (static export), TypeScript and Tailwind CSS. The project is released in stages; **Release 1 (Core Tools)** is complete.

## What is in Release 1

| Tool | Route | What it does |
| --- | --- | --- |
| Photo Resizer | `/photo-resizer/` | Exact pixel / percentage / generic preset sizes, aspect lock, crop-to-fit, rotate, flip, JPG/PNG/WebP |
| Signature Resizer & Cleaner | `/signature-resizer/` | Removes paper background (white or transparent), auto-crop, live preview, exact box sizing, optional target file size |
| Image Compression | `/image-compress/` | Batch up to 20 images; quality slider or target KB/MB; before/after previews; download one or all |
| Images to PDF | `/image-to-pdf/` | Up to 50 images; reorder, rotate, remove; A4 / Letter / A3 / original pages; margins; image quality |
| Image Format Converter | `/image-converter/` | JPG ↔ PNG ↔ WebP with quality control and a fill colour for transparency when saving JPG |
| Crop & Rotate | `/crop-rotate/` | 90° rotation, straighten up to ±45°, flip, draggable crop box, format and quality options |
| PDF Merge | `/pdf-merge/` | Up to 20 PDFs / 1,500 pages; lazy page thumbnails; reorder, rotate, remove pages; remove whole files |

Site pages: home (`/`), About, Privacy Policy, Terms, Contact, and a 404 page. Planned tools for Releases 2–6 are listed on the homepage roadmap and are not clickable as working tools yet.

## Getting started

Requirements: Node.js 20 or newer (developed on Node 22) and npm.

```bash
npm install
npm run dev        # http://localhost:3000
```

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Syncs the PDF.js worker, runs the production build and writes the static site to `out/` |
| `npm run preview` | Serve the exported `out/` folder locally (uses `npx serve`) |
| `npm run typecheck` | TypeScript check without emitting files |
| `npm run test` | Unit tests (Vitest) for pure helpers |
| `npm run smoke` | End-to-end checks against the exported `out/` folder in real Chrome (run `npm run build` first) |
| `npm run lint` | Not configured yet — add ESLint before Release 2 if desired |

`out/` is a plain static site: every route is emitted as `<route>/index.html`, so it can be hosted on Cloudflare Pages, Netlify, GitHub Pages, an S3 bucket or any static web server. No Node server is needed in production.

Two build steps exist for practical reasons and need no action on your side:

- `scripts/sync-vendor.mjs` copies the PDF.js **legacy** worker from `node_modules/pdfjs-dist/legacy/build/` to `public/pdf.worker.min.mjs`. The legacy build includes polyfills so PDF previews also work in browsers such as Chrome 136 or Safari 18; the regular build requires very new JavaScript built-ins.
- `scripts/fix-export-paths.mjs` flattens Next.js 16's per-segment prefetch files on Windows (`out/about/__next.about/__PAGE__.txt` → `out/about/__next.about.__PAGE__.txt`), which otherwise 404 and log console errors during client-side navigation. It is a no-op on macOS/Linux.

## Environment variables

Copy `.env.example` to `.env.local` for local overrides. Both variables are inlined at build time, so rebuild after changing them.

| Variable | Default | Used for |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `https://student-toolkit.pages.dev` | Canonical URLs, Open Graph, JSON-LD, `robots.txt`, `sitemap.xml` (no trailing slash) |
| `NEXT_PUBLIC_CONTACT_EMAIL` | `hello@studenttoolkit.example` | Contact address shown on `/contact/` and legal pages |

## Deploying to Cloudflare Pages

1. Push the repository to GitHub/GitLab.
2. In Cloudflare Pages, create a project connected to the repository.
3. Framework preset: **Next.js (Static HTML Export)** — or set manually:
   - Build command: `npm run build`
   - Build output directory: `out`
   - Environment variable: `NEXT_PUBLIC_SITE_URL=https://your-domain.example` (and a real `NEXT_PUBLIC_CONTACT_EMAIL`).
4. Deploy. `public/_headers` is copied to `out/_headers` and applies security headers (CSP, `X-Content-Type-Options`, `Referrer-Policy`, etc.) on Cloudflare Pages and Netlify.

Other hosts: upload the contents of `out/`. If your host does not read `_headers`, configure the same headers manually.

## Privacy and claims

- Release 1 loads **no ads, analytics, trackers or third-party scripts**. Fonts are self-hosted by `next/font` at build time. The privacy copy ("processed in your browser, nothing uploaded to our servers") is therefore accurate for this release.
- If ads or analytics are added later, update the Privacy Policy and the "no third-party scripts" statements before shipping.
- The service worker (`public/sw.js`) caches only the site's own pages and static assets for offline use. It never sees the files users select, because those are read directly into memory as `Blob`/`ArrayBuffer` data.
- Size presets in the photo and signature tools are explicitly labelled as generic helpers — they are not claimed to match any passport, visa, exam or job application's official rules.
- Every accepted file is validated by its magic bytes (`src/lib/files.ts`), not just its extension or MIME type.

## Architecture

```
src/
  app/                 Routes (static export), layout, manifest, robots, sitemap
  components/
    tool/              One client component per working tool
    pdf/               PDF.js thumbnail renderer
    ui.tsx, icons.tsx  Design system primitives and the custom line-icon set
    tool-page.tsx      Shared tool page layout (breadcrumbs, steps, FAQ, JSON-LD)
  lib/
    image/             Image worker types, pure math helpers, worker client
    pdf/               PDF types, worker client, lazy PDF.js loader
    files.ts           Magic-byte sniffing and validation limits
    format.ts, download.ts, errors.ts, seo.ts, tools.ts, site.ts
  workers/
    image.worker.ts    Image decode / orient / clean / crop / resize / encode
    pdf.worker.ts      pdf-lib powered images→PDF and PDF merge
public/
  pdf.worker.min.mjs   PDF.js legacy worker (copied from node_modules/pdfjs-dist/legacy/build)
  sw.js, _headers, icons/, favicon.ico, og-image.png
scripts/
  sync-vendor.mjs      Copy the PDF.js legacy worker into public/ before building
  fix-export-paths.mjs Flatten Next.js segment prefetch files on Windows
  smoke.mjs            Headless-Chrome end-to-end checks for every Release 1 tool
```

### How a tool processes a file

1. The browser reads the selected `File` into memory. Validation checks size and magic bytes; images are decoded once to read dimensions and enforce pixel limits (≤ 12,000 px per side, ≤ 40 megapixels).
2. For images, `src/lib/image/client.ts` hands the work to `src/workers/image.worker.ts`, one image at a time. The worker decodes off the main thread, applies orientation, cleanup, crop, resize, flatten and encoding, and posts the resulting `Blob` back. `cancelImageProcessing()` terminates the worker and rejects pending jobs with a `cancelled` error.
3. For PDFs, `src/workers/pdf.worker.ts` bundles `pdf-lib` and is only loaded when the user exports. PDF Merge uses the `pdfjs-dist` legacy build lazily on the main thread to validate/open files and draw page thumbnails near the viewport (legacy build for compatibility with browsers such as Chrome 136 / Safari 18); encrypted files are rejected with a clear message.
4. The result is offered as a download through an object URL, which is revoked when replaced or unmounted.

### Limits (Release 1)

| Limit | Value |
| --- | --- |
| Image file size | 50 MB |
| Image dimensions | 12,000 px per side, 40 megapixels (input and output) |
| Image batch (compression) | 20 files |
| Images per PDF | 50 |
| PDF file size | 100 MB each |
| PDFs per merge / total pages | 20 files / 1,500 pages |

Password-protected PDFs are not supported in Release 1 (the merge tool explains how to unlock them with a PDF app you trust). HEIC/HEIF photos are not supported; export them as JPG first.

## Testing

```bash
npm run test        # Vitest unit tests for pure helpers (44 tests)
npm run typecheck
npm run build
npm run smoke       # 14 end-to-end checks in real Chrome against out/
```

`scripts/smoke.mjs` serves `out/` with the production CSP headers and drives a real Chrome/Chromium through every tool: photo and signature resizing (checking real pixel output and transparency), batch WebP compression, target-size JPEG compression, images→PDF (page sizes, order, embedded image dimensions), JPG conversion with white flattening, crop/rotate, PDF merge (thumbnails via PDF.js, reorder/rotate/remove, corrupt-file rejection), client-side navigation, the service worker, SEO tags and static assets. Set `CHROME_PATH` if Chrome/Edge is not in a standard location. On a failure it saves a screenshot and path under the OS temp folder (`student-toolkit-smoke/`).

Unit tests cover byte sniffing (`src/lib/files.ts`), formatting/parsing helpers (`src/lib/format.ts`) and dimension math (`src/lib/image/math.ts`). Before a public launch, also run a manual smoke test on a real phone: add and process files with each tool, cancel a long operation, try a wrong file type, and test offline reload after the service worker installs.

## Pre-launch checklist

- [ ] Set `NEXT_PUBLIC_SITE_URL` to the real domain and `NEXT_PUBLIC_CONTACT_EMAIL` to a monitored mailbox (the `.example` address cannot receive mail).
- [ ] Replace placeholder wording in Privacy/Terms if required by your jurisdiction; have a qualified person review them.
- [ ] Update the service worker `VERSION` string whenever a release changes static assets (or switch to hashed precache lists).
- [ ] Run `npm run typecheck`, `npm run test`, `npm run build` and a manual pass on Android Chrome, iOS Safari and desktop Chrome/Firefox/Edge.
- [ ] Verify security headers on the deployed host using your browser's network tab.
- [ ] Only when ads/analytics are introduced: add consent where required and revise the Privacy Policy first.

## Release roadmap

- **Release 1 — Core Tools (done):** the seven tools above plus site pages, validation, downloads, SEO, PWA basics.
- **Release 2 — Document Scanner:** camera capture, OpenCV.js edge detection and perspective correction, filters, multi-page PDF, ID card and book/receipt modes.
- **Release 3 — Student Productivity:** cover page maker with local storage, CGPA/GPA/attendance calculators, routine maker, study planner, exam countdown, deadline tracker, word counter, case converter, citation formatter.
- **Release 4 — Poster Designer:** Konva editor, templates, layers, snapping, undo/redo, PNG/JPG/PDF export.
- **Release 5 — Advanced PDF:** split, compress, PDF to image, page manager, annotate/watermark/page numbers, password protect/remove, PDF inspector.
- **Release 6 — OCR & Utilities:** Bangla + English OCR with lazy-loaded Tesseract.js, text↔PDF/image, QR and barcode generators, metadata/resolution checkers, blank page detector.

## Credits and licences

Third-party libraries are used under their own licences: Next.js and React (MIT), Tailwind CSS (MIT), pdf-lib (MIT), PDF.js / pdfjs-dist (Apache-2.0), @pdf-lib/fontkit (MIT). Fonts (Manrope, Newsreader, Noto Sans Bengali) are served through `next/font` under the SIL Open Font License. Icons in `src/components/icons.tsx` are original to this project. Brand images in `public/` were generated for this project.
