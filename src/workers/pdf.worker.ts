/// <reference lib="webworker" />
/**
 * PDF worker: builds PDFs with pdf-lib without blocking the interface.
 *
 * - imagesToPdf: lays images out on pages (A4 / Letter / A3 / image-sized),
 *   re-encodes through OffscreenCanvas when rotation or compression is needed.
 * - mergePdfs: copies the chosen pages, in the chosen order and rotation,
 *   from several PDFs into one document.
 */
import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { IMAGE_MIME, type ImageKind } from "../lib/files";
import { MAX_TEXT_PDF_PAGES, isBengaliCodePoint, layoutTextToPages, type TextScript } from "../lib/textpdf/layout";
import type {
  AnnotatePdfPayload,
  AnnotationStamp,
  AssemblePageOp,
  AssemblePdfPayload,
  ExtractPagesPayload,
  IdCardPdfPayload,
  IdCardSide,
  ImagePagesPdfPayload,
  ImagesToPdfPayload,
  MergePdfsPayload,
  OptimizePdfPayload,
  PdfAnchor,
  PdfExportResult,
  PdfFileOutput,
  PdfImageQuality,
  PdfWorkerRequest,
  PdfWorkerResponse,
  TextToPdfPayload,
} from "../lib/pdf/types";

const scope = self as unknown as DedicatedWorkerGlobalScope;

/* ───────────────────────────── Shared helpers ───────────────────────────── */

function report(id: number, value: number, label?: string): void {
  const message: PdfWorkerResponse = { id, type: "progress", value, label };
  scope.postMessage(message);
}

function friendlyError(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function isEncryptedError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return /encrypt|password/i.test(error.name) || /encrypt|password/i.test(error.message);
}

