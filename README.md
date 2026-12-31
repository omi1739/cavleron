# Student Toolkit

Free, browser-based photo, PDF and student productivity tools. No account, no watermark, and files are processed on the user's device with Canvas, Web Workers and JavaScript libraries — nothing is uploaded to a server.

Built with Next.js (static export), TypeScript and Tailwind CSS. The project is released in stages; **Release 1 (Core Tools)**, **Release 2 (Document Scanner)**, **Release 3 (Student Productivity)** and **Release 4 (Poster Designer)** are complete.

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

Site pages: home (`/`), About, Privacy Policy, Terms, Contact, and a 404 page. Planned tools for Releases 5–6 are listed on the homepage roadmap and are not clickable as working tools yet.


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
| `npm run lint` | Not configured yet — add ESLint before Release 3 if desired |

`out/` is a plain static site: every route is emitted as `<route>/index.html`, so it can be hosted on Cloudflare Pages, Netlify, GitHub Pages, an S3 bucket or any static web server. No Node server is needed in production.

Two build steps exist for practical reasons and need no action on your side:

- `scripts/sync-vendor.mjs` copies the PDF.js **legacy** worker from `node_modules/pdfjs-dist/legacy/build/` to `public/pdf.worker.min.mjs`, and OpenCV.js from `node_modules/@techstark/opencv-js/dist/opencv.js` to `public/vendor/opencv.js`. The legacy PDF worker includes polyfills so PDF previews also work in browsers such as Chrome 136 or Safari 18 (the regular build requires very new JavaScript built-ins). OpenCV.js (~13 MB, with its WebAssembly embedded) is served as a static file and fetched only by the scanner worker when edge detection is first used; `public/vendor/` is git-ignored.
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

- Releases 1–2 load **no ads, analytics, trackers or third-party scripts**. Fonts are self-hosted by `next/font` at build time, and OpenCV.js is served from this site's own `/vendor/opencv.js`. The privacy copy ("processed in your browser, nothing uploaded to our servers") is therefore accurate for these releases.
- If ads or analytics are added later, update the Privacy Policy and the "no third-party scripts" statements before shipping.
- The service worker (`public/sw.js`) caches only the site's own pages and static assets for offline use. It never sees the files users select, because those are read directly into memory as `Blob`/`ArrayBuffer` data.
- The scanner requests camera permission only after the user presses **Start camera** (never on page load), never requests the microphone, and stops every camera track when the panel closes, the capture finishes or the component unmounts. The gallery picker is always available as an alternative.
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
    pdf/               PDF types, worker client, lazy PDF.js loader
    scanner/           Scanner types, geometry/homography math, warp, filters, worker client
    cover/             Cover design model, strict backup validation, canvas renderer
    study/             Grades/attendance, text stats & case, citations, planner data + validators, weekly PNG
    storage/           IndexedDB saved-design storage
    hooks/             useObjectUrl, useLocalStorageState
    files.ts           Magic-byte sniffing and validation limits
    format.ts, download.ts, errors.ts, seo.ts, tools.ts, site.ts
  workers/
    image.worker.ts    Image decode / orient / clean / crop / resize / encode
    pdf.worker.ts      pdf-lib powered images→PDF, PDF merge and ID card→PDF
    scanner.worker.ts  OpenCV.js edge detection, perspective warp and filters
public/
  pdf.worker.min.mjs   PDF.js legacy worker (copied from node_modules/pdfjs-dist/legacy/build)
  vendor/opencv.js     OpenCV.js (copied from node_modules/@techstark/opencv-js/dist, git-ignored)
  sw.js, _headers, icons/, favicon.ico, og-image.png
scripts/
  sync-vendor.mjs      Copy the PDF.js legacy worker and OpenCV.js into public/ before building
  fix-export-paths.mjs Flatten Next.js segment prefetch files on Windows
  smoke.mjs            Headless-Chrome end-to-end checks for every Release 1–3 tool
