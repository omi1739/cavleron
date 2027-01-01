# Student Toolkit

Free, browser-based photo, PDF and student productivity tools. No account, no watermark, and files are processed on the user's device with Canvas, Web Workers and JavaScript libraries — nothing is uploaded to a server.

Built with Next.js (static export), TypeScript and Tailwind CSS. The project is released in stages; **Release 1 (Core Tools)**, **Release 2 (Document Scanner)**, **Release 3 (Student Productivity)**, **Release 4 (Poster Designer)**, **Release 5 (Advanced PDF Management)** and **Release 6 (OCR & Advanced Utilities)** are complete.

## What is in Release 1

| Tool | Route | What it does |
| --- | --- | --- |
| Photo Resizer | `/photo-resizer/` | Exact pixel / percentage / generic preset sizes, aspect lock, crop-to-fit, rotate, flip, JPG/PNG/WebP |
| Signature Resizer & Cleaner | `/signature-resizer/` | Removes paper background (white or transparent), auto-crop, live preview, exact box sizing, optional target file size |
| Image Compression | `/image-compress/` | Batch up to 20 images; quality slider or target KB/MB; before/after previews; download one or all |
| Images to PDF | `/image-to-pdf/` | CamScanner-style camera: live page outline, Single / Batch / Auto capture, corner crop + filters, auto-rotate, per-page text recognition (OCR), text watermark and drawn signature; or add up to 50 images; reorder, rotate, remove; A4 / Letter / A3 / original pages; margins; image quality |
| Image Format Converter | `/image-converter/` | JPG ↔ PNG ↔ WebP with quality control and a fill colour for transparency when saving JPG |
| Crop & Rotate | `/crop-rotate/` | 90° rotation, straighten up to ±45°, flip, draggable crop box, format and quality options |
| PDF Merge | `/pdf-merge/` | Up to 20 PDFs / 1,500 pages; lazy page thumbnails; reorder, rotate, remove pages; remove whole files |

## What is in Release 2

| Tool | Route | What it does |
| --- | --- | --- |
| Document Scanner | `/document-scanner/` | Camera capture or gallery photos; OpenCV.js edge detection with four-corner manual correction; perspective correction; seven filters plus shadow/brightness/contrast/sharpen sliders; up to 30 pages per session; multi-page PDF (A4/Letter/A3, orientation, margin, quality) or JPG/PNG per page |
| ID Card Scanner | `/id-card-scanner/` | Front and optional back photo, each with its own outline and filter; places both sides on one page or on separate pages |

Scanner types: Document, Book page, Receipt and ID/card, each with its own minimum outline size and starting filter. On-demand loading: OpenCV.js is fetched from `/vendor/opencv.js` only inside the scanner worker the first time a photo is detected — never on page load and never on the homepage.

## What is in Release 3

| Tool | Route | What it does |
| --- | --- | --- |
| Cover Page Maker | `/cover-page-maker/` | Assignment / lab report / project / custom cover page with university, course, student, teacher and date fields, logo upload, four templates, colours, fonts, alignment and borders; live A4 preview; PNG and one-page A4 PDF export; save/open/delete designs in IndexedDB and export/import strict-validated JSON backups |
| GPA Calculator | `/gpa-calculator/` | Credit-weighted GPA from courses and letter grades (UGC-style 4.0 scale), invalid rows reported |
| CGPA Calculator | `/cgpa-calculator/` | Cumulative GPA across semesters weighted by credit hours |
| Attendance Calculator | `/attendance-calculator/` | Current attendance %, classes you can still miss, classes needed to recover, unreachable 100% warning |
| Class Routine Maker | `/routine-maker/` | Weekly Saturday–Friday routine (day, times, subject, room, teacher), saved in localStorage, PNG export drawn on canvas |
| Study Planner | `/study-planner/` | Weekly study timetable with notes, planned-hours total and PNG export |
| Exam Countdown | `/exam-countdown/` | Live countdown to each exam (days/hours/minutes/seconds) with due badges, saved in localStorage |
| Assignment Deadline Tracker | `/deadline-tracker/` | Due-date list with done ticks, sorting and “days left” badges |
| Word Counter | `/word-counter/` | Words, characters (with/without spaces), sentences, paragraphs, lines and reading time; Bangla aware |
| Text Case Converter | `/case-converter/` | UPPERCASE, lowercase, Title Case, Sentence case, Capitalize Each Word, toggle and alternating case |
| Citation Formatter | `/citation-formatter/` | APA 7, MLA 9, IEEE, Harvard and Chicago (author-date) references for books, journal articles and websites |