function toTransferable(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/* ───────────────────────────── Images → PDF ───────────────────────────── */

const MM_TO_PT = 72 / 25.4;
const PX_TO_PT = 72 / 96; // original page size uses 96 DPI

const FIXED_PAGE_SIZES: Record<"a4" | "letter" | "a3", [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  a3: [841.89, 1190.55],
};

const QUALITY_MAX_EDGE: Record<PdfImageQuality, number | null> = {
  original: null,
  high: 2400,
  medium: 1600,
  low: 1100,
};

const QUALITY_JPEG: Record<PdfImageQuality, number> = {
  original: 0.96,
  high: 0.93,
  medium: 0.84,
  low: 0.72,
};

function canvasToBlob(canvas: OffscreenCanvas, type: string, quality?: number): Promise<Blob> {
  return canvas.convertToBlob({ type, quality }).then((blob) => {
    if (blob.type !== type) {
      throw new Error(`Your browser cannot encode ${type === "image/jpeg" ? "JPG" : type} files.`);
    }
    return blob;
  });
}

/** Decode, rotate by multiples of 90°, optionally downscale, and re-encode. */
async function renderImageBytes(
  bytes: ArrayBuffer,
  kind: ImageKind,
  rotation: number,
  maxEdge: number | null,
  target: "keep" | "jpeg" | "png",
  jpegQuality: number,
): Promise<{ bytes: Uint8Array; kind: "jpeg" | "png" }> {
  const degreesClockwise = ((Math.round(rotation / 90) * 90) % 360 + 360) % 360;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(new Blob([bytes], { type: IMAGE_MIME[kind] }));
  } catch {
    throw new Error("One of the images could not be decoded. It may be damaged — try removing it and adding it again.");
  }

  try {
    const swapped = degreesClockwise === 90 || degreesClockwise === 270;
    const rotatedWidth = swapped ? bitmap.height : bitmap.width;
    const rotatedHeight = swapped ? bitmap.width : bitmap.height;
    const scale = maxEdge ? Math.min(1, maxEdge / Math.max(rotatedWidth, rotatedHeight)) : 1;
    const outWidth = Math.max(1, Math.round(rotatedWidth * scale));
    const outHeight = Math.max(1, Math.round(rotatedHeight * scale));

    const canvas = new OffscreenCanvas(outWidth, outHeight);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser does not support the canvas features needed to build this PDF.");

    const outputKind: "jpeg" | "png" =
      target === "keep" ? (kind === "png" ? "png" : "jpeg") : target;

    if (outputKind === "jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, outWidth, outHeight);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.translate(outWidth / 2, outHeight / 2);
    ctx.rotate((degreesClockwise * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);

    const blob = await canvasToBlob(
      canvas,
      outputKind === "jpeg" ? "image/jpeg" : "image/png",
      outputKind === "jpeg" ? jpegQuality : undefined,
    );
    return { bytes: new Uint8Array(await blob.arrayBuffer()), kind: outputKind };
  } finally {
    bitmap.close();
  }
}

async function handleImagesToPdf(id: number, payload: ImagesToPdfPayload): Promise<PdfExportResult> {
  const { images, options } = payload;
  if (images.length === 0) {
    throw new Error("Add at least one image before creating a PDF.");
  }

  report(id, 4, "Preparing document…");
  const pdf = await PDFDocument.create();
  pdf.setProducer("Student Toolkit");
  pdf.setCreator("Student Toolkit");
  pdf.setTitle("Images");

  const margin = Math.max(0, options.marginMm) * MM_TO_PT;
  const quality = options.quality;
  const maxEdge = QUALITY_MAX_EDGE[quality];

  for (let index = 0; index < images.length; index += 1) {
    const image = images[index];
    const rotation = ((Math.round(image.rotation / 90) * 90) % 360 + 360) % 360;
    const swapped = rotation === 90 || rotation === 270;
    const effectiveWidth = swapped ? image.height : image.width;
    const effectiveHeight = swapped ? image.width : image.height;

    let embedded;
    // Already-small JPEG scans can be embedded byte-for-byte: re-decoding a
    // 2400px phone scan only to re-encode it again wastes seconds and memory
    // (and can fail on phones with limited canvas memory). Only re-encode when
    // rotation, format conversion or downscaling actually requires it.
    const longest = Math.max(effectiveWidth, effectiveHeight);
    const needsDownscale = maxEdge !== null && longest > maxEdge;
    const needsReencode =
      rotation !== 0 ||
      image.kind === "webp" ||
      needsDownscale ||
      (quality !== "original" && image.kind === "png");

    if (!needsReencode) {
      const raw = new Uint8Array(image.bytes);
      embedded = image.kind === "png" ? await pdf.embedPng(raw) : await pdf.embedJpg(raw);
    } else {
      // Original quality + PNG keeps transparency; everything else becomes a compact JPEG.
      const target: "keep" | "jpeg" | "png" = quality === "original" ? "keep" : "jpeg";
      const rendered = await renderImageBytes(
        image.bytes,
        image.kind,
        rotation,
        maxEdge,
        target,
        QUALITY_JPEG[quality],
      );
      embedded = rendered.kind === "png" ? await pdf.embedPng(rendered.bytes) : await pdf.embedJpg(rendered.bytes);
    }

    // Page geometry
    let pageWidth: number;
    let pageHeight: number;

    if (options.pageSize === "original") {
      pageWidth = effectiveWidth * PX_TO_PT + margin * 2;
      pageHeight = effectiveHeight * PX_TO_PT + margin * 2;
      if (options.orientation === "landscape" && pageWidth < pageHeight) {
        [pageWidth, pageHeight] = [pageHeight, pageWidth];
      } else if (options.orientation === "portrait" && pageWidth > pageHeight) {
        [pageWidth, pageHeight] = [pageHeight, pageWidth];
      }
    } else {
      const [shortSide, longSide] = FIXED_PAGE_SIZES[options.pageSize];
      const landscape =
        options.orientation === "landscape"
          ? true
          : options.orientation === "portrait"
            ? false
            : effectiveWidth > effectiveHeight;
      pageWidth = landscape ? longSide : shortSide;
      pageHeight = landscape ? shortSide : longSide;
    }

    const boxWidth = Math.max(1, pageWidth - margin * 2);
    const boxHeight = Math.max(1, pageHeight - margin * 2);

    // The image's pixel dimensions map onto the content box, preserving aspect ratio.
    const scale = Math.min(boxWidth / effectiveWidth, boxHeight / effectiveHeight);
    const drawWidth = effectiveWidth * scale;
    const drawHeight = effectiveHeight * scale;
    const page = pdf.addPage([pageWidth, pageHeight]);
    page.drawImage(embedded, {
      x: margin + (boxWidth - drawWidth) / 2,
      y: margin + (boxHeight - drawHeight) / 2,
      width: drawWidth,
      height: drawHeight,
    });

    report(id, 6 + Math.round(((index + 1) / images.length) * 82), `Placing image ${index + 1} of ${images.length}…`);
  }

  report(id, 92, "Saving PDF…");
  const bytes = await pdf.save();
  return { buffer: toTransferable(bytes), pageCount: images.length, size: bytes.byteLength };
}

/* ───────────────────────────── PDF Merge ───────────────────────────── */

async function handleMergePdfs(id: number, payload: MergePdfsPayload): Promise<PdfExportResult> {
  const { documents, pages } = payload;
  if (pages.length === 0) {
    throw new Error("Keep at least one page before merging.");
  }

  report(id, 2, "Opening PDFs…");
  const output = await PDFDocument.create();
  output.setProducer("Student Toolkit");
  output.setCreator("Student Toolkit");
  output.setTitle("Merged document");

  const docById = new Map(documents.map((doc) => [doc.id, doc]));
  const loaded = new Map<string, PDFDocument>();

  // Load every referenced source once, with clear errors for encrypted or damaged files.
  const usedDocIds = Array.from(new Set(pages.map((page) => page.docId)));
  for (let index = 0; index < usedDocIds.length; index += 1) {
    const docId = usedDocIds[index];
    const meta = docById.get(docId);
    if (!meta) throw new Error("A source PDF is missing from this merge. Remove its pages and try again.");
    try {
      const source = await PDFDocument.load(meta.bytes, { updateMetadata: false });
      loaded.set(docId, source);
    } catch (error) {
      if (isEncryptedError(error)) {
        throw new Error(
          `“${meta.name}” is password-protected or encrypted. Remove the password in a PDF app you trust, then add the unlocked copy.`,
        );
      }
      throw new Error(`“${meta.name}” could not be read as a PDF. It may be damaged.`);
    }
    report(id, 2 + Math.round(((index + 1) / usedDocIds.length) * 26), `Opening ${meta.name}…`);
  }

  // Copy each source's selected pages in one go so shared resources stay shared.
  const byDoc = new Map<string, Array<{ page: (typeof pages)[number]; order: number }>>();
  pages.forEach((page, order) => {
    const list = byDoc.get(page.docId);
    if (list) list.push({ page, order });
    else byDoc.set(page.docId, [{ page, order }]);
  });

  const ordered: Array<{ page: PDFPage; rotation: number } | null> = new Array(pages.length).fill(null);
  let copiedDocs = 0;
  for (const [docId, entries] of byDoc) {
    const source = loaded.get(docId);
    if (!source) throw new Error("A source PDF could not be loaded.");
    const indexes = entries.map(({ page }) => {
      const pageIndex = page.pageNumber - 1;
      if (pageIndex < 0 || pageIndex >= source.getPageCount()) {
        throw new Error("A page in the list no longer exists in its source PDF. Remove it and try again.");
      }
      return pageIndex;
    });
    const copied = await output.copyPages(source, indexes);
    entries.forEach(({ page, order }, copyIndex) => {
      ordered[order] = { page: copied[copyIndex], rotation: page.rotation ?? 0 };
    });
    copiedDocs += 1;
    report(id, 30 + Math.round((copiedDocs / byDoc.size) * 48), "Copying pages…");
  }

  let added = 0;
  for (const entry of ordered) {
    if (!entry) continue;
    const existing = entry.page.getRotation().angle;
    const extra = Math.round(entry.rotation / 90) * 90;
    entry.page.setRotation(degrees((((existing + extra) % 360) + 360) % 360));
    output.addPage(entry.page);
    added += 1;
  }

  report(id, 86, "Saving merged PDF…");
  const bytes = await output.save();
  report(id, 100);
  return { buffer: toTransferable(bytes), pageCount: added, size: bytes.byteLength };
}

/* ───────────────────────────── ID card → PDF ───────────────────────────── */

async function handleIdCardPdf(id: number, payload: IdCardPdfPayload): Promise<PdfExportResult> {
  const { front, back, options } = payload;
  if (!front) throw new Error("Add a photo of the front of the card first.");

  report(id, 4, "Preparing document…");
  const pdf = await PDFDocument.create();
  pdf.setProducer("Student Toolkit");
  pdf.setCreator("Student Toolkit");
  pdf.setTitle("ID card");

  const margin = Math.max(0, options.marginMm) * MM_TO_PT;
  const [shortSide, longSide] = FIXED_PAGE_SIZES[options.pageSize];
  const pageWidth = options.orientation === "landscape" ? longSide : shortSide;
  const pageHeight = options.orientation === "landscape" ? shortSide : longSide;
  const boxWidth = Math.max(1, pageWidth - margin * 2);
  const boxHeight = Math.max(1, pageHeight - margin * 2);

  const embedSide = async (side: IdCardSide) => {
    const rotation = (((Math.round((side.rotation ?? 0) / 90) * 90) % 360) + 360) % 360;
    const longest = Math.max(side.width, side.height);
    const maxEdge = QUALITY_MAX_EDGE[options.quality];
    const needsDownscale = maxEdge !== null && longest > maxEdge;
    const needsReencode =
      rotation !== 0 ||
      options.quality !== "original" && side.kind === "png" ||
      side.kind === "webp" ||
      needsDownscale;
    if (!needsReencode) {
      const raw = new Uint8Array(side.bytes);
      return side.kind === "png" ? pdf.embedPng(raw) : pdf.embedJpg(raw);
    }
    const target: "keep" | "jpeg" | "png" = options.quality === "original" ? "keep" : "jpeg";
    const rendered = await renderImageBytes(
      side.bytes,
      side.kind,
      rotation,
      QUALITY_MAX_EDGE[options.quality],
      target,
      QUALITY_JPEG[options.quality],
    );
    return rendered.kind === "png" ? pdf.embedPng(rendered.bytes) : pdf.embedJpg(rendered.bytes);
  };

  report(id, 18, "Placing the card…");
  const frontImage = await embedSide(front);
  const backImage = back ? await embedSide(back) : null;

  const drawInto = (page: PDFPage, image: typeof frontImage, boxY: number, boxHeight: number) => {
    const scale = Math.min(boxWidth / image.width, boxHeight / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    page.drawImage(image, {
      x: margin + (boxWidth - width) / 2,
      y: boxY + (boxHeight - height) / 2,
      width,
      height,
    });
  };

  if (options.layout === "single" || !backImage) {
    const page = pdf.addPage([pageWidth, pageHeight]);
    if (backImage) {
      const gap = Math.round(boxHeight * 0.04);
      const half = (boxHeight - gap) / 2;
      drawInto(page, frontImage, margin + half + gap, half);
      drawInto(page, backImage, margin, half);
    } else {
      drawInto(page, frontImage, margin, boxHeight);
    }
  } else {
    const frontPage = pdf.addPage([pageWidth, pageHeight]);
    drawInto(frontPage, frontImage, margin, boxHeight);
    const backPage = pdf.addPage([pageWidth, pageHeight]);
    drawInto(backPage, backImage, margin, boxHeight);
  }

  report(id, 88, "Saving PDF…");
  const bytes = await pdf.save();
  report(id, 100);
  return { buffer: toTransferable(bytes), pageCount: pdf.getPageCount(), size: bytes.byteLength };
}

/* ───────────────────────────── Shared document helpers ───────────────────────────── */

const MAX_PAGES = 1500;

async function loadSourcePdf(bytes: ArrayBuffer, name: string): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    if (isEncryptedError(error)) {
      throw new Error(
        `“${name}” is password-protected or encrypted. Remove the password in a PDF app you trust, then add the unlocked copy.`,
      );
    }
    throw new Error(`“${name}” could not be read as a PDF. It may be damaged.`);
  }
}

function newPdfDocument(title: string): Promise<PDFDocument> {
  return PDFDocument.create().then((pdf) => {
    pdf.setProducer("Student Toolkit");
    pdf.setCreator("Student Toolkit");
    pdf.setTitle(title);
    return pdf;
  });
}

function normalizeRotation(value: number): number {
  return ((Math.round(value / 90) * 90) % 360 + 360) % 360;
}

/* ───────────────────────────── PDF Split ───────────────────────────── */

async function handleExtractPages(id: number, payload: ExtractPagesPayload): Promise<PdfExportResult> {
  const { bytes, groups } = payload;
  if (!groups || groups.length === 0) throw new Error("Choose at least one page range to extract.");
  const source = await loadSourcePdf(bytes, "This PDF");
  const pageCount = source.getPageCount();

  report(id, 6, "Opening PDF…");
  const files: PdfFileOutput[] = [];
  for (let index = 0; index < groups.length; index += 1) {
    const group = groups[index];
    if (!group.pages || group.pages.length === 0) {
      throw new Error("A page range is empty. Check the page numbers and try again.");
    }
    const indexes = group.pages.map((page) => {
      const pageIndex = page - 1;
      if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= pageCount) {
        throw new Error(`Page ${page} does not exist — this PDF has ${pageCount} page${pageCount === 1 ? "" : "s"}.`);
      }
      return pageIndex;
    });
    const output = await newPdfDocument("Extracted pages");
    const copied = await output.copyPages(source, indexes);
    for (const page of copied) output.addPage(page);
    const saved = await output.save();
    files.push({
      name: group.name || `pages-${index + 1}.pdf`,
      buffer: toTransferable(saved),
      pageCount: indexes.length,
      size: saved.byteLength,
    });
    report(id, 8 + Math.round(((index + 1) / groups.length) * 86), `Building PDF ${index + 1} of ${groups.length}…`);
  }

  return { buffer: new ArrayBuffer(0), pageCount: files.reduce((sum, file) => sum + file.pageCount, 0), size: 0, files };
}