```

### How a tool processes a file

1. The browser reads the selected `File` into memory. Validation checks size and magic bytes; images are decoded once to read dimensions and enforce pixel limits (≤ 12,000 px per side, ≤ 40 megapixels).
2. For images, `src/lib/image/client.ts` hands the work to `src/workers/image.worker.ts`, one image at a time. The worker decodes off the main thread, applies orientation, cleanup, crop, resize, flatten and encoding, and posts the resulting `Blob` back. `cancelImageProcessing()` terminates the worker and rejects pending jobs with a `cancelled` error.
3. For PDFs, `src/workers/pdf.worker.ts` bundles `pdf-lib` and is only loaded when the user exports. PDF Merge uses the `pdfjs-dist` legacy build lazily on the main thread to validate/open files and draw page thumbnails near the viewport (legacy build for compatibility with browsers such as Chrome 136 / Safari 18); encrypted files are rejected with a clear message.
4. The result is offered as a download through an object URL, which is revoked when replaced or unmounted.
5. For the scanner (Release 2), `src/lib/scanner/client.ts` sends the photo to `src/workers/scanner.worker.ts`. `detectDocumentQuad()` loads OpenCV.js via `importScripts("/vendor/opencv.js")` inside that worker (first scan only), grayscales, blurs, runs Canny + `findContours` + `approxPolyDP` and returns the largest usable four-corner outline as normalised coordinates, or an inset fallback with a warning. `renderScanPage()` warps the chosen quad with a backward-mapped bilinear homography (`src/lib/scanner/warp.ts`), applies the filter chain (`src/lib/scanner/enhance.ts` — adaptive shadow removal, levels, Otsu black & white, unsharp mask), rotates by 90° steps and encodes the page. `cancelScanProcessing()` terminates the worker, which frees the OpenCV module's memory.
6. ID card PDFs and scanned pages reuse the same pdf-lib worker (`idCardPdf` message), so PDF creation stays off the main thread.

### Limits (Releases 1–2)

| Limit | Value |
| --- | --- |
| Image file size | 50 MB |
| Image dimensions | 12,000 px per side, 40 megapixels (input and output) |
| Image batch (compression) | 20 files |
| Images per PDF | 50 |
| PDF file size | 100 MB each |
| PDFs per merge / total pages | 20 files / 1,500 pages |
| Scanned pages per session | 30 |
| Scanned page resolution | rectified then capped at 2,400 px on the longest side |

Password-protected PDFs are not supported yet (the merge tool explains how to unlock them with a PDF app you trust). HEIC/HEIF photos are not supported; export them as JPG first. Edge detection runs on a 1,024 px copy; the corner editor still maps to the full-resolution photo.

## Testing

```bash
npm run test        # Vitest unit tests for pure helpers (126 tests)
npm run typecheck
npm run build
npm run smoke       # 18 end-to-end checks in real Chrome against out/
```

`scripts/smoke.mjs` serves `out/` with the production CSP headers and drives a real Chrome/Chromium through every tool: photo and signature resizing (checking real pixel output and transparency), batch WebP compression, target-size JPEG compression, images→PDF (page sizes, order, embedded image dimensions), JPG conversion with white flattening, crop/rotate, PDF merge (thumbnails via PDF.js, reorder/rotate/remove, corrupt-file rejection), the document scanner (OpenCV detection runs in the worker, corrected preview renders, page added, 1-page A4 PDF downloaded), the ID card scanner (front photo cleaned, 1-page PDF), the cover page maker (preview canvas drawn, PNG dimensions, 1-page A4 PDF, design saved to IndexedDB and listed), the GPA/attendance/word-counter results, client-side navigation, the service worker, SEO tags and static assets. Set `CHROME_PATH` if Chrome/Edge is not in a standard location. On a failure it saves a screenshot and path under the OS temp folder (`student-toolkit-smoke/`).

Unit tests cover byte sniffing (`src/lib/files.ts`), formatting/parsing helpers (`src/lib/format.ts`), dimension math (`src/lib/image/math.ts`), the scanner pipeline (`src/lib/scanner/math.ts`, `warp.ts`) and the Release 3 helpers (`grades.ts` — GPA/CGPA/attendance, `text.ts` — word counts & case conversion incl. Bangla, `citation.ts` — five styles, `planner.ts` — dates & record validators, `cover/validate.ts` — strict design/backup parsing). Before a public launch, also run a manual smoke test on a real phone: add and process files with each tool, capture from the camera and check the stream stops, cancel a long operation, try a wrong file type, save and reopen a cover design, and test offline reload after the service worker installs.

## Pre-launch checklist

- [ ] Set `NEXT_PUBLIC_SITE_URL` to the real domain and `NEXT_PUBLIC_CONTACT_EMAIL` to a monitored mailbox (the `.example` address cannot receive mail).
- [ ] Replace placeholder wording in Privacy/Terms if required by your jurisdiction; have a qualified person review them.
- [ ] Update the service worker `VERSION` string whenever a release changes static assets (or switch to hashed precache lists).
- [ ] Run `npm run typecheck`, `npm run test`, `npm run build` and a manual pass on Android Chrome, iOS Safari and desktop Chrome/Firefox/Edge.
- [ ] Verify security headers on the deployed host using your browser's network tab.
- [ ] Only when ads/analytics are introduced: add consent where required and revise the Privacy Policy first.

## Zero-cost policy — every tool is built with free software

The project must never require money to build, host or run, and every tool must stay free for its users. This is a development rule for all current and future releases.

**Verified for Releases 1–3**

- Every dependency is **MIT or Apache-2.0** — Next.js, React, Tailwind CSS, pdf-lib, @pdf-lib/fontkit, pdfjs-dist, @techstark/opencv-js, TypeScript, Vitest and playwright-core. No paid, "pro", trial or commercially licensed package is installed.
- **No paid API, cloud service, CDN or tracking script** is used at runtime. All processing runs in the browser; the only URLs in the app source are schema.org identifiers, the site's own address and the SVG namespace.
- Fonts (Manrope, Newsreader, Noto Sans Bengali) are fetched once **at build time** by `next/font` and self-hosted under the SIL Open Font License. OpenCV.js and the PDF.js worker are copied out of `node_modules` into `public/` by `scripts/sync-vendor.mjs`.
- Icons, brand images and cover templates are **original to the project** — no paid stock assets or template marketplaces.
- Hosting is a plain static export that fits the **free tiers** of Cloudflare Pages / Netlify / GitHub Pages — no server, database or paid plan. The default `student-toolkit.pages.dev` address is free; a custom domain is optional and not required.

**Planned choices for the remaining releases (free and open-source; confirmed at build time before anything is installed)**

| Release | Need | Free option | Licence |
| --- | --- | --- | --- |
| 4 | Poster editor canvas | in-house Canvas 2D editor (no dependency) | — |
| 4 | QR codes | `qrcode-generator` | MIT |
| 5 | Split, page manager, annotate, watermarks, page numbers | pdf-lib (already installed) | MIT |
| 5 | PDF to image | pdfjs-dist (already installed) | Apache-2.0 |
| 5 | PDF compression | rasterize with pdfjs + rebuild with pdf-lib — no new dependency | — |
| 5 | Password protection / authorised removal | a free pdf-lib-compatible encryption library, verified before use; if none is suitable the feature is scoped and its limits stated plainly | non-paid only |
| 6 | Bangla + English OCR | Tesseract.js and the `tessdata` language models, vendored into `public/` (no API key) | Apache-2.0 |
| 6 | QR code / barcode | a free npm package (e.g. `qrcode`, `jsbarcode`) or in-house drawing | MIT |
| 6 | Bangla text in PDF | Noto Sans Bengali (already used) embedded via @pdf-lib/fontkit | SIL OFL 1.1 |

**Rule before installing anything new:** its licence must be MIT / Apache-2.0 / BSD / ISC / SIL OFL (or similarly permissive open source), it must not need an account, API key, trial or paid plan, and it must not call a paid third-party service. Anything that fails this check is not used. Tools themselves stay 100% free for users — no premium gates, no watermark, no sign-up.

## Release roadmap

- **Release 1 — Core Tools (done):** the seven tools above plus site pages, validation, downloads, SEO, PWA basics.
- **Release 2 — Document Scanner (done):** camera capture and gallery import, OpenCV.js edge detection with manual corner correction, perspective correction, filters and shadow reduction, multi-page scanning with reorder/rotate/delete, single-page and multi-page PDF, JPG/PNG export, ID card scanner (one page or two), book/receipt/card scan modes.
- **Release 3 — Student Productivity (done):** cover page maker (assignment/lab/project) with logo, templates, PNG/A4 PDF export and IndexedDB saving plus import/export backups; CGPA, GPA and attendance calculators; class routine maker and study planner (weekly PNG export); exam countdown; assignment deadline tracker; word counter; text case converter; citation formatter (APA/MLA/IEEE/Harvard/Chicago).
- **Release 4 — Poster Designer (done):** in-house Canvas 2D editor, nine campus templates, text/shape/image/QR elements, layers, snapping and alignment guides, resize/rotate handles, undo/redo, PNG/JPG (1×–3×) and A4/A3/custom PDF export.
- **Release 5 — Advanced PDF:** split, compress, PDF to image, page manager, annotate/watermark/page numbers, password protect/remove, PDF inspector.
- **Release 6 — OCR & Utilities:** Bangla + English OCR with lazy-loaded Tesseract.js, text↔PDF/image, QR and barcode generators, metadata/resolution checkers, blank page detector.

## Credits and licences

Third-party libraries are used under their own licences: Next.js and React (MIT), Tailwind CSS (MIT), pdf-lib (MIT), PDF.js / pdfjs-dist (Apache-2.0), @pdf-lib/fontkit (MIT), OpenCV.js via `@techstark/opencv-js` (Apache-2.0). Fonts (Manrope, Newsreader, Noto Sans Bengali) are served through `next/font` under the SIL Open Font License. Icons in `src/components/icons.tsx` are original to this project. Brand images in `public/` were generated for this project.