Local data: cover designs live in IndexedDB (`student-toolkit` → `designs`); exams, deadlines, routine and study plans live in `localStorage` (`student-toolkit.*.v1` keys). All reads are re-validated, and every tool has a clear/delete option. Imported design backups are checked against a strict schema (`src/lib/cover/validate.ts`) — unknown keys, bad colours, oversized/unsafe logos and over-long fields are rejected with a plain message.

## What is in Release 4

| Tool | Route | What it does |
| --- | --- | --- |
| Poster Designer | `/poster-designer/` | In-browser canvas editor with nine campus templates (event, seminar, club, workshop, programming contest, hackathon, academic, cultural, social), editable text with Manrope / Newsreader / Noto Sans Bengali fonts, rectangles, ellipses, lines, uploaded logos/photos and QR codes; drag to move with snapping and alignment guides, corner-handle resize, rotation handle, layer list with show/hide and reorder, duplicate/delete, undo/redo and keyboard nudging; canvas presets for A4/A3 portrait & landscape, social square, story and custom sizes; PNG/JPG export at 1×/2×/3× and raster PDF export (exact A4/A3 or 96 DPI custom/social page size) with no watermark |

The poster editor is built in-house on the Canvas 2D API (React controls the document state, rendering uses one shared `renderPoster` function so preview and export match). No Konva dependency was needed. QR codes use the MIT-licensed `qrcode-generator` package with UTF-8 (Bangla) support. Poster designs live only in the open browser tab unless downloaded.

## What is in Release 5

| Tool | Route | What it does |
| --- | --- | --- |
| PDF Split | `/pdf-split/` | Extract selected pages to one PDF, split by page ranges or every N pages into separate PDFs, or save each page as its own PDF; single files or all results as a ZIP |
| PDF Compression | `/pdf-compress/` | Lossless rebuild (objects re-packed into object streams without rasterizing) or rasterize pages at 72–300 DPI toward an optional target size; requires an explicit acknowledgement before rasterizing because text stops being selectable; reports the final size and whether the target was met |
| PDF to Image | `/pdf-to-image/` | JPG or PNG at 72–300 DPI, all pages or a page range, single image or ZIP download at the chosen size |
| PDF Page Manager | `/pdf-page-manager/` | Reorder, rotate, delete, duplicate, extract selected pages to a new PDF, and insert blank pages (orientation and source page size); live page-size captions; saves the edited PDF |
| PDF Annotate & Watermark | `/pdf-annotate/` | Text watermark (rotation, opacity, size, colour), page numbers (“Page X of Y”, position, first page), free text stamps, shapes (outline boxes, filled boxes, highlight bands, underlines) and PNG/JPG image or signature overlays with a placement preview |
| PDF Protect | `/pdf-protect/` | AES-256 password protection with separate optional owner password and print/copy/edit/annotate permissions, or build an unlocked copy from a PDF whose password you know; requires an authorisation confirmation and never attempts to bypass a password |
| PDF Inspector | `/pdf-insights/` | Metadata viewer (title, author, subject, keywords, creator, producer, dates, PDF version, encryption flag), page-size/orientation table with A4/Letter/A3 names, and an optional blank-page scan based on rendered ink coverage |

R5 processing: splitting, editing, annotating, compressing and encrypting run in Web Workers using `pdf-lib` (and `pdf-lib-plus-encrypt` for encryption). PDF.js (legacy build, lazy-loaded) opens PDFs and renders thumbnails, PDF-to-image output, raster compression pages, blank-page scans and password-unlock pages. Pages and thumbnails are never uploaded.

