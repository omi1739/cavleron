"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, Field, IconButton, ProgressBar, Segmented, Spinner } from "@/components/ui";
import { Icon } from "@/components/icons";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { DownloadReady, DownloadReadyDialog } from "@/components/tool/download-ready";
import { InAppBrowserNotice } from "@/components/tool/in-app-browser-notice";
import { PdfPreviewDialog } from "@/components/tool/pdf-preview-dialog";
import { ScanCameraSession } from "@/components/tool/scan-camera-session";
import { autoDownloadBlob } from "@/lib/download";
import { createRelayLinks } from "@/lib/download-relay";
import { cx } from "@/lib/cx";
import { getErrorMessage } from "@/lib/errors";
import { IMAGE_LABEL, LIMITS, inspectImage, validateImageFile, type ImageKind } from "@/lib/files";
import { exportPageAsFormat } from "@/lib/image/export-page";
import { formatBytes, formatDimension, stripExtension } from "@/lib/format";
import { cancelPdfProcessing, createPdfFromImages } from "@/lib/pdf/client";
import {
  PAGE_SIZE_LABEL,
  type PdfImageQuality,
  type PdfOrientationOption,
  type PdfPageSizeOption,
} from "@/lib/pdf/types";
import { cancelScanProcessing, detectDocumentQuad, renderScanPage } from "@/lib/scanner/client";
import type { ScanAdjustments, ScanFilter } from "@/lib/scanner/enhance";
import { insetQuad, isUsableQuad, type Quad } from "@/lib/scanner/math";
import { createZipBlob, safeZipName } from "@/lib/zip";
import {
  MAX_SCAN_PAGES,
  SCAN_FILTER_OPTIONS,
  SCAN_MIN_QUAD_AREA,
  SCAN_PAGE_EDGE,
  SCAN_PREVIEW_EDGE,
  SCAN_TARGET_OPTIONS,
  type ScanTarget,
} from "@/lib/scanner/types";

const ACCEPT = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";
const DEFAULT_FILTER: Record<ScanTarget, ScanFilter> = {
  document: "auto",
  book: "cleanup",
  receipt: "highContrast",
  card: "auto",
};

interface Draft {
  file: File;
  name: string;
  kind: ImageKind;
  width: number;
  height: number;
  quad: Quad;
  detected: boolean;
  note: string | null;
  filter: ScanFilter;
  adjust: ScanAdjustments;
}

interface PageItem {
  id: string;
  name: string;
  /** Actual image kind of `blob`, so PDF export never mislabels a PNG as JPEG. */
  kind: ImageKind;
  blob: Blob;
  url: string;
  width: number;
  height: number;
  rotation: number;
  size: number;
}

interface PreviewState {
  blob: Blob;
  url: string;
  width: number;
  height: number;
}

function isCancelled(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { code?: string }).code === "cancelled");
}

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

/** `invoice-and-2-more` for multi-page documents, `invoice` for one page. */
function documentBaseName(names: string[]): string {
  const first = names[0]?.trim() || "document";
  return names.length > 1 ? `${first}-and-${names.length - 1}-more` : first;
}

function pdfFileName(names: string[]): string {
  return `${documentBaseName(names) || "scan"}.pdf`;
}