/* ───────────────────────────── Page manager ───────────────────────────── */

async function handleAssemblePdf(id: number, payload: AssemblePdfPayload): Promise<PdfExportResult> {
  const { bytes, ops, title } = payload;
  if (!ops || ops.length === 0) throw new Error("Keep at least one page before saving the PDF.");
  if (ops.length > MAX_PAGES) throw new Error(`A PDF can hold at most ${MAX_PAGES} pages in this tool.`);
  const needsSource = ops.some((op) => op.kind === "source");
  const source = needsSource ? await loadSourcePdf(bytes ?? new ArrayBuffer(0), "This PDF") : null;
  const sourcePages = source?.getPageCount() ?? 0;
  if (!needsSource && !bytes && ops.every((op) => op.kind === "blank")) {
    // A brand-new blank-page PDF is allowed.
  } else if (needsSource && !source) {
    throw new Error("The source PDF is missing.");
  }

  const output = await newPdfDocument(title || "Edited PDF");
  report(id, 6, "Building pages…");
  for (let index = 0; index < ops.length; index += 1) {
    const op: AssemblePageOp = ops[index];
    if (op.kind === "blank") {
      const width = Math.max(18, Math.min(14_400, op.widthPt));
      const height = Math.max(18, Math.min(14_400, op.heightPt));
      output.addPage([width, height]);
    } else {
      if (!source) throw new Error("The source PDF is missing.");
      if (!Number.isInteger(op.pageIndex) || op.pageIndex < 0 || op.pageIndex >= sourcePages) {
        throw new Error("A page in the list no longer exists in the source PDF. Reset and try again.");
      }
      const [copied] = await output.copyPages(source, [op.pageIndex]);
      const extra = normalizeRotation(op.rotation ?? 0);
      if (extra !== 0) {
        const existing = copied.getRotation().angle;
        copied.setRotation(degrees(normalizeRotation(existing + extra)));
      }
      output.addPage(copied);
    }
    report(id, 8 + Math.round(((index + 1) / ops.length) * 76), `Placing page ${index + 1} of ${ops.length}…`);
  }

  report(id, 88, "Saving PDF…");
  const saved = await output.save();
  return { buffer: toTransferable(saved), pageCount: output.getPageCount(), size: saved.byteLength };
}