Honest limits and behaviour:

- **Encryption** uses `pdf-lib-plus-encrypt` (MIT). Its `encrypt()` call silently ignores a requested PDF version and defaults to 128-bit AES, so the worker pins the version string during encryption to emit `/V 5 /R 5` with the `/AESV3` crypt filter (AES-256). The smoke suite checks the raw bytes, that opening without the right password fails, and that the right password opens the file with the selected permissions.
- **Removing a password** is only for PDFs you are authorised to unlock. The library cannot open encrypted PDFs, so the tool asks for the current password, decrypts with PDF.js, renders each page at 150 DPI and rebuilds a flattened PDF through the same image→PDF pipeline. That copy has **no selectable text**, is capped at 300 pages, and the original file is never changed. No password cracking or bypass is attempted.
- **Annotations** are drawn with the PDF standard Helvetica fonts, which cover English/Latin characters only. Non-Latin text (including Bangla) is rejected with an explanation before processing — use the text-to-PDF tool (Release 6) for Bangla documents. Watermark and stamp text is real PDF text; shapes and images are drawn as PDF vector/image content.
- **Compression** is never advertised as lossless when it is not. The lossless mode only re-packs the existing PDF objects (it will not shrink already-optimized files much, and never removes text). Rasterizing turns pages into JPEG images at the chosen DPI: selectable text, links and vector sharpness are lost, so the button stays disabled until the acknowledgement box is ticked, and the result reports whether the requested target size was actually reached.
- **Blank-page detection** is a heuristic: each page is rendered at 36 DPI, downscaled, and pages with under 0.2% non-white pixels are flagged. Photos, scans with speckle or scanned blank pages with noise can be misclassified; the per-page ink percentages are shown so you can judge.
- **PDF metadata** is read with PDF.js and shown as stored in the file; creation/modification dates are only shown when present.

## What is in Release 6

| Tool | Route | What it does |
| --- | --- | --- |
| OCR — Image & PDF to Text | `/ocr/` | English, Bangla and mixed OCR for images (JPG/PNG/WebP) and scanned PDFs (up to 25 pages per run) using lazy-loaded local Tesseract.js assets; editable output with copy and `.txt` download |
| QR Code Generator | `/qr-code-generator/` | Text/URL, Wi-Fi, email and phone QR codes with UTF-8 (Bangla) support, URL-scheme warning, error correction, custom colours, transparent background, PNG (up to 2,048 px) and SVG export |
| Barcode Generator | `/barcode-generator/` | Code 128, Code 39, EAN-13, EAN-8, UPC-A and ITF-14 with automatic GS1 check-digit calculation, styling controls, SVG and 3× PNG export |
| Text to PDF | `/text-to-pdf/` | English & Bangla selectable-text PDF generation in the PDF worker (embeds Noto Sans Bengali locally via `@pdf-lib/fontkit`), `.txt`/`.md` import, page size/orientation/margin/typography controls, page numbers and replaced-character warnings |
| Text to Image | `/text-to-image/` | Render English and Bangla quotes or notices on Canvas with presets (Square, Story, Wide, A4, Custom), themes, font styles, border and PNG/JPG/WebP export |
| Image Metadata & Resolution Checker | `/image-metadata/` | Local JPG/PNG/WebP header/EXIF/text inspection: dimensions, megapixels, aspect ratio, colour mode, DPI, interactive print-size calculator, GPS privacy warning and JSON export |

Site pages: home (`/`), About, Privacy Policy, Terms, Contact, and a 404 page. All six planned releases are now live.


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
| `npm run deploy` | Build locally and deploy the static export with Wrangler (Cloudflare Workers Static Assets) |
| `npm run typecheck` | TypeScript check without emitting files |
| `npm run test` | Unit tests (Vitest) for pure helpers |
| `npm run smoke` | End-to-end checks against the exported `out/` folder in real Chrome (run `npm run build` first) |

