"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button, IconButton, ProgressBar, Segmented, Alert } from "@/components/ui";
import { Icon } from "@/components/icons";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { DownloadReady, DownloadReadyDialog } from "@/components/tool/download-ready";
import { InAppBrowserNotice } from "@/components/tool/in-app-browser-notice";
import { ScanCameraSession } from "@/components/tool/scan-camera-session";
import { autoDownloadBlob } from "@/lib/download";
import { createRelayLinks } from "@/lib/download-relay";
import { getErrorMessage } from "@/lib/errors";
import { IMAGE_LABEL, LIMITS, inspectImage, validateImageFile, type ImageKind } from "@/lib/files";
import { normalizeAngle } from "@/lib/image/math";
import { exportPageAsFormat } from "@/lib/image/export-page";
import { cancelPdfProcessing, createPdfFromImages } from "@/lib/pdf/client";
import {
  PAGE_SIZE_LABEL,
  type ImagesToPdfInput,
  type PdfImageQuality,
  type PdfOrientationOption,
  type PdfPageSizeOption,
} from "@/lib/pdf/types";
import { formatBytes, stripExtension } from "@/lib/format";
import { useObjectUrl } from "@/lib/hooks/use-object-url";
import { createZipBlob, safeZipName } from "@/lib/zip";

const ACCEPT = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";

type MarginChoice = "none" | "small" | "medium" | "large";

const MARGIN_MM: Record<MarginChoice, number> = { none: 0, small: 8, medium: 14, large: 20 };

const QUALITY_HINT: Record<PdfImageQuality, string> = {
  original: "No re-compression. Largest file.",
  high: "Up to 2400 px, saved as JPG. Best for printing.",
  medium: "Up to 1600 px, saved as JPG. Good for sharing.",
  low: "Up to 1100 px, saved as JPG. Smallest file.",
};

interface SourceItem {
  id: string;
  file: File;
  kind: ImageKind;
  name: string;
  size: number;
  width: number;
  height: number;
  rotation: number;
}

interface ExportResult {
  blob: Blob;
  filename: string;
  downloadUrl?: string;
  openUrl?: string;
  pageCount: number;
  size: number;
  signature: string;
}

let idCounter = 0;
const nextId = () => `pdf-img-${(idCounter += 1)}-${Date.now().toString(36)}`;

function ImageCard({
  item,
  index,
  total,
  busy,
  onMove,
  onRotate,
  onRemove,
}: {
  item: SourceItem;
  index: number;
  total: number;
  busy: boolean;
  onMove: (direction: -1 | 1) => void;
  onRotate: (delta: number) => void;
  onRemove: () => void;
}) {
  const url = useObjectUrl(item.file);
  const swapped = item.rotation % 180 !== 0;

  return (
    <article className="rounded-2xl border border-line bg-card p-3 shadow-card">
      <div className="relative flex h-36 items-center justify-center overflow-hidden rounded-xl border border-line bg-paper-deep/50 p-2">
        {url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt={`Page ${index + 1}: ${item.name}`}
            className="max-h-28 max-w-full rounded object-contain shadow-sm"
            style={{ transform: `rotate(${item.rotation}deg)` }}
          />
        )}
        <span className="absolute left-2 top-2 rounded-md bg-ink/85 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">
          {index + 1}
        </span>
        {item.rotation !== 0 && (
          <span className="absolute right-2 top-2 rounded-md bg-card/95 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-soft shadow-sm">
            {item.rotation}°
          </span>
        )}
      </div>

      <p className="mt-2 truncate text-xs font-bold text-ink" title={item.name}>
        {item.name}
      </p>
      <p className="mt-0.5 text-[11px] text-ink-faint">
        {item.width} × {item.height} px · {IMAGE_LABEL[item.kind]} · {formatBytes(item.size)}
        {swapped ? " · rotated" : ""}
      </p>

      <div className="mt-2.5 flex items-center justify-between gap-1">
        <div className="flex items-center gap-1">
          <IconButton
            icon="arrowUp"
            label={`Move page ${index + 1} earlier`}
            variant="secondary"
            size="xs"
            onClick={() => onMove(-1)}
            disabled={busy || index === 0}
          />
          <IconButton
            icon="arrowDown"
            label={`Move page ${index + 1} later`}
            variant="secondary"
            size="xs"
            onClick={() => onMove(1)}
            disabled={busy || index === total - 1}
          />
        </div>
        <div className="flex items-center gap-1">
          <IconButton
            icon="rotateLeft"
            label={`Rotate page ${index + 1} left`}
            variant="secondary"
            size="xs"
            onClick={() => onRotate(-90)}
            disabled={busy}
          />
          <IconButton
            icon="rotateRight"
            label={`Rotate page ${index + 1} right`}
            variant="secondary"
            size="xs"
            onClick={() => onRotate(90)}
            disabled={busy}
          />
          <IconButton
            icon="trash"
            label={`Remove page ${index + 1}`}
            variant="ghost"
            size="xs"
            onClick={onRemove}
            disabled={busy}
          />
        </div>
      </div>
    </article>
  );
}