/* ───────────────────────────── Image pages → PDF ───────────────────────────── */

async function handleImagePagesPdf(id: number, payload: ImagePagesPdfPayload): Promise<PdfExportResult> {
  const { pages, title } = payload;
  if (!pages || pages.length === 0) throw new Error("There are no pages to place in the PDF.");
  if (pages.length > MAX_PAGES) throw new Error(`A PDF can hold at most ${MAX_PAGES} pages in this tool.`);
  const output = await newPdfDocument(title || "Document");
  report(id, 5, "Building PDF…");
  for (let index = 0; index < pages.length; index += 1) {
    const item = pages[index];
    let embedded;
    try {
      const raw = new Uint8Array(item.bytes);
      embedded = item.kind === "png" ? await output.embedPng(raw) : await output.embedJpg(raw);
    } catch {
      throw new Error("One of the page images could not be added to the PDF. Try exporting the pages again.");
    }
    const width = Math.max(18, Math.min(14_400, item.widthPt));
    const height = Math.max(18, Math.min(14_400, item.heightPt));
    const page = output.addPage([width, height]);
    page.drawImage(embedded, { x: 0, y: 0, width, height });
    report(id, 6 + Math.round(((index + 1) / pages.length) * 82), `Placing page ${index + 1} of ${pages.length}…`);
  }
  report(id, 92, "Saving PDF…");
  const saved = await output.save();
  return { buffer: toTransferable(saved), pageCount: output.getPageCount(), size: saved.byteLength };
}