`out/` is a plain static site: every route is emitted as `<route>/index.html`, so it can be hosted on Cloudflare Pages, Netlify, GitHub Pages, an S3 bucket or any static web server. No Node server is needed in production.

Two build steps exist for practical reasons and need no action on your side:

- `scripts/sync-vendor.mjs` copies the PDF.js **legacy** worker from `node_modules/pdfjs-dist/legacy/build/` to `public/pdf.worker.min.mjs`, OpenCV.js from `node_modules/@techstark/opencv-js/dist/opencv.js` to `public/vendor/opencv.js`, and the Tesseract.js worker, LSTM core and English/Bangla language models into `public/vendor/tesseract/` (used by Release 6 OCR). The legacy PDF worker includes polyfills so PDF previews also work in browsers such as Chrome 136 or Safari 18 (the regular build requires very new JavaScript built-ins). OpenCV.js (~13 MB, with its WebAssembly embedded) is served as a static file and fetched only by the scanner worker when edge detection is first used; `public/vendor/` is committed because Cloudflare Pages runs a bare `next build`.
- `scripts/fix-export-paths.mjs` flattens Next.js 16's per-segment prefetch files on Windows (`out/about/__next.about/__PAGE__.txt` → `out/about/__next.about.__PAGE__.txt`), which otherwise 404 and log console errors during client-side navigation. It is a no-op on macOS/Linux.

## Deploying to Cloudflare Pages

1. Push the repository to GitHub/GitLab.
2. In Cloudflare Pages, create a project connected to the repository.
3. Framework preset: **Next.js (Static HTML Export)** — or set manually:
   - Build command: `npm run build`
   - Build output directory: `out`
4. Deploy. `public/_headers` is copied to `out/_headers` and applies security headers (CSP, `X-Content-Type-Options`, `Referrer-Policy`, etc.) on Cloudflare Pages and Netlify.

Other hosts: upload the contents of `out/`. If your host does not read `_headers`, configure the same headers manually.

### Deploying as a Cloudflare Worker

The repository also ships `wrangler.jsonc`, which serves the same static `out/` folder through Cloudflare Workers Static Assets (no Worker script needed).

- Worker name: `cavleron`
- Build command: `npm run build` (also set as `build.command` in `wrangler.jsonc`)
- Deploy command: `npx wrangler deploy` (or `npm run deploy`)
- Assets directory: `out/`, with `404.html` used for missing routes

If the project is connected to Git through **Workers Builds**, pushing to `main` rebuilds and deploys it automatically. You can remove the no-longer-needed build command from the Workers dashboard settings; Wrangler runs it automatically.

## Privacy and claims