export function ImagesToPdfTool() {
  const [items, setItems] = useState<SourceItem[]>([]);
  const [issues, setIssues] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  const [pageSize, setPageSize] = useState<PdfPageSizeOption>("a4");
  const [orientation, setOrientation] = useState<PdfOrientationOption>("auto");
  const [margin, setMargin] = useState<MarginChoice>("small");
  const [quality, setQuality] = useState<PdfImageQuality>("high");

  const [running, setRunning] = useState(false);
  const [downloadingImages, setDownloadingImages] = useState<"jpeg" | "png" | null>(null);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [result, setResult] = useState<ExportResult | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  /** Which finished file the full-screen "ready" dialog is showing. */
  const [readyDialog, setReadyDialog] = useState<"pdf" | "image" | null>(null);
  const [imageResult, setImageResult] = useState<{
    blob: Blob;
    url: string;
    downloadUrl?: string;
    openUrl?: string;
    filename: string;
    title: string;
    downloadLabel: string;
    meta: string;
  } | null>(null);
  const cancelRef = useRef(false);

  useEffect(() => {
    if (!result) {
      setResultUrl(null);
      return;
    }
    const url = URL.createObjectURL(result.blob);
    setResultUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  useEffect(() => () => {
    if (imageResult?.url) URL.revokeObjectURL(imageResult.url);
  }, [imageResult]);

  const signature = useMemo(
    () =>
      JSON.stringify({
        pageSize,
        orientation,
        margin,
        quality,
        items: items.map((item) => `${item.id}:${item.rotation}`),
      }),
    [pageSize, orientation, margin, quality, items],
  );

  const resultOutdated = result !== null && result.signature !== signature;

  const addFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setAdding(true);
    setIssues([]);
    const newIssues: string[] = [];
    const room = LIMITS.MAX_IMAGES_TO_PDF - items.length;
    let accepted = files;
    if (files.length > room) {
      newIssues.push(
        `A PDF can hold up to ${LIMITS.MAX_IMAGES_TO_PDF} images. ${Math.max(room, 0)} of ${files.length} selected files were added.`,
      );
      accepted = files.slice(0, Math.max(room, 0));
    }

    for (const file of accepted) {
      try {
        const validated = await validateImageFile(file);
        const info = await inspectImage(file, validated.kind);
        setItems((current) => [
          ...current,
          {
            id: nextId(),
            file,
            kind: validated.kind,
            name: file.name,
            size: file.size,
            width: info.width,
            height: info.height,
            rotation: 0,
          },
        ]);
      } catch (err) {
        newIssues.push(getErrorMessage(err, `“${file.name}” could not be added.`));
      }
    }

    if (newIssues.length > 0) setIssues(newIssues);
    setAdding(false);
  };

  const moveItem = (index: number, direction: -1 | 1) => {
    setItems((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const rotateItem = (id: string, delta: number) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, rotation: normalizeAngle(item.rotation + delta) } : item)),
    );
  };

  const removeItem = (id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
  };

  const resetRotations = () => {
    setItems((current) => current.map((item) => ({ ...item, rotation: 0 })));
  };

  const clearAll = () => {
    cancelRef.current = true;
    cancelPdfProcessing();
    setRunning(false);
    setDownloadingImages(null);
    setItems([]);
    setIssues([]);
    setResult(null);
    setReadyDialog(null);
    setError(null);
  };

  const handleCreate = async () => {
    if (items.length === 0 || running) return;
    setError(null);
    setResult(null);
    setReadyDialog(null);
    cancelRef.current = false;
    setRunning(true);
    setProgress(0);
    setProgressLabel("Reading images…");
    const signatureAtStart = signature;
    const filename = items.length === 1 ? "image-to-pdf.pdf" : "images-to-pdf.pdf";

    try {
      const inputs: ImagesToPdfInput[] = [];
      for (let index = 0; index < items.length; index += 1) {
        if (cancelRef.current) return;
        const item = items[index];
        setProgressLabel(`Reading image ${index + 1} of ${items.length}…`);
        setProgress(Math.round(((index + 1) / items.length) * 8));
        const bytes = await item.file.arrayBuffer();
        if (cancelRef.current) return;
        inputs.push({
          id: item.id,
          bytes,
          kind: item.kind,
          width: item.width,
          height: item.height,
          rotation: item.rotation,
        });
      }

      const exported = await createPdfFromImages(
        inputs,
        { pageSize, orientation, marginMm: MARGIN_MM[margin], quality },
        ({ value, label }) => {
          setProgress(value);
          if (label) setProgressLabel(label);
        },
      );
      const links = await createRelayLinks(exported.blob, filename);
      if (cancelRef.current) return;
      setResult({
        blob: exported.blob,
        filename,
        downloadUrl: links?.download,
        openUrl: links?.open,
        pageCount: exported.pageCount,
        size: exported.size,
        signature: signatureAtStart,
      });
      // Try an immediate download on browsers that allow it, and always open
      // the ready sheet so a fresh tap can save on phones that block async
      // downloads.
      autoDownloadBlob(exported.blob, filename);
      setReadyDialog("pdf");
    } catch (err) {
      const cancelled = err instanceof Error && (err as { code?: string }).code === "cancelled";
      if (!cancelled && !cancelRef.current) {
        setError(getErrorMessage(err, "The PDF could not be created. Try fewer images or a lower quality setting."));
      }
    } finally {
      setRunning(false);
    }
  };

  const handleCancel = () => {
    cancelRef.current = true;
    cancelPdfProcessing();
    setRunning(false);
  };

  /** Download every image as JPG or PNG (a ZIP when more than one image). */
  const downloadImages = async (format: "jpeg" | "png") => {
    if (items.length === 0 || downloadingImages || running) return;
    setError(null);
    setReadyDialog(null);
    setDownloadingImages(format);
    const list = items;
    try {
      const extension = format === "jpeg" ? "jpg" : "png";
      const label = format === "jpeg" ? "JPG" : "PNG";
      let blob: Blob;
      let filename: string;
      let title: string;
      let downloadLabel: string;
      let meta: string;
      if (list.length === 1) {
        const item = list[0];
        blob = await exportPageAsFormat(item.file, item.rotation, format);
        filename = `${stripExtension(item.name) || "image"}.${extension}`;
        title = `Your ${label} image is ready`;
        downloadLabel = `Download ${label}`;
        meta = formatBytes(blob.size);
      } else {
        const entries: Array<{ name: string; blob: Blob }> = [];
        for (let index = 0; index < list.length; index += 1) {
          const item = list[index];
          const pageBlob = await exportPageAsFormat(item.file, item.rotation, format);
          const itemBase = stripExtension(item.name) || `page-${index + 1}`;
          entries.push({
            name: safeZipName(
              `${String(index + 1).padStart(2, "0")}-${itemBase}.${extension}`,
              `page-${index + 1}.${extension}`,
            ),
            blob: pageBlob,
          });
        }
        blob = await createZipBlob(entries);
        filename = `images-to-pdf-${extension}-pages.zip`;
        title = `ZIP with ${list.length} ${label} images is ready`;
        downloadLabel = "Download ZIP";
        meta = `${list.length} pages · ${formatBytes(blob.size)}`;
      }
      const url = URL.createObjectURL(blob);
      const links = await createRelayLinks(blob, filename);
      setImageResult({
        blob,
        url,
        downloadUrl: links?.download,
        openUrl: links?.open,
        filename,
        title,
        downloadLabel,
        meta,
      });
      autoDownloadBlob(blob, filename);
      setReadyDialog("image");
    } catch (err) {
      setError(
        getErrorMessage(
          err,
          `The ${format === "jpeg" ? "JPG" : "PNG"} images could not be prepared for download. Please try again.`,
        ),
      );
    } finally {
      setDownloadingImages(null);
    }
  };

  return (
    <div className="space-y-4">
      <InAppBrowserNotice />
      {issues.length > 0 && (
        <Alert
          tone="warning"
          title="Some files were not added"
          action={
            <button
              type="button"
              onClick={() => setIssues([])}
              className="text-xs font-semibold underline underline-offset-2"
            >
              Dismiss
            </button>
          }
        >
          <ul className="list-disc space-y-1 pl-4">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </Alert>
      )}

      {items.length === 0 ? (
        <div className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setScanning(true)}
              disabled={adding}
              className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand/40 bg-brand-soft/40 px-5 py-8 text-center transition-colors hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-brand disabled:pointer-events-none disabled:opacity-60 sm:py-10"
            >
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-brand text-white">
                <Icon name="scan" className="h-5 w-5" />
              </span>
              <span className="text-[15px] font-semibold text-ink">Scan with camera</span>
              <span className="max-w-xs text-xs leading-relaxed text-ink-soft">
                Full-screen camera — one page, a batch, or hands-free Auto.
              </span>
            </button>
            <FileDropzone
              accept={ACCEPT}
              multiple
              onFiles={(files) => void addFiles(files)}
              title={adding ? "Checking images…" : "Drop images here, or tap to choose them"}
              hint="JPG, PNG or WebP · up to 50 MB each · up to 50 images in one PDF"
              icon="imageToPdf"
              disabled={adding}
            />
          </div>
          <ul className="mt-4 grid gap-2 text-sm text-ink-soft sm:grid-cols-3">
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Reorder, rotate or remove pages before export
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> A4, US Letter, A3 or each image&rsquo;s own size
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Margins and image quality under your control
            </li>
          </ul>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
          {/* Settings + export */}
          <section
            aria-label="PDF settings"
            className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5 lg:sticky lg:top-20"
          >
            <h2 className="font-display text-xl font-semibold text-ink">PDF settings</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-faint">
              {items.length} image{items.length === 1 ? "" : "s"} → {items.length} page{items.length === 1 ? "" : "s"}
            </p>

            <div className="mt-4">
              <h3 className="mb-1.5 text-[13px] font-semibold text-ink">Page size</h3>
              <Segmented
                ariaLabel="PDF page size"
                size="sm"
                value={pageSize}
                onChange={(value) => setPageSize(value)}
                options={[
                  { value: "a4", label: "A4" },
                  { value: "letter", label: "Letter" },
                  { value: "a3", label: "A3" },
                  { value: "original", label: "Original" },
                ]}
              />
              <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                {pageSize === "original"
                  ? "Matches each image at 96 DPI."
                  : `${PAGE_SIZE_LABEL[pageSize]}, image centred inside the margins.`}
              </p>
            </div>

            <div className="mt-4">
              <h3 className="mb-1.5 text-[13px] font-semibold text-ink">Orientation</h3>
              <Segmented
                ariaLabel="Page orientation"
                size="sm"
                value={orientation}
                onChange={(value) => setOrientation(value)}
                options={[
                  { value: "auto", label: "Auto" },
                  { value: "portrait", label: "Portrait" },
                  { value: "landscape", label: "Landscape" },
                ]}
              />
              <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                {orientation === "auto"
                  ? "Portrait for tall images, landscape for wide ones."
                  : `Every page is ${orientation}.`}
              </p>
            </div>

            <div className="mt-4">
              <h3 className="mb-1.5 text-[13px] font-semibold text-ink">Margins</h3>
              <Segmented
                ariaLabel="Page margins"
                size="sm"
                value={margin}
                onChange={(value) => setMargin(value)}
                options={[
                  { value: "none", label: "None" },
                  { value: "small", label: "Small" },
                  { value: "medium", label: "Medium" },
                  { value: "large", label: "Large" },
                ]}
              />
              <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                {margin === "none" ? "No white space." : `${MARGIN_MM[margin]} mm on every side.`}
              </p>
            </div>

            <div className="mt-4">
              <h3 className="mb-1.5 text-[13px] font-semibold text-ink">Image quality</h3>
              <Segmented
                ariaLabel="Image quality"
                size="sm"
                value={quality}
                onChange={(value) => setQuality(value)}
                options={[
                  { value: "original", label: "Original" },
                  { value: "high", label: "High" },
                  { value: "medium", label: "Med" },
                  { value: "low", label: "Low" },
                ]}
              />
              <p className="mt-2 text-xs leading-relaxed text-ink-faint">{QUALITY_HINT[quality]}</p>
              {quality !== "original" && (
                <p className="mt-1 text-xs leading-relaxed text-accent-deep">
                  Saved as JPG, so transparent areas become white.
                </p>
              )}
            </div>

            <div className="mt-5 border-t border-line pt-4">
              {error && (
                <Alert tone="error" title="Could not finish the download" className="mb-3">
                  {error}
                </Alert>
              )}
              {running ? (
                <div className="space-y-2.5">
                  <ProgressBar value={progress} label={progressLabel || "Building PDF…"} />
                  <Button variant="secondary" size="sm" icon="x" onClick={handleCancel}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  <Button
                    className="w-full"
                    size="lg"
                    icon="download"
                    onClick={() => void handleCreate()}
                    disabled={items.length === 0 || downloadingImages !== null}
                  >
                    Download as PDF
                  </Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="secondary"
                      icon="image"
                      className="w-full"
                      onClick={() => void downloadImages("jpeg")}
                      disabled={items.length === 0 || downloadingImages !== null}
                    >
                      {downloadingImages === "jpeg" ? "Preparing JPG…" : "Download as JPG"}
                    </Button>
                    <Button
                      variant="secondary"
                      icon="image"
                      className="w-full"
                      onClick={() => void downloadImages("png")}
                      disabled={items.length === 0 || downloadingImages !== null}
                    >
                      {downloadingImages === "png" ? "Preparing PNG…" : "Download as PNG"}
                    </Button>
                  </div>
                  <Button className="w-full" variant="ghost" icon="x" onClick={clearAll}>
                    Clear all
                  </Button>
                  <p className="text-[11px] leading-relaxed text-ink-faint">
                    One image downloads as a single JPG/PNG; multiple images are bundled into one ZIP.
                  </p>
                </div>
              )}
            </div>

            {result && (
              <div className="mt-4">
                {resultOutdated && (
                  <p className="mb-2 rounded-xl border border-accent/40 bg-accent-soft px-3 py-2 text-xs font-medium leading-relaxed text-accent-deep">
                    Pages changed — download the PDF again to include your changes.
                  </p>
                )}
                {resultUrl && readyDialog !== "pdf" && (
                  <DownloadReady
                    url={resultUrl}
                    downloadUrl={result.downloadUrl}
                    openUrl={result.openUrl}
                    blob={result.blob}
                    filename={result.filename}
                    title="Your PDF is ready"
                    downloadLabel="Download PDF"
                    meta={`${result.pageCount} ${result.pageCount === 1 ? "page" : "pages"} · ${formatBytes(result.size)}`}
                    showOpen
                  />
                )}
              </div>
            )}

            {imageResult && readyDialog !== "image" && (
              <DownloadReady
                url={imageResult.url}
                downloadUrl={imageResult.downloadUrl}
                openUrl={imageResult.openUrl}
                blob={imageResult.blob}
                filename={imageResult.filename}
                title={imageResult.title}
                downloadLabel={imageResult.downloadLabel}
                meta={imageResult.meta}
                showOpen
              />
            )}
          </section>

          {/* Page list */}
          <section aria-label="Images in this PDF" className="space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
              <div className="min-w-0 flex-1">
                <FileDropzone
                  accept={ACCEPT}
                  multiple
                  compact
                  onFiles={(files) => void addFiles(files)}
                  title={adding ? "Checking images…" : "Add more images"}
                  hint={`Up to ${LIMITS.MAX_IMAGES_TO_PDF} images per PDF · JPG, PNG or WebP · 50 MB each`}
                  icon="plus"
                  disabled={adding || running}
                />
              </div>
              <Button
                variant="secondary"
                icon="scan"
                className="sm:self-center"
                onClick={() => setScanning(true)}
                disabled={adding || running}
              >
                Scan with camera
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-ink">
                Pages in your PDF <span className="font-medium text-ink-faint">({items.length})</span>
              </h2>
              <button
                type="button"
                onClick={resetRotations}
                disabled={running || items.every((item) => item.rotation === 0)}
                className="text-xs font-semibold text-brand underline decoration-brand/30 underline-offset-2 disabled:text-ink-faint disabled:no-underline"
              >
                Reset all rotations
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
              {items.map((item, index) => (
                <ImageCard
                  key={item.id}
                  item={item}
                  index={index}
                  total={items.length}
                  busy={running}
                  onMove={(direction) => moveItem(index, direction)}
                  onRotate={(delta) => rotateItem(item.id, delta)}
                  onRemove={() => removeItem(item.id)}
                />
              ))}
            </div>

            <p className="text-xs leading-relaxed text-ink-faint">
              One image per page. Arrows reorder, circular arrows rotate, the bin removes. Everything runs on this
              device.
            </p>
          </section>
        </div>
      )}

      {result && resultUrl && readyDialog === "pdf" && (
        <DownloadReadyDialog
          url={resultUrl}
          downloadUrl={result.downloadUrl}
          openUrl={result.openUrl}
          blob={result.blob}
          filename={result.filename}
          title="Your PDF is ready"
          downloadLabel="Download PDF"
          meta={`${result.pageCount} ${result.pageCount === 1 ? "page" : "pages"} · ${formatBytes(result.size)}`}
          showOpen
          onClose={() => setReadyDialog(null)}
        />
      )}

      {imageResult && readyDialog === "image" && (
        <DownloadReadyDialog
          url={imageResult.url}
          downloadUrl={imageResult.downloadUrl}
          openUrl={imageResult.openUrl}
          blob={imageResult.blob}
          filename={imageResult.filename}
          title={imageResult.title}
          downloadLabel={imageResult.downloadLabel}
          meta={imageResult.meta}
          showOpen
          onClose={() => setReadyDialog(null)}
        />
      )}

      {scanning && (
        <ScanCameraSession
          onDone={(files) => {
            setScanning(false);
            void addFiles(files);
          }}
          onCancel={() => setScanning(false)}
        />
      )}
    </div>
  );
}