/* ───────────────────────────── Lossless re-save ───────────────────────────── */

async function handleOptimizePdf(id: number, payload: OptimizePdfPayload): Promise<PdfExportResult> {
  report(id, 12, "Opening PDF…");
  const pdf = await loadSourcePdf(payload.bytes, "This PDF");
  const pageCount = pdf.getPageCount();
  if (pageCount === 0) throw new Error("This PDF has no pages.");
  report(id, 45, "Rebuilding the file structure…");
  // Re-saving with object streams packs the cross-reference data and drops unused
  // objects; it never touches page content, so text stays selectable.
  const saved = await pdf.save({ useObjectStreams: true, addDefaultPage: false });
  report(id, 96);
  return { buffer: toTransferable(saved), pageCount, size: saved.byteLength };
}

/* ───────────────────────────── Annotations ───────────────────────────── */

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : "000000";
  return {
    r: parseInt(clean.slice(0, 2), 16) / 255,
    g: parseInt(clean.slice(2, 4), 16) / 255,
    b: parseInt(clean.slice(4, 6), 16) / 255,
  };
}

function parseColor(hex: string) {
  const { r, g, b } = hexToRgb(hex);
  return rgb(r, g, b);
}

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function pageList(spec: "all" | number[], pageCount: number): number[] {
  if (spec === "all") return Array.from({ length: pageCount }, (_, index) => index);
  const seen = new Set<number>();
  const out: number[] = [];
  for (const page of spec) {
    if (Number.isInteger(page) && page >= 1 && page <= pageCount && !seen.has(page)) {
      seen.add(page);
      out.push(page - 1);
    }
  }
  return out;
}

function anchorPosition(anchor: PdfAnchor, pageWidth: number, pageHeight: number, textWidth: number, textHeight: number, margin: number): { x: number; y: number } {
  const left = margin;
  const centerX = (pageWidth - textWidth) / 2;
  const right = pageWidth - margin - textWidth;
  const bottom = margin;
  const middleY = (pageHeight - textHeight) / 2;
  const top = pageHeight - margin - textHeight;
  switch (anchor) {
    case "top-left":
      return { x: left, y: top };
    case "top-center":
      return { x: centerX, y: top };
    case "top-right":
      return { x: right, y: top };
    case "middle-left":
      return { x: left, y: middleY };
    case "center":
      return { x: centerX, y: middleY };
    case "middle-right":
      return { x: right, y: middleY };
    case "bottom-left":
      return { x: left, y: bottom };
    case "bottom-center":
      return { x: centerX, y: bottom };
    case "bottom-right":
    default:
      return { x: right, y: bottom };
  }
}