export function DocumentScannerTool() {
  const [target, setTarget] = useState<ScanTarget>("document");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState<File[]>([]);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [detecting, setDetecting] = useState(false);
  const [detectProgress, setDetectProgress] = useState(0);
  const [detectLabel, setDetectLabel] = useState<string | undefined>(undefined);

  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);

  const [adding, setAdding] = useState(false);
  const [addProgress, setAddProgress] = useState(0);

  const [pageSize, setPageSize] = useState<PdfPageSizeOption>("a4");
  const [orientation, setOrientation] = useState<PdfOrientationOption>("auto");
  const [margin, setMargin] = useState(10);
  const [quality, setQuality] = useState<PdfImageQuality>("high");
  const [exporting, setExporting] = useState(false);
  const [downloadingImages, setDownloadingImages] = useState<"jpeg" | "png" | null>(null);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportLabel, setExportLabel] = useState<string | undefined>(undefined);
  const [exportError, setExportError] = useState<string | null>(null);
  const [previewingPdf, setPreviewingPdf] = useState(false);
  const [pdfPreview, setPdfPreview] = useState<{
    blob: Blob;
    filename: string;
    pageCount: number;
    pages: Blob[];
  } | null>(null);
  const [result, setResult] = useState<{
    blob: Blob;
    url: string;
    downloadUrl?: string;
    openUrl?: string;
    pageCount: number;
    size: number;
  } | null>(null);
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

  const previewTokenRef = useRef(0);
  const previewUrlRef = useRef<string | null>(null);
  const urlsRef = useRef<Set<string>>(new Set());

  const trackUrl = (url: string) => {
    urlsRef.current.add(url);
    return url;
  };
  const releaseUrl = (url: string | null | undefined) => {
    if (!url) return;
    urlsRef.current.delete(url);
    URL.revokeObjectURL(url);
  };

  // Release every object URL when the tool unmounts.
  useEffect(
    () => () => {
      for (const url of urlsRef.current) URL.revokeObjectURL(url);
      urlsRef.current.clear();
      cancelScanProcessing();
      cancelPdfProcessing();
    },
    [],
  );

  const resetPreview = () => {
    previewTokenRef.current += 1;
    setPreviewBusy(false);
    setPreview(null);
    if (previewUrlRef.current) {
      releaseUrl(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  };

  const runDetection = async (item: Draft, mode: ScanTarget) => {
    setDetecting(true);
    setDetectProgress(0);
    setDetectLabel("Opening photo…");
    try {
      const found = await detectDocumentQuad(item.file, item.kind, mode, (value, label) => {
        setDetectProgress(value);
        if (label) setDetectLabel(label);
      });
      setDraft((current) =>
        current && current.file === item.file
          ? { ...current, quad: found.quad, detected: found.detected, note: found.warning ?? null }
          : current,
      );
    } catch (err) {
      if (!isCancelled(err)) {
        setDraft((current) =>
          current && current.file === item.file
            ? { ...current, quad: insetQuad(0), detected: false, note: null }
            : current,
        );
        setError(getErrorMessage(err, "Page edges could not be checked automatically. The whole photo will be used."));
      }
    } finally {
      setDetecting(false);
      setDetectLabel(undefined);
    }
  };

  const closeDraft = () => {
    resetPreview();
    setDraft(null);
  };

  const addFiles = (files: File[]) => {
    if (files.length === 0) return;
    setError(null);
    const room = MAX_SCAN_PAGES - pages.length;
    if (room <= 0) {
      setError(
        `One scan session holds up to ${MAX_SCAN_PAGES} pages. Create your PDF first, then start a new document for more pages.`,
      );
      return;
    }
    const accepted = files.slice(0, room);
    const skipped = files.length - accepted.length;
    setNotice(
      skipped > 0
        ? `${skipped} more ${skipped === 1 ? "photo was" : "photos were"} not added — a session holds up to ${MAX_SCAN_PAGES} pages.`
        : null,
    );
    if (draft) {
      setPending((queue) => [...queue, ...accepted]);
      return;
    }
    const [first, ...rest] = accepted;
    setPending(rest);
    void beginDraft(first, target);
  };

  /**
   * Pages that come back from the full-screen camera are already detected,
   * corrected and filtered, so they only need validating and sizing.
   */
  const addScannedPages = async (files: File[]) => {
    const room = MAX_SCAN_PAGES - pages.length;
    const accepted = files.slice(0, Math.max(0, room));
    if (accepted.length < files.length) {
      setError(
        `A scan session holds up to ${MAX_SCAN_PAGES} pages. ${files.length - accepted.length} could not be added.`,
      );
    }
    for (const file of accepted) {
      try {
        const validated = await validateImageFile(file);
        const info = await inspectImage(file, validated.kind);
        const url = trackUrl(URL.createObjectURL(file));
        setPages((list) => [
          ...list,
          {
            id: nextId("page"),
            name: stripExtension(file.name) || "scan",
            kind: validated.kind,
            blob: file,
            url,
            width: info.width,
            height: info.height,
            rotation: 0,
            size: file.size,
          },
        ]);
      } catch (err) {
        setError(getErrorMessage(err, "A scanned page could not be added."));
      }
    }
    setResult(null);
  };

  const openNextPending = () => {
    if (pending.length === 0) return false;
    const [next, ...rest] = pending;
    setPending(rest);
    void beginDraft(next, target);
    return true;
  };

  // Live preview: re-render the corrected page a moment after anything changes.
  useEffect(() => {
    if (!draft || detecting) return;
    const token = (previewTokenRef.current += 1);
    const timer = window.setTimeout(() => {
      setPreviewBusy(true);
      void (async () => {
        try {
          const page = await renderScanPage(
            draft.file,
            draft.kind,
            {
              quad: draft.quad,
              filter: draft.filter,
              adjust: draft.adjust,
              maxEdge: SCAN_PREVIEW_EDGE,
              output: { format: "jpeg", quality: 0.9 },
            },
          );
          if (previewTokenRef.current !== token) return;
          const url = URL.createObjectURL(page.blob);
          if (previewUrlRef.current) {
            releaseUrl(previewUrlRef.current);
          }
          previewUrlRef.current = url;
          setPreview({ blob: page.blob, url, width: page.width, height: page.height });
        } catch (err) {
          if (previewTokenRef.current === token && !isCancelled(err)) {
            setPreview(null);
          }
        } finally {
          if (previewTokenRef.current === token) setPreviewBusy(false);
        }
      })();
    }, 280);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, detecting]);

  const addPage = async () => {
    if (!draft || adding) return;
    // Detection always resolves to a usable quad; if anything ever went wrong
    // the whole photo is used rather than blocking the page.
    const quad = isUsableQuad(draft.quad, SCAN_MIN_QUAD_AREA[target]) ? draft.quad : insetQuad(0);
    setError(null);
    setAdding(true);
    setAddProgress(0);
    try {
      const page = await renderScanPage(
        draft.file,
        draft.kind,
        {
          quad,
          filter: draft.filter,
          adjust: draft.adjust,
          maxEdge: SCAN_PAGE_EDGE,
          output: { format: "jpeg", quality: 0.96 },
        },
        (value) => setAddProgress(value),
      );
      const url = trackUrl(URL.createObjectURL(page.blob));
      const name = stripExtension(draft.name) || "page";
      setPages((list) => [
        ...list,
        {
          id: nextId("page"),
          name,
          kind: "jpeg",
          blob: page.blob,
          url,
          width: page.width,
          height: page.height,
          rotation: 0,
          size: page.size,
        },
      ]);
      setResult(null);
      closeDraft();
      openNextPending();
    } catch (err) {
      if (!isCancelled(err)) {
        setError(getErrorMessage(err, "This page could not be scanned. Try again, or choose another photo."));
      }
    } finally {
      setAdding(false);
    }
  };

  const rotatePage = (id: string, delta: number) => {
    setPages((list) =>
      list.map((page) =>
        page.id === id ? { ...page, rotation: (((page.rotation + delta) % 360) + 360) % 360 } : page,
      ),
    );
    setResult(null);
  };

  const movePage = (id: string, delta: number) => {
    setPages((list) => {
      const index = list.findIndex((page) => page.id === id);
      const next = index + delta;
      if (index < 0 || next < 0 || next >= list.length) return list;
      const copy = [...list];
      [copy[index], copy[next]] = [copy[next], copy[index]];
      return copy;
    });
    setResult(null);
  };

  const removePage = (id: string) => {
    const doomed = pages.find((page) => page.id === id);
    if (doomed) releaseUrl(doomed.url);
    setPages((list) => list.filter((page) => page.id !== id));
    setResult(null);
  };

  const startNewDocument = () => {
    closeDraft();
    setPending([]);
    for (const page of pages) releaseUrl(page.url);
    setPages([]);
    releaseUrl(result?.url);
    setResult(null);
    setReadyDialog(null);
    setError(null);
    setNotice(null);
    setExportError(null);
    setDownloadingImages(null);
    releaseUrl(imageResult?.url);
    setImageResult(null);
  };

  const beginDraft = async (file: File, mode: ScanTarget) => {

    setError(null);
    try {
      const validated = await validateImageFile(file);
      const info = await inspectImage(file, validated.kind);
      const next: Draft = {
        file,
        name: file.name || "photo",
        kind: validated.kind,
        width: info.width,
        height: info.height,
        quad: insetQuad(0),
        detected: false,
        note: null,
        filter: DEFAULT_FILTER[mode],
        adjust: {},
      };
      resetPreview();
      setDraft(next);
      void runDetection(next, mode);
    } catch (err) {
      setError(getErrorMessage(err, "This photo could not be opened. Please try another image."));
    }
  };

  const createPdf = async () => {
    if (pages.length === 0 || exporting) return;
    setError(null);
    setExportError(null);
    setResult(null);
    setReadyDialog(null);
    setExporting(true);
    setExportProgress(0);
    setExportLabel("Preparing pages…");
    const list = pages;
    try {
      const inputs = await Promise.all(
        list.map(async (page) => ({
          id: page.id,
          bytes: await page.blob.arrayBuffer(),
          kind: page.kind,
          width: page.width,
          height: page.height,
          rotation: page.rotation,
        })),
      );
      const pdf = await createPdfFromImages(
        inputs,
        { pageSize, orientation, marginMm: margin, quality },
        (progress) => {
          setExportProgress(progress.value);
          if (progress.label) setExportLabel(progress.label);
        },
      );
      const filename = pdfFileName(list.map((page) => page.name));
      const url = trackUrl(URL.createObjectURL(pdf.blob));
      const links = await createRelayLinks(pdf.blob, filename);
      releaseUrl(result?.url);
      setResult({
        blob: pdf.blob,
        url,
        downloadUrl: links?.download,
        openUrl: links?.open,
        pageCount: pdf.pageCount,
        size: pdf.size,
      });
      setExportProgress(100);
      // Try an immediate download on browsers that allow it, and always open
      // the ready sheet so a fresh tap can save on phones that block async
      // downloads.
      autoDownloadBlob(pdf.blob, filename);
      setReadyDialog("pdf");
    } catch (err) {
      if (!isCancelled(err)) {
        const message = getErrorMessage(
          err,
          "The PDF could not be created. Try a smaller page size or a lower image quality.",
        );
        setExportError(message);
      }
    } finally {
      setExporting(false);
      setExportLabel(undefined);
    }
  };

  /** Build the same PDF and show it full-screen without auto-downloading. */
  const openPdfPreview = async () => {
    if (pages.length === 0 || previewingPdf) return;
    setExportError(null);
    setPreviewingPdf(true);
    const list = pages;
    try {
      const inputs = await Promise.all(
        list.map(async (page) => ({
          id: page.id,
          bytes: await page.blob.arrayBuffer(),
          kind: page.kind,
          width: page.width,
          height: page.height,
          rotation: page.rotation,
        })),
      );
      const pdf = await createPdfFromImages(inputs, {
        pageSize,
        orientation,
        marginMm: margin,
        quality: "original",
      });
      setPdfPreview({
        blob: pdf.blob,
        filename: pdfFileName(list.map((page) => page.name)),
        pageCount: pdf.pageCount,
        pages: list.map((page) => page.blob),
      });
    } catch (err) {
      if (!isCancelled(err)) {
        setExportError(
          getErrorMessage(err, "The PDF preview could not be built. Try a smaller page size or fewer pages."),
        );
      }
    } finally {
      setPreviewingPdf(false);
    }
  };

  /** Download every page as JPG or PNG (a ZIP when there is more than one page). */
  const downloadImages = async (format: "jpeg" | "png") => {
    if (pages.length === 0 || downloadingImages) return;
    setExportError(null);
    setReadyDialog(null);
    setDownloadingImages(format);
    const list = pages;
    try {
      const extension = format === "jpeg" ? "jpg" : "png";
      const label = format === "jpeg" ? "JPG" : "PNG";
      const base = documentBaseName(list.map((page) => page.name)) || "scan";
      let blob: Blob;
      let filename: string;
      let title: string;
      let downloadLabel: string;
      let meta: string;
      if (list.length === 1) {
        blob = await exportPageAsFormat(list[0].blob, list[0].rotation, format);
        filename = `${base}.${extension}`;
        title = `Your ${label} image is ready`;
        downloadLabel = `Download ${label}`;
        meta = formatBytes(blob.size);
      } else {
        const entries: Array<{ name: string; blob: Blob }> = [];
        for (let index = 0; index < list.length; index += 1) {
          const page = list[index];
          const pageBlob = await exportPageAsFormat(page.blob, page.rotation, format);
          entries.push({
            name: safeZipName(`${base}-page-${index + 1}.${extension}`, `page-${index + 1}.${extension}`),
            blob: pageBlob,
          });
        }
        blob = await createZipBlob(entries);
        filename = `${base}-${extension}-pages.zip`;
        title = `ZIP with ${list.length} ${label} images is ready`;
        downloadLabel = "Download ZIP";
        meta = `${list.length} pages · ${formatBytes(blob.size)}`;
      }
      const url = trackUrl(URL.createObjectURL(blob));
      const links = await createRelayLinks(blob, filename);
      releaseUrl(imageResult?.url);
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
      setExportError(
        getErrorMessage(
          err,
          `The ${format === "jpeg" ? "JPG" : "PNG"} pages could not be prepared for download. Please try again.`,
        ),
      );
    } finally {
      setDownloadingImages(null);
    }
  };

  const filterOption = SCAN_FILTER_OPTIONS.find((option) => option.id === draft?.filter);
  const targetOption = SCAN_TARGET_OPTIONS.find((option) => option.id === target);

  return (
    <div className="space-y-4">
      <InAppBrowserNotice />
      {error && (
        <Alert tone="error" title="Could not finish that">
          {error}
        </Alert>
      )}
      {notice && <Alert tone="info">{notice}</Alert>}

      {!draft && !cameraOpen && (
        <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold tracking-[-0.01em] text-ink">
                What are you scanning?
              </h2>
              <p className="mt-1 max-w-lg text-sm leading-relaxed text-ink-soft">{targetOption?.hint}</p>
            </div>
            <Segmented
              ariaLabel="Document type"
              value={target}
              onChange={(value) => setTarget(value)}
              options={SCAN_TARGET_OPTIONS.map((option) => ({ value: option.id, label: option.label }))}
            />
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <FileDropzone
              accept={ACCEPT}
              multiple
              onFiles={addFiles}
              title="Add photos of your pages"
              hint="JPG, PNG or WebP · up to 50 MB each · pick several pages at once"
              icon="upload"
            />
            <button
              type="button"
              onClick={() => setCameraOpen(true)}
              className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line-strong bg-card px-5 py-8 text-center transition-colors hover:border-brand/50 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-brand sm:py-10"
            >
              <span className="grid h-12 w-12 place-items-center rounded-xl border border-brand/20 bg-brand-soft text-brand">
                <Icon name="scan" className="h-5 w-5" />
              </span>
              <span className="text-[15px] font-semibold text-ink">Scan with camera</span>
              <span className="max-w-xs text-xs leading-relaxed text-ink-faint">
                Full screen, finds the page automatically, single or batch.
              </span>
            </button>
          </div>

          <ul className="mt-4 grid gap-2 text-sm text-ink-soft sm:grid-cols-3">
            <li className="flex items-start gap-2">
              <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
              Finds the page and straightens it automatically
            </li>
            <li className="flex items-start gap-2">
              <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
              Removes shadows, keeps it looking real
            </li>
            <li className="flex items-start gap-2">
              <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
              PDF, JPG or PNG — no watermark
            </li>
          </ul>
        </section>
      )}

      {cameraOpen && !draft && (
        <ScanCameraSession
          target={target}
          defaultFilter={DEFAULT_FILTER[target]}
          maxShots={Math.max(1, MAX_SCAN_PAGES - pages.length)}
          onDone={(files) => {
            setCameraOpen(false);
            void addScannedPages(files);
          }}
          onCancel={() => setCameraOpen(false)}
        />
      )}

      {draft && (
        <section aria-label="Review the page" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-ink" title={draft.name}>
                {draft.name}
              </p>
              <p className="mt-0.5 text-xs text-ink-faint">
                {formatDimension(draft.width, draft.height)} · {IMAGE_LABEL[draft.kind]}
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              icon="swap"
              disabled={adding || detecting}
              onClick={() => {
                closeDraft();
                setCameraOpen(false);
              }}
            >
              Change photo
            </Button>
          </div>

          <div className="mt-4">
            {detecting ? (
              <div className="space-y-2">
                <ProgressBar value={detectProgress} label={detectLabel ?? "Finding the page edges…"} />
                <Button
                  variant="secondary"
                  size="sm"
                  icon="x"
                  onClick={() => {
                    cancelScanProcessing();
                    setDetecting(false);
                  }}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-ink-faint">
                {draft.detected
                  ? "The page was found and straightened automatically. Pick a filter and add it to your document."
                  : "The whole photo was kept and cleaned up automatically. Pick a filter and add it to your document."}
              </p>
            )}
            {draft.note && !detecting && (
              <Alert tone="warning" className="mt-3">
                {draft.note}
              </Alert>
            )}
          </div>

          <div className="mt-4 grid gap-5 lg:grid-cols-2 lg:items-start">
            <div>
              <h2 className="text-[13px] font-semibold text-ink">Filter</h2>
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Scan filter">
                {SCAN_FILTER_OPTIONS.map((option) => {
                  const active = draft.filter === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDraft((current) => (current ? { ...current, filter: option.id } : current))}
                      className={cx(
                        "rounded-lg border px-3 py-1.5 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand",
                        active
                          ? "border-brand bg-brand text-white"
                          : "border-line-strong bg-card text-ink-soft hover:border-brand/40 hover:text-ink",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              {filterOption && <p className="mt-2 text-xs leading-relaxed text-ink-faint">{filterOption.hint}</p>}

              <div className="mt-5 space-y-3">
                {(
                  [
                    { key: "shadow", label: "Shadow cleanup", min: 0, max: 100 },
                    { key: "brightness", label: "Brightness", min: -60, max: 60 },
                    { key: "contrast", label: "Contrast", min: -60, max: 60 },
                    { key: "sharpen", label: "Sharpening", min: 0, max: 100 },
                  ] as const
                ).map((control) => {
                  const value = draft.adjust[control.key] ?? 0;
                  return (
                    <div key={control.key}>
                      <div className="flex items-center justify-between text-[13px]">
                        <label htmlFor={`scan-${control.key}`} className="font-semibold text-ink">
                          {control.label}
                        </label>
                        <span className="font-mono text-xs tabular-nums text-ink-soft">{value}</span>
                      </div>
                      <input
                        id={`scan-${control.key}`}
                        className="range"
                        type="range"
                        min={control.min}
                        max={control.max}
                        step={1}
                        value={value}
                        onChange={(event) => {
                          const next = Number(event.target.value);
                          setDraft((current) =>
                            current ? { ...current, adjust: { ...current.adjust, [control.key]: next } } : current,
                          );
                        }}
                      />
                    </div>
                  );
                })}
                <button
                  type="button"
                  className="text-xs font-semibold text-brand underline decoration-brand/30 underline-offset-2"
                  onClick={() => setDraft((current) => (current ? { ...current, adjust: {} } : current))}
                >
                  Reset adjustments
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[13px] font-semibold text-ink">Corrected preview</h2>
                <span className="inline-flex items-center gap-1.5 text-xs tabular-nums text-ink-faint">
                  {previewBusy && <Spinner className="h-3.5 w-3.5" />}
                  {preview ? `${preview.width} × ${preview.height} px` : ""}
                </span>
              </div>
              <div className="mt-2 flex min-h-[180px] items-center justify-center rounded-xl border border-line bg-paper-deep/40 p-3">
                {preview ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={preview.url}
                    alt="Preview of the corrected and enhanced page"
                    className="h-auto max-h-[360px] w-auto max-w-full rounded-lg shadow-card"
                  />
                ) : (
                  <p className="text-xs text-ink-faint">
                    {previewBusy ? "Rendering the corrected page…" : "The corrected page will appear here."}
                  </p>
                )}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                The preview is scaled for speed. The page you add keeps your full photo resolution (up to{" "}
                {SCAN_PAGE_EDGE.toLocaleString()} px on the longest side).
              </p>

              <div className="mt-5 border-t border-line pt-4">
                {adding ? (
                  <div className="space-y-2.5">
                    <ProgressBar value={addProgress} label="Adding the page…" />
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="x"
                      onClick={() => {
                        cancelScanProcessing();
                        setAdding(false);
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button size="lg" icon="plus" onClick={() => void addPage()} disabled={detecting}>
                      {pages.length === 0 ? "Add page to document" : `Add page ${pages.length + 1}`}
                    </Button>
                    <Button
                      variant="ghost"
                      icon="scan"
                      disabled={detecting}
                      onClick={() => {
                        closeDraft();
                        setCameraOpen(true);
                      }}
                    >
                      Retake
                    </Button>
                    <Button
                      variant="ghost"
                      icon="x"
                      disabled={detecting}
                      onClick={() => {
                        closeDraft();
                        openNextPending();
                      }}
                    >
                      Skip photo
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}
      {pages.length > 0 && (
        <section aria-label="Scanned pages" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold tracking-[-0.01em] text-ink">
                {pages.length} {pages.length === 1 ? "page" : "pages"} scanned
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                Rotate, reorder or remove pages before you export. Pages stay on this device.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon="plus"
                disabled={Boolean(draft) || pages.length >= MAX_SCAN_PAGES}
                onClick={() => setCameraOpen(true)}
              >
                Add another page
              </Button>
              <Button variant="ghost" size="sm" icon="trash" onClick={startNewDocument}>
                Start new document
              </Button>
            </div>
          </div>

          <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pages.map((page, index) => (
              <li key={page.id} className="rounded-2xl border border-line bg-paper p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                    Page {index + 1}
                  </span>
                  <span className="text-[11px] text-ink-faint tabular-nums">{formatBytes(page.size)}</span>
                </div>
                <div className="mt-2 grid h-40 place-items-center overflow-hidden rounded-xl border border-line bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={page.url}
                    alt={`Scanned page ${index + 1}`}
                    className="max-h-full max-w-full object-contain"
                    style={{ transform: `rotate(${page.rotation}deg)` }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-ink-faint tabular-nums">
                  {page.width} × {page.height} px · {page.rotation}°
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <IconButton
                    icon="rotateLeft"
                    label={`Rotate page ${index + 1} left`}
                    size="sm"
                    onClick={() => rotatePage(page.id, -90)}
                  />
                  <IconButton
                    icon="rotateRight"
                    label={`Rotate page ${index + 1} right`}
                    size="sm"
                    onClick={() => rotatePage(page.id, 90)}
                  />
                  <IconButton
                    icon="arrowUp"
                    label={`Move page ${index + 1} earlier`}
                    size="sm"
                    disabled={index === 0}
                    onClick={() => movePage(page.id, -1)}
                  />
                  <IconButton
                    icon="arrowDown"
                    label={`Move page ${index + 1} later`}
                    size="sm"
                    disabled={index === pages.length - 1}
                    onClick={() => movePage(page.id, 1)}
                  />
                  <IconButton
                    icon="trash"
                    label={`Delete page ${index + 1}`}
                    size="sm"
                    onClick={() => removePage(page.id)}
                  />
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {pages.length > 0 && (
        <section aria-label="Export" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
          <h2 className="font-display text-xl font-semibold tracking-[-0.01em] text-ink">Export your document</h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-faint">
            The PDF is built in your browser from the pages above — nothing is uploaded. Choose a page size, then
            create and download the file.
          </p>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Page size" htmlFor="scan-page-size">
              <select
                id="scan-page-size"
                className="input-base"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(event.target.value as PdfPageSizeOption);
                  setResult(null);
                }}
              >
                {(Object.keys(PAGE_SIZE_LABEL) as PdfPageSizeOption[]).map((option) => (
                  <option key={option} value={option}>
                    {PAGE_SIZE_LABEL[option]}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Orientation">
              <Segmented
                ariaLabel="Page orientation"
                size="sm"
                value={orientation}
                onChange={(value) => {
                  setOrientation(value);
                  setResult(null);
                }}
                options={[
                  { value: "auto", label: "Auto" },
                  { value: "portrait", label: "Portrait" },
                  { value: "landscape", label: "Landscape" },
                ]}
              />
            </Field>

            <Field label="Margin" htmlFor="scan-margin" hint="White space around the page, in millimetres.">
              <input
                id="scan-margin"
                className="input-base"
                type="number"
                min={0}
                max={40}
                step={1}
                value={margin}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setMargin(Number.isFinite(next) ? Math.min(40, Math.max(0, next)) : 0);
                  setResult(null);
                }}
              />
            </Field>

            <Field label="Image quality">
              <Segmented
                ariaLabel="Image quality"
                size="sm"
                value={quality}
                onChange={(value) => {
                  setQuality(value);
                  setResult(null);
                }}
                options={[
                  { value: "original", label: "Original" },
                  { value: "high", label: "High" },
                  { value: "medium", label: "Medium" },
                  { value: "low", label: "Low" },
                ]}
              />
            </Field>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
            {exporting ? (
              <div className="w-full max-w-md space-y-2.5">
                <ProgressBar value={exportProgress} label={exportLabel ?? "Building the PDF…"} />
                <Button
                  variant="secondary"
                  size="sm"
                  icon="x"
                  onClick={() => {
                    cancelPdfProcessing();
                    setExporting(false);
                  }}
                >
                  Cancel
                </Button>
              </div>
            ) : (
              <>
                <Button size="lg" icon="download" onClick={() => void createPdf()}>
                  Download as PDF
                </Button>
                <Button
                  variant="secondary"
                  icon="image"
                  disabled={downloadingImages !== null}
                  onClick={() => void downloadImages("jpeg")}
                >
                  {downloadingImages === "jpeg" ? "Preparing JPG…" : "Download as JPG"}
                </Button>
                <Button
                  variant="secondary"
                  icon="image"
                  disabled={downloadingImages !== null}
                  onClick={() => void downloadImages("png")}
                >
                  {downloadingImages === "png" ? "Preparing PNG…" : "Download as PNG"}
                </Button>
                <Button
                  variant="secondary"
                  icon="eye"
                  disabled={previewingPdf}
                  onClick={() => void openPdfPreview()}
                >
                  {previewingPdf ? "Preparing preview…" : "Preview PDF"}
                </Button>
              </>
            )}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
            JPG and PNG downloads save one page as a single image; multiple pages are bundled into one ZIP.
          </p>

          {exportError && (
            <p
              role="alert"
              className="mt-3 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-xs leading-relaxed text-danger"
            >
              {exportError}
            </p>
          )}

          {result && readyDialog !== "pdf" && (
            <DownloadReady
              url={result.url}
              downloadUrl={result.downloadUrl}
              openUrl={result.openUrl}
              blob={result.blob}
              filename={pdfFileName(pages.map((page) => page.name))}
              title="Your PDF is ready"
              downloadLabel="Download PDF"
              meta={`${result.pageCount} ${result.pageCount === 1 ? "page" : "pages"} · ${formatBytes(result.size)}`}
              showOpen
            />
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
      )}

      {result && readyDialog === "pdf" && (
        <DownloadReadyDialog
          url={result.url}
          downloadUrl={result.downloadUrl}
          openUrl={result.openUrl}
          blob={result.blob}
          filename={pdfFileName(pages.map((page) => page.name))}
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

      {pdfPreview && (
        <PdfPreviewDialog
          pdfBlob={pdfPreview.blob}
          filename={pdfPreview.filename}
          pageCount={pdfPreview.pageCount}
          pages={pdfPreview.pages}
          onClose={() => setPdfPreview(null)}
        />
      )}
    </div>
  );
}