- Releases 1–5 load **no ads, analytics, trackers or third-party scripts**. Fonts are self-hosted by `next/font` at build time, and OpenCV.js / PDF.js / Tesseract assets are served from this site's own `/vendor/` directory. The privacy copy ("processed in your browser, nothing uploaded to our servers") is therefore accurate for these releases.
- Release 5 password protection and annotation run locally in workers; passwords are used only in memory for that job and are never stored or logged. The unlock-copy tool refuses to run without an authorisation checkbox and cannot recover an unknown password.
- If ads or analytics are added later, update the Privacy Policy and the "no third-party scripts" statements before shipping.
- The service worker (`public/sw.js`) caches only the site's own pages and static assets for offline use. It never sees the files users select, because those are read directly into memory as `Blob`/`ArrayBuffer` data.
- The scanners request camera permission only when the user opens the camera panel (never on page load), never request the microphone, and stop every camera track when the panel closes, the capture finishes or the component unmounts. The gallery picker is always available as an alternative. Images→PDF's full-screen camera runs the page-edge detector on a throttled copy of the viewfinder (roughly six times a second, only while the panel is open and no page is being processed) and draws the outline straight over the video; it never captures on its own unless the user picks **Auto** mode, which fires the shutter only after the same outline has held still for three runs in a row. Captures play a short synthesized click (mutable, no audio file) and a vibration tick where the browser supports it, Auto flash reads frame brightness to decide whether to switch the light on, and landscape shots are turned upright from the shape of the detected page — all three toggles sit in the camera's top bar. **Recognize text** loads Tesseract.js and its language model from this site's own `/vendor/` directory into a worker, reads only the corrected page in front of it and terminates the worker as soon as the panel closes; the extracted text is editable and never leaves the browser. Nothing is uploaded.
- The scanner never crops silently: the detected outline is shown with four draggable corners before a page is added, and when no clear outline is found a best-guess inset is shown with an explicit warning.
- Size presets in the photo and signature tools are explicitly labelled as generic helpers — they are not claimed to match any passport, visa, exam or job application's official rules. Scanner page sizes (A4, US Letter, A3) are general page sizes, not official requirements of any office.
- Every accepted file is validated by its magic bytes (`src/lib/files.ts`), not just its extension or MIME type.
- Release 3 tools store only what the user asks to keep: cover designs in IndexedDB (`student-toolkit` → `designs`) and exam/deadline/routine/study-plan lists in `localStorage` (`student-toolkit.*.v1`). Each tool has a delete/clear control and the Privacy Policy explains that browser storage is not encrypted.
- Imported cover-design backups are parsed with a strict schema (no unknown keys, capped strings, `#rrggbb` colours, PNG/JPEG/WebP data-URL logos only, 3 MB file cap) and never evaluated as code.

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
    pdf/               PDF types, worker client, lazy PDF.js loader, render helpers, page ranges,
                       annotation/insights/protection helpers (annotate.ts, insights.ts, protect.ts)
    scanner/           Scanner types, geometry/homography math, warp, filters, worker client
    cover/             Cover design model, strict backup validation, canvas renderer
    study/             Grades/attendance, text stats & case, citations, planner data + validators, weekly PNG
    storage/           IndexedDB saved-design storage
    hooks/             useObjectUrl, useLocalStorageState
    files.ts           Magic-byte sniffing and validation limits
    format.ts, download.ts, errors.ts, seo.ts, tools.ts, site.ts
  workers/
    image.worker.ts    Image decode / orient / clean / crop / resize / encode
    pdf.worker.ts      pdf-lib powered images→PDF, PDF merge, page extraction, page assembly,
                       raster rebuild, annotation and ID card→PDF
    protect.worker.ts  pdf-lib-plus-encrypt AES-256 password protection
    scanner.worker.ts  OpenCV.js edge detection, perspective warp and filters
public/
  pdf.worker.min.mjs   PDF.js legacy worker (copied from node_modules/pdfjs-dist/legacy/build)
  vendor/opencv.js     OpenCV.js (copied from node_modules/@techstark/opencv-js/dist, git-ignored)
  sw.js, _headers, icons/, favicon.ico, og-image.png
scripts/
  sync-vendor.mjs      Copy the PDF.js legacy worker and OpenCV.js into public/ before building
  fix-export-paths.mjs Flatten Next.js segment prefetch files on Windows
  smoke.mjs            Headless-Chrome end-to-end checks for every Release 1–6 tool