async function handleAnnotatePdf(id: number, payload: AnnotatePdfPayload): Promise<PdfExportResult> {
  const pdf = await loadSourcePdf(payload.bytes, "This PDF");
  const pageCount = pdf.getPageCount();
  if (pageCount === 0) throw new Error("This PDF has no pages.");
  report(id, 6, "Opening PDF…");

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pages = pdf.getPages();

  // 1. Watermark
  if (payload.watermark && payload.watermark.text.trim()) {
    const wm = payload.watermark;
    const text = wm.text.trim().slice(0, 200);
    const size = clampNumber(wm.fontSize, 6, 360, 60);
    const opacity = clampNumber(wm.opacity, 0.02, 0.9, 0.18);
    const angle = clampNumber(wm.angle, -180, 180, 45);
    const color = parseColor(wm.colorHex);
    const font = bold;
    const width = font.widthOfTextAtSize(text, size);
    const height = size * 0.72;
    const radians = (angle * Math.PI) / 180;
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const targets = pageList(wm.pages, pageCount);
    for (const pageIndex of targets) {
      const page = pages[pageIndex];
      const { width: pw, height: ph } = page.getSize();
      const drawCentered = (cx: number, cy: number) => {
        page.drawText(text, {
          x: cx - (width / 2) * cos + (height / 2) * sin,
          y: cy - (width / 2) * sin - (height / 2) * cos,
          size,
          font,
          color,
          opacity,
          rotate: degrees(angle),
        });
      };
      if (wm.tile) {
        const stepX = width * 1.6;
        const stepY = size * 5.5;
        let row = 0;
        for (let y = stepY / 2; y < ph + stepY; y += stepY) {
          const offset = row % 2 === 0 ? 0 : stepX / 2;
          for (let x = -stepX + offset; x < pw + stepX; x += stepX) drawCentered(x, y);
          row += 1;
        }
      } else {
        drawCentered(pw / 2, ph / 2);
      }
    }
    report(id, 30, "Adding watermark…");
  }

  // 2. Page numbers
  if (payload.pageNumbers && payload.pageNumbers.format.trim()) {
    const spec = payload.pageNumbers;
    const size = clampNumber(spec.fontSize, 5, 72, 11);
    const color = parseColor(spec.colorHex);
    const margin = clampNumber(spec.marginMm, 0, 60, 12) * MM_TO_PT;
    const startAt = Math.round(clampNumber(spec.startAt, 0, 100000, 1));
    const targets = pageList(spec.pages, pageCount);
    let printed = startAt;
    for (const pageIndex of targets) {
      const page = pages[pageIndex];
      const { width: pw, height: ph } = page.getSize();
      const label = spec.format
        .slice(0, 120)
        .replace(/\{n\}/gi, String(printed))
        .replace(/\{total\}/gi, String(pageCount));
      printed += 1;
      const textWidth = regular.widthOfTextAtSize(label, size);
      const textHeight = size * 0.72;
      const pos = anchorPosition(spec.anchor, pw, ph, textWidth, textHeight, margin);
      page.drawText(label, { x: pos.x, y: pos.y, size, font: regular, color });
    }
    report(id, 48, "Adding page numbers…");
  }

  // 3. Stamps (text, rectangles, images/signatures)
  const stamps: AnnotationStamp[] = payload.stamps ?? [];
  for (let index = 0; index < stamps.length; index += 1) {
    const stamp = stamps[index];
    const pageIndex = stamp.spec.page - 1;
    if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= pageCount) {
      throw new Error(`An annotation is placed on page ${stamp.spec.page}, which does not exist.`);
    }
    const page = pages[pageIndex];
    const { width: pw, height: ph } = page.getSize();

    if (stamp.kind === "text") {
      const spec = stamp.spec;
      const text = spec.text.replace(/\s+/g, " ").trim().slice(0, 500);
      if (!text) continue;
      let size = clampNumber(spec.fontSize, 5, 200, 16);
      const x = (clampNumber(spec.xPct, 0, 100, 5) / 100) * pw;
      const yTop = (clampNumber(spec.yPct, 0, 100, 5) / 100) * ph;
      const maxWidth = (clampNumber(spec.maxWidthPct, 1, 100, 90) / 100) * pw;
      let textWidth = regular.widthOfTextAtSize(text, size);
      if (textWidth > maxWidth) {
        size = Math.max(4, size * (maxWidth / textWidth));
        textWidth = regular.widthOfTextAtSize(text, size);
      }
      const drawX = Math.min(Math.max(0, x), Math.max(0, pw - textWidth));
      const drawY = Math.min(Math.max(0, ph - yTop - size), Math.max(0, ph - size));
      page.drawText(text, { x: drawX, y: drawY, size, font: regular, color: parseColor(spec.colorHex) });
    } else if (stamp.kind === "rect") {
      const spec = stamp.spec;
      const xPct = clampNumber(spec.xPct, 0, 100, 10);
      const yPct = clampNumber(spec.yPct, 0, 100, 10);
      const wPct = clampNumber(spec.wPct, 0.5, 100 - xPct, 30);
      const hPct = clampNumber(spec.hPct, 0.5, 100 - yPct, 10);
      const width = (wPct / 100) * pw;
      const height = (hPct / 100) * ph;
      const x = (xPct / 100) * pw;
      const y = ph - (yPct / 100) * ph - height;
      const strokeWidth = clampNumber(spec.strokeWidth, 0, 30, 1.5);
      const hasFill = spec.fillHex !== null && /^#[0-9a-fA-F]{6}$/.test(spec.fillHex);
      const fillOpacity = clampNumber(spec.fillOpacity, 0.02, 1, 1);
      page.drawRectangle({
        x,
        y,
        width,
        height,
        color: hasFill ? parseColor(spec.fillHex as string) : undefined,
        opacity: hasFill ? fillOpacity : undefined,
        borderColor: strokeWidth > 0 ? parseColor(spec.strokeHex) : undefined,
        borderWidth: strokeWidth > 0 ? strokeWidth : undefined,
        borderOpacity: strokeWidth > 0 ? 1 : undefined,
      });
    } else {
      const spec = stamp.spec;
      let embedded;
      try {
        const raw = new Uint8Array(spec.bytes);
        embedded = spec.kind === "png" ? await pdf.embedPng(raw) : await pdf.embedJpg(raw);
      } catch {
        throw new Error("An annotation image could not be added. Use a PNG or JPG image and try again.");
      }
      const xPct = clampNumber(spec.xPct, 0, 100, 10);
      const yPct = clampNumber(spec.yPct, 0, 100, 10);
      const maxWPct = Math.max(2, Math.min(100 - xPct, clampNumber(spec.wPct, 2, 100, 30)));
      const width = (maxWPct / 100) * pw;
      const proportionalHeight = heightFromRatio(embedded.width, embedded.height, width);
      const height = Math.min(proportionalHeight, ph - (yPct / 100) * ph);
      const finalWidth = proportionalHeight > 0 ? width * (height / proportionalHeight) : width;
      const x = (xPct / 100) * pw;
      const y = ph - (yPct / 100) * ph - height;
      page.drawImage(embedded, {
        x,
        y,
        width: finalWidth,
        height,
        opacity: clampNumber(spec.opacity, 0.05, 1, 1),
      });
    }
    report(id, 52 + Math.round(((index + 1) / Math.max(1, stamps.length)) * 34), `Adding annotation ${index + 1} of ${stamps.length}…`);
  }

  if (payload.title) pdf.setTitle(payload.title);
  report(id, 90, "Saving PDF…");
  const saved = await pdf.save();
  return { buffer: toTransferable(saved), pageCount, size: saved.byteLength };
}

