/// <reference lib="webworker" />
/**
 * PDF worker: builds PDFs with pdf-lib without blocking the interface.
 *
 * - imagesToPdf: lays images out on pages (A4 / Letter / A3 / image-sized),
 *   re-encodes through OffscreenCanvas when rotation or compression is needed.
 * - mergePdfs: copies the chosen pages, in the chosen order and rotation,
 *   from several PDFs into one document.
 */
import { PDFDocument, degrees, type PDFPage } from "pdf-lib";
import { IMAGE_MIME, type ImageKind } from "../lib/files";
import type {
  IdCardPdfPayload,
  IdCardSide,
  ImagesToPdfPayload,
  MergePdfsPayload,
  PdfExportResult,
  PdfImageQuality,
  PdfWorkerRequest,
  PdfWorkerResponse,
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
  original: 0.92,
  high: 0.86,
  medium: 0.78,
  low: 0.68,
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
    const needsReencode = rotation !== 0 || quality !== "original" || image.kind === "webp";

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
    const needsReencode = rotation !== 0 || options.quality !== "original" || side.kind === "webp";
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

/* ───────────────────────────── Message handling ───────────────────────────── */

let queue: Promise<void> = Promise.resolve();

scope.addEventListener("message", (event: MessageEvent<PdfWorkerRequest>) => {
  const request = event.data;
  if (!request || !request.id) return;

  queue = queue.then(async () => {
    try {
      const result =
        request.type === "imagesToPdf"
          ? await handleImagesToPdf(request.id, request.payload)
          : request.type === "mergePdfs"
            ? await handleMergePdfs(request.id, request.payload)
            : await handleIdCardPdf(request.id, request.payload);

      report(request.id, 100);
      const message: PdfWorkerResponse = { id: request.id, type: "done", result };
      scope.postMessage(message, [result.buffer]);
    } catch (error) {
      const message: PdfWorkerResponse = {
        id: request.id,
        type: "error",
        message: friendlyError(
          error,
          request.type === "imagesToPdf"
            ? "The PDF could not be created. Try fewer images or a lower quality setting."
            : request.type === "idCardPdf"
              ? "The ID card PDF could not be created. Try a lower image quality or a different page size."
              : "The PDFs could not be merged. Try removing the file that failed and adding it again.",
        ),
      };
      scope.postMessage(message);
    }
  });
});