```

### How a tool processes a file

1. The browser reads the selected `File` into memory. Validation checks size and magic bytes; images are decoded once to read dimensions and enforce pixel limits (≤ 12,000 px per side, ≤ 40 megapixels).
2. For images, `src/lib/image/client.ts` hands the work to `src/workers/image.worker.ts`, one image at a time. The worker decodes off the main thread, applies orientation, cleanup, crop, resize, flatten and encoding, and posts the resulting `Blob` back. `cancelImageProcessing()` terminates the worker and rejects pending jobs with a `cancelled` error.
3. For PDFs, `src/workers/pdf.worker.ts` bundles `pdf-lib` and is only loaded when the user exports. PDF Merge uses the `pdfjs-dist` legacy build lazily on the main thread to validate/open files and draw page thumbnails near the viewport (legacy build for compatibility with browsers such as Chrome 136 / Safari 18); encrypted files are rejected with a clear message.
4. The result is offered as a download through an object URL, which is revoked when replaced or unmounted.
5. For the scanner (Release 2), `src/lib/scanner/client.ts` sends the photo to `src/workers/scanner.worker.ts`. `detectDocumentQuad()` loads OpenCV.js via `importScripts("/vendor/opencv.js")` inside that worker (first scan only), grayscales, blurs, runs Canny + `findContours` + `approxPolyDP` and returns the largest usable four-corner outline as normalised coordinates, or an inset fallback with a warning. `renderScanPage()` warps the chosen quad with a backward-mapped bilinear homography (`src/lib/scanner/warp.ts`), applies the filter chain (`src/lib/scanner/enhance.ts` — adaptive shadow removal, levels, Otsu black & white, unsharp mask), rotates by 90° steps and encodes the page. `cancelScanProcessing()` terminates the worker, which frees the OpenCV module's memory.
6. ID card PDFs and scanned pages reuse the same pdf-lib worker (`idCardPdf` message), so PDF creation stays off the main thread.

### Limits (Releases 1–6)

| Limit | Value |
| --- | --- |
| Image file size | 50 MB |
| Image dimensions | 12,000 px per side, 40 megapixels (input and output) |
| Image batch (compression) | 20 files |
| Images per PDF | 50 |
| PDF file size | 100 MB each |
| PDFs per merge / total pages | 20 files / 1,500 pages |
| PDF split / page manager / assemble page cap | 1,500 pages |
| Raster compression pages | 100 pages per job |
| Password-unlocked copy pages | 300 pages (150 DPI JPEG, flattened) |
| PDF to image resolution | 72–300 DPI |
| Scanned pages per session | 30 |
| Scanned page resolution | rectified then capped at 2,400 px on the longest side |
| OCR PDF pages per run | 25 pages (rendered at 200 DPI) |

Password-protected PDFs cannot be opened in tools that do not ask for a password (merge, split, page manager, annotate, compress, PDF to image, inspector): those tools explain that the file is encrypted and point to PDF Protect to unlock a copy you are authorised to open. HEIC/HEIF photos are not supported; export them as JPG first. Edge detection runs on a 1,024 px copy; the corner editor still maps to the full-resolution photo. Release 5 annotations use the PDF standard Helvetica fonts (Latin characters only). Raster compression and blank-page detection are lossy/heuristic — see the notes in the Release 5 section.

## Testing

```bash
npm run test        # Vitest unit tests for pure helpers (206 tests)
npm run typecheck
npm run build
npm run smoke       # 27 end-to-end checks in real Chrome against out/
```

`scripts/smoke.mjs` serves `out/` with the production CSP headers and drives a real Chrome/Chromium through every tool: photo and signature resizing (checking real pixel output and transparency), batch WebP compression, target-size JPEG compression, images→PDF (page sizes, order, embedded image dimensions), JPG conversion with white flattening, crop/rotate, PDF merge (thumbnails via PDF.js, reorder/rotate/remove, corrupt-file rejection), the poster designer (text/shape/QR/image edits, drag, resize, rotate, undo, PNG and A4 PDF export), Release 5 PDF split (selected pages, ranges, every-N pages, ZIP contents and text verification), PDF to image (JPG/PNG pixel dimensions at 150 DPI), PDF compression (lossless text preservation, rasterized target size, acknowledgement gate, no selectable text), PDF page manager (duplicate, rotate, delete, blank insert, reorder, extract, page sizes and contents), PDF annotate (watermark, page numbers, text, shapes, signature image, non-Latin rejection), PDF protect (AES-256 bytes, wrong/missing password rejected, permissions, authorised unlock copy), PDF inspector (metadata, mixed page sizes, blank-page detection), the document scanner (OpenCV detection runs in the worker, corrected preview renders, page added, 1-page A4 PDF downloaded), the ID card scanner (front photo cleaned, 1-page PDF), the cover page maker (preview canvas drawn, PNG dimensions, 1-page A4 PDF, design saved to IndexedDB and listed), the QR and barcode generators (Bangla QR preview plus every barcode format drawing real bars), the GPA/attendance/word-counter results, client-side navigation, the service worker, SEO tags and static assets. Set `CHROME_PATH` if Chrome/Edge is not in a standard location. On a failure it saves a screenshot and path under the OS temp folder (`student-toolkit-smoke/`). Because headless Chrome has no capture device, `npm run smoke:camera` covers the camera separately: it renders a document in Chrome, writes it to a Y4M clip for the fake camera device, and walks the whole Images→PDF flow — live outline drawn over the viewfinder, Auto mode firing the shutter by itself, Single crop-and-save with Tesseract reading the captured page, a watermark typed in and a signature drawn on the pad, Batch, Done and the resulting PDF — failing on any console error.

Unit tests cover byte sniffing (`src/lib/files.ts`), formatting/parsing helpers (`src/lib/format.ts`), dimension math (`src/lib/image/math.ts`), the scanner pipeline (`src/lib/scanner/math.ts`, `warp.ts`), the ZIP writer (`zip.ts`), the poster model (`poster/model.ts`), PDF page ranges (`pdf/pages.ts`), PDF annotation validation/layout (`pdf/annotate.ts`) and the PDF inspector helpers (`pdf/insights.ts`), plus the Release 3 helpers (`grades.ts` — GPA/CGPA/attendance, `text.ts` — word counts & case conversion incl. Bangla, `citation.ts` — five styles, `planner.ts` — dates & record validators, `cover/validate.ts` — strict design/backup parsing). Before a public launch, also run a manual smoke test on a real phone: add and process files with each tool, capture from the camera and check the stream stops, cancel a long operation, try a wrong file type, save and reopen a cover design, and test offline reload after the service worker installs.

## Pre-launch checklist

- [ ] Replace placeholder wording in Privacy/Terms if required by your jurisdiction; have a qualified person review them.
- [ ] Update the service worker `VERSION` string whenever a release changes static assets (or switch to hashed precache lists).
- [ ] Run `npm run typecheck`, `npm run test`, `npm run build` and a manual pass on Android Chrome, iOS Safari and desktop Chrome/Firefox/Edge.
- [ ] Verify security headers on the deployed host using your browser's network tab.
- [ ] Only when ads/analytics are introduced: add consent where required and revise the Privacy Policy first.

## Zero-cost policy — every tool is built with free software

The project must never require money to build, host or run, and every tool must stay free for its users. This is a development rule for all current and future releases.

**Verified for Releases 1–6**

- Every dependency is **MIT or Apache-2.0** — Next.js, React, Tailwind CSS, pdf-lib, pdf-lib-plus-encrypt, @pdf-lib/fontkit, pdfjs-dist, @techstark/opencv-js, qrcode-generator, jsbarcode, tesseract.js, TypeScript, Vitest and playwright-core. No paid, "pro", trial or commercially licensed package is installed.
- **No paid API, cloud service, CDN or tracking script** is used at runtime. All processing runs in the browser; the only URLs in the app source are schema.org identifiers, the site's own address and the SVG namespace.
- Fonts (Manrope, Newsreader, Noto Sans Bengali) are fetched once **at build time** by `next/font` and self-hosted under the SIL Open Font License. OpenCV.js, the PDF.js worker and the Tesseract.js worker/core/language files are copied out of `node_modules` into `public/` by `scripts/sync-vendor.mjs`.
- Icons, brand images and cover templates are **original to the project** — no paid stock assets or template marketplaces.
- Hosting is a plain static export that fits the **free tiers** of Cloudflare Pages / Netlify / GitHub Pages — no server, database or paid plan. The default `student-toolkit.pages.dev` address is free; a custom domain is optional and not required.

**Already in use for Releases 4–6 (all free and open-source)**

| Release | Need | Option used | Licence |
| --- | --- | --- | --- |
| 4 | Poster editor canvas | in-house Canvas 2D editor (no dependency) | — |
| 4 | QR codes | `qrcode-generator` | MIT |
| 5 | Split, page manager, annotate, watermarks, page numbers | pdf-lib (already installed) | MIT |
| 5 | PDF to image | pdfjs-dist (already installed) | Apache-2.0 |
| 5 | PDF compression | rasterize with pdfjs + rebuild with pdf-lib — no new dependency | — |
| 5 | Password protection | `pdf-lib-plus-encrypt` (pin the PDF version in the worker so AES-256 is emitted) | MIT |

**Release 6 choices (already in use; free and open-source)**

| Release | Need | Free option | Licence |
| --- | --- | --- | --- |
| 6 | Bangla + English OCR | Tesseract.js and the `tessdata` language models, vendored into `public/` (no API key) | Apache-2.0 |
| 6 | Barcode | `jsbarcode` (already installed) | MIT |
| 6 | Bangla text in PDF | Noto Sans Bengali embedded via @pdf-lib/fontkit | SIL OFL 1.1 |

**Rule before installing anything new:** its licence must be MIT / Apache-2.0 / BSD / ISC / SIL OFL (or similarly permissive open source), it must not need an account, API key, trial or paid plan, and it must not call a paid third-party service. Anything that fails this check is not used. Tools themselves stay 100% free for users — no premium gates, no watermark, no sign-up.

## Release roadmap

- **Release 1 — Core Tools (done):** the seven tools above plus site pages, validation, downloads, SEO, PWA basics.
- **Release 2 — Document Scanner (done):** camera capture and gallery import, OpenCV.js edge detection with manual corner correction, perspective correction, filters and shadow reduction, multi-page scanning with reorder/rotate/delete, single-page and multi-page PDF, JPG/PNG export, ID card scanner (one page or two), book/receipt/card scan modes.
- **Release 3 — Student Productivity (done):** cover page maker (assignment/lab/project) with logo, templates, PNG/A4 PDF export and IndexedDB saving plus import/export backups; CGPA, GPA and attendance calculators; class routine maker and study planner (weekly PNG export); exam countdown; assignment deadline tracker; word counter; text case converter; citation formatter (APA/MLA/IEEE/Harvard/Chicago).
- **Release 4 — Poster Designer (done):** in-house Canvas 2D editor, nine campus templates, text/shape/image/QR elements, layers, snapping and alignment guides, resize/rotate handles, undo/redo, PNG/JPG (1×–3×) and A4/A3/custom PDF export.
- **Release 5 — Advanced PDF Management (done):** PDF split (selected pages, ranges, every N pages, multi-PDF ZIP), compression (lossless rebuild or rasterize toward a target size with an explicit rasterizing warning), PDF to image (JPG/PNG, page selection, 72–300 DPI, ZIP), page manager (rotate/delete/reorder/duplicate/blank/extract), annotations (text, shapes, images/signatures, page numbers, watermarks with preview), password protection (AES-256, permissions) and authorised unlocked copies, and PDF inspector (metadata, page sizes, blank-page heuristic).
- **Release 6 — OCR & Utilities (done):** Bangla + English OCR with lazy-loaded local Tesseract.js, text to PDF (selectable English & Bangla via `@pdf-lib/fontkit`), text to image, QR code and barcode generators, and image metadata & resolution checker.

## Credits and licences

Third-party libraries are used under their own licences: Next.js and React (MIT), Tailwind CSS (MIT), pdf-lib (MIT), pdf-lib-plus-encrypt (MIT), PDF.js / pdfjs-dist (Apache-2.0), @pdf-lib/fontkit (MIT), OpenCV.js via `@techstark/opencv-js` (Apache-2.0), qrcode-generator (MIT). Fonts (Manrope, Newsreader, Noto Sans Bengali) are served through `next/font` under the SIL Open Font License. Icons in `src/components/icons.tsx` are original to this project. Brand images in `public/` were generated for this project.