function heightFromRatio(imageWidth: number, imageHeight: number, targetWidth: number): number {
  if (imageWidth <= 0 || imageHeight <= 0) return targetWidth;
  return (targetWidth * imageHeight) / imageWidth;
}

/* ───────────────────────────── Text → PDF ───────────────────────────── */

const bengaliFontCache = new Map<"regular" | "bold", ArrayBuffer>();

async function loadBengaliFont(bold: boolean): Promise<ArrayBuffer> {
  const key = bold ? "bold" : "regular";
  const cached = bengaliFontCache.get(key);
  if (cached) return cached;
  const path = bold ? "/fonts/NotoSansBengali-Bold.ttf" : "/fonts/NotoSansBengali-Regular.ttf";
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error("The Bangla font file is missing from this site. Reload the page and try again.");
  }
  const buffer = await response.arrayBuffer();
  bengaliFontCache.set(key, buffer);
  return buffer;
}

function containsBengali(text: string): boolean {
  for (const character of text) {
    const codePoint = character.codePointAt(0) ?? 0;
    if (isBengaliCodePoint(codePoint)) return true;
  }
  return false;
}

async function handleTextToPdf(id: number, payload: TextToPdfPayload): Promise<PdfExportResult> {
  const rawText = payload.text ?? "";
  if (!rawText.trim()) {
    throw new Error("Enter or paste some text before creating a PDF.");
  }

  report(id, 6, "Preparing fonts…");
  const pdf = await newPdfDocument(payload.title?.trim() || "Document");
  const needsBengali = containsBengali(rawText);

  const latinFont: PDFFont = await pdf.embedFont(
    payload.options.bold ? StandardFonts.HelveticaBold : StandardFonts.Helvetica,
  );
  const footerFont: PDFFont = await pdf.embedFont(StandardFonts.Helvetica);

  let bengaliFont: PDFFont | null = null;
  if (needsBengali) {
    report(id, 14, "Loading Bangla font…");
    const fontkitModule = await import("@pdf-lib/fontkit");
    const fontkit = (fontkitModule.default ?? fontkitModule) as Parameters<PDFDocument["registerFontkit"]>[0];
    pdf.registerFontkit(fontkit);
    const fontBytes = await loadBengaliFont(payload.options.bold);
    bengaliFont = await pdf.embedFont(fontBytes, { subset: true });
  }

  report(id, 26, "Laying out pages…");
  const measure = (text: string, script: TextScript, size: number): number => {
    if (!text) return 0;
    const font = script === "bengali" && bengaliFont ? bengaliFont : latinFont;
    try {
      return font.widthOfTextAtSize(text, size);
    } catch {
      return text.length * size * 0.55;
    }
  };

  const layout = layoutTextToPages(rawText, payload.options, measure);
  if (layout.pageCount > MAX_TEXT_PDF_PAGES) {
    throw new Error(
      `This text needs ${layout.pageCount} pages, which exceeds the ${MAX_TEXT_PDF_PAGES}-page limit. Shorten the text, use a smaller font size or split it into two PDFs.`,
    );
  }

  const textColor = rgb(0.09, 0.1, 0.11);
  const footerColor = rgb(0.42, 0.44, 0.46);
  const footerSize = Math.max(8, Math.min(10, layout.fontSize * 0.8));

  for (let pageIndex = 0; pageIndex < layout.pages.length; pageIndex += 1) {
    const page = pdf.addPage([layout.pageWidthPt, layout.pageHeightPt]);
    const lines = layout.pages[pageIndex];

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const runs = lines[lineIndex];
      if (runs.length === 0) continue;
      let cursorX = layout.marginPt;
      const baselineY = layout.pageHeightPt - layout.marginPt - layout.fontSize - lineIndex * layout.lineHeightPt;

      for (const run of runs) {
        const font = run.script === "bengali" && bengaliFont ? bengaliFont : latinFont;
        page.drawText(run.text, {
          x: cursorX,
          y: baselineY,
          size: layout.fontSize,
          font,
          color: textColor,
        });
        cursorX += measure(run.text, run.script, layout.fontSize);
      }
    }

    if (payload.options.pageNumbers) {
      const label = `Page ${pageIndex + 1} of ${layout.pageCount}`;
      const labelWidth = footerFont.widthOfTextAtSize(label, footerSize);
      page.drawText(label, {
        x: (layout.pageWidthPt - labelWidth) / 2,
        y: Math.max(10, layout.marginPt * 0.5),
        size: footerSize,
        font: footerFont,
        color: footerColor,
      });
    }

    report(
      id,
      30 + Math.round(((pageIndex + 1) / layout.pages.length) * 60),
      `Drawing page ${pageIndex + 1} of ${layout.pages.length}…`,
    );
  }

  report(id, 94, "Saving PDF…");
  const saved = await pdf.save();
  return {
    buffer: toTransferable(saved),
    pageCount: layout.pageCount,
    size: saved.byteLength,
    replacedCharacters: layout.replacedCharacters,
  };
}

/* ───────────────────────────── Message handling ───────────────────────────── */

let queue: Promise<void> = Promise.resolve();

const ERROR_FALLBACKS: Record<PdfWorkerRequest["type"], string> = {
  imagesToPdf: "The PDF could not be created. Try fewer images or a lower quality setting.",
  mergePdfs: "The PDFs could not be merged. Try removing the file that failed and adding it again.",
  idCardPdf: "The ID card PDF could not be created. Try a lower image quality or a different page size.",
  extractPages: "The pages could not be extracted. Check the page numbers and try again.",
  assemblePdf: "The edited PDF could not be saved. Try fewer pages or reload the file and try again.",
  imagePagesPdf: "The PDF could not be built from these pages. Try a lower quality setting.",
  optimizePdf: "This PDF could not be re-saved. It may be damaged or encrypted.",
  annotatePdf: "The annotations could not be added. Try removing the last change and try again.",
  textToPdf: "The PDF could not be created from this text. Try a shorter document or a different font size.",
};

async function runRequest(request: PdfWorkerRequest): Promise<PdfExportResult> {
  switch (request.type) {
    case "imagesToPdf":
      return handleImagesToPdf(request.id, request.payload);
    case "mergePdfs":
      return handleMergePdfs(request.id, request.payload);
    case "idCardPdf":
      return handleIdCardPdf(request.id, request.payload);
    case "extractPages":
      return handleExtractPages(request.id, request.payload);
    case "assemblePdf":
      return handleAssemblePdf(request.id, request.payload);
    case "imagePagesPdf":
      return handleImagePagesPdf(request.id, request.payload);
    case "optimizePdf":
      return handleOptimizePdf(request.id, request.payload);
    case "annotatePdf":
      return handleAnnotatePdf(request.id, request.payload);
    case "textToPdf":
      return handleTextToPdf(request.id, request.payload);
    default:
      throw new Error("Unknown PDF request.");
  }
}

scope.addEventListener("message", (event: MessageEvent<PdfWorkerRequest>) => {
  const request = event.data;
  if (!request || !request.id) return;

  queue = queue.then(async () => {
    try {
      const result = await runRequest(request);
      report(request.id, 100);
      const message: PdfWorkerResponse = { id: request.id, type: "done", result };
      const transfers: Transferable[] = [result.buffer];
      if (result.files) for (const file of result.files) transfers.push(file.buffer);
      scope.postMessage(message, transfers);
    } catch (error) {
      const message: PdfWorkerResponse = {
        id: request.id,
        type: "error",
        message: friendlyError(error, ERROR_FALLBACKS[request.type] ?? "The PDF could not be processed. Please try again."),
      };
      scope.postMessage(message);
    }
  });
});
