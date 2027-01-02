"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Field, ProgressBar, Segmented, Spinner } from "@/components/ui";
import { Icon } from "@/components/icons";
import { CameraCapture } from "@/components/tool/camera-capture";
import { DownloadReady, DownloadReadyDialog } from "@/components/tool/download-ready";
import { InAppBrowserNotice } from "@/components/tool/in-app-browser-notice";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { autoDownloadBlob } from "@/lib/download";
import { createRelayLinks } from "@/lib/download-relay";
import { getErrorMessage } from "@/lib/errors";
import { IMAGE_LABEL, inspectImage, validateImageFile, type ImageKind } from "@/lib/files";
import { formatBytes } from "@/lib/format";
import { cancelPdfProcessing, createIdCardPdf } from "@/lib/pdf/client";
import type { IdCardLayout, PdfImageQuality } from "@/lib/pdf/types";
import { cancelScanProcessing, detectDocumentQuad, renderScanPage } from "@/lib/scanner/client";
import type { ScanFilter } from "@/lib/scanner/enhance";
import { insetQuad, isUsableQuad, type Quad } from "@/lib/scanner/math";
import { SCAN_FILTER_OPTIONS } from "@/lib/scanner/types";

const ACCEPT = "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";
const SIDE_EXPORT_EDGE = 2000;

type SideKey = "front" | "back";

interface SidePreview {
  url: string;
  blob: Blob;
  width: number;
  height: number;
  /** The quad + filter this render was made for, so stale previews are re-rendered. */
  renderKey: string;
}

interface SideState {
  file: File;
  name: string;
  kind: ImageKind;
  width: number;
  height: number;
  quad: Quad;
  detected: boolean;
  note: string | null;
  filter: ScanFilter;
  preview: SidePreview | null;
}

/** Detection always returns a usable quad; fall back to the whole photo if not. */
function safeCardQuad(quad: Quad): Quad {
  return isUsableQuad(quad, 0.02) ? quad : insetQuad(0);
}

function sideRenderKey(side: Pick<SideState, "quad" | "filter">): string {
  return JSON.stringify([side.quad, side.filter]);
}

const SIDE_COPY: Record<SideKey, { title: string; hint: string }> = {
  front: { title: "Front of the card", hint: "The side with the photo and name." },
  back: { title: "Back of the card", hint: "The side with the number, dates or barcode." },
};


function isCancelled(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { code?: string }).code === "cancelled");
}

export function IdCardScannerTool() {
  const [sides, setSides] = useState<Record<SideKey, SideState | null>>({ front: null, back: null });
  const [cameraFor, setCameraFor] = useState<SideKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ side: SideKey; label: string; value: number } | null>(null);

  const [layout, setLayout] = useState<IdCardLayout>("single");
  const [pageSize, setPageSize] = useState<"a4" | "letter" | "a3">("a4");
  const [orientation, setOrientation] = useState<"portrait" | "landscape">("portrait");
  const [margin, setMargin] = useState(12);
  const [quality, setQuality] = useState<PdfImageQuality>("high");
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportLabel, setExportLabel] = useState<string | undefined>(undefined);
  const [result, setResult] = useState<{
    blob: Blob;
    url: string;
    downloadUrl?: string;
    openUrl?: string;
    pageCount: number;
    size: number;
  } | null>(null);
  const [readyDialogOpen, setReadyDialogOpen] = useState(false);

  const urlsRef = useRef<Set<string>>(new Set());
  const tokensRef = useRef<Record<SideKey, number>>({ front: 0, back: 0 });

  const trackUrl = (url: string) => {
    urlsRef.current.add(url);
    return url;
  };
  const releaseUrl = (url: string | null | undefined) => {
    if (!url) return;
    urlsRef.current.delete(url);
    URL.revokeObjectURL(url);
  };

  useEffect(
    () => () => {
      for (const url of urlsRef.current) URL.revokeObjectURL(url);
      urlsRef.current.clear();
      cancelScanProcessing();
      cancelPdfProcessing();
    },
    [],
  );

  const patchSide = (key: SideKey, patch: Partial<SideState>) => {
    setSides((current) => (current[key] ? { ...current, [key]: { ...current[key]!, ...patch } } : current));
  };

  const renderSidePreview = async (key: SideKey, side: SideState) => {
    const token = (tokensRef.current[key] += 1);
    const renderKey = sideRenderKey(side);
    try {
      const page = await renderScanPage(
        side.file,
        side.kind,
        {
          quad: safeCardQuad(side.quad),
          filter: side.filter,
          maxEdge: SIDE_EXPORT_EDGE,
          output: { format: "jpeg", quality: 0.95 },
        },
      );
      if (tokensRef.current[key] !== token) return;
      const url = trackUrl(URL.createObjectURL(page.blob));
      setSides((current) => {
        const existing = current[key];
        if (!existing || tokensRef.current[key] !== token) return current;
        releaseUrl(existing.preview?.url);
        return {
          ...current,
          [key]: {
            ...existing,
            preview: { url, blob: page.blob, width: page.width, height: page.height, renderKey },
          },
        };
      });
    } catch (err) {
      if (!isCancelled(err) && tokensRef.current[key] === token) {
        patchSide(key, { preview: null });
      }
    }
  };

  const loadSide = async (key: SideKey, file: File) => {
    setError(null);
    setResult(null);
    setReadyDialogOpen(false);
    try {
      const validated = await validateImageFile(file);
      const info = await inspectImage(file, validated.kind);
      const previous = sides[key];
      releaseUrl(previous?.preview?.url);

      const next: SideState = {
        file,
        name: file.name || "card",
        kind: validated.kind,
        width: info.width,
        height: info.height,
        quad: insetQuad(0),
        detected: false,
        note: null,
        filter: "auto",
        preview: null,
      };
      setSides((current) => ({ ...current, [key]: next }));
      setBusy({ side: key, label: "Finding the card outline…", value: 4 });

      void (async () => {
        try {
          const found = await detectDocumentQuad(file, validated.kind, "card", (value, label) =>
            setBusy({ side: key, label: label ?? "Finding the card outline…", value }),
          );
          setSides((current) =>
            current[key] && current[key]!.file === file
              ? {
                  ...current,
                  [key]: { ...current[key]!, quad: found.quad, detected: found.detected, note: found.warning ?? null },
                }
              : current,
          );
        } catch (err) {
          if (!isCancelled(err)) {
            setSides((current) =>
              current[key] && current[key]!.file === file
                ? {
                    ...current,
                    [key]: { ...current[key]!, quad: insetQuad(0), detected: false, note: null },
                  }
                : current,
            );
            setError(
              getErrorMessage(err, "Automatic card detection could not finish, so the whole photo will be used."),
            );
          }
        } finally {
          setBusy((current) => (current?.side === key ? null : current));
        }
      })();
    } catch (err) {
      setError(getErrorMessage(err, "This photo could not be opened. Please try another image."));
    }
  };

  const front = sides.front;
  const back = sides.back;

  useEffect(() => {
    if (!front) return;
    const timer = window.setTimeout(() => void renderSidePreview("front", front), 260);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [front?.file, front?.quad, front?.filter]);

  useEffect(() => {
    if (!back) return;
    const timer = window.setTimeout(() => void renderSidePreview("back", back), 260);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [back?.file, back?.quad, back?.filter]);

  const removeSide = (key: SideKey) => {
    const side = sides[key];
    if (side) {
      releaseUrl(side.preview?.url);
    }
    setSides((current) => ({ ...current, [key]: null }));
    setResult(null);
    setReadyDialogOpen(false);
  };

  const createPdf = async () => {
    if (!front || exporting) return;
    setError(null);
    setResult(null);
    setReadyDialogOpen(false);
    setExporting(true);
    setExportProgress(0);
    setExportLabel("Preparing the card…");
    try {
      const renderSide = async (side: SideState) => {
        // Reuse the corrected full-resolution preview render when it matches
        // the current outline/filter — no extra scanner pass on download.
        if (side.preview?.blob && side.preview.renderKey === sideRenderKey(side)) {
          return {
            bytes: await side.preview.blob.arrayBuffer(),
            kind: "jpeg" as ImageKind,
            width: side.preview.width,
            height: side.preview.height,
          };
        }
        const page = await renderScanPage(side.file, side.kind, {
          quad: safeCardQuad(side.quad),
          filter: side.filter,
          maxEdge: SIDE_EXPORT_EDGE,
          output: { format: "jpeg", quality: 0.95 },
        });
        return {
          bytes: await page.blob.arrayBuffer(),
          kind: "jpeg" as ImageKind,
          width: page.width,
          height: page.height,
        };
      };
      const frontInput = await renderSide(front);
      const backInput = back ? await renderSide(back) : null;
      const pdf = await createIdCardPdf(
        frontInput,
        backInput,
        { pageSize, orientation, marginMm: margin, quality, layout },
        (progress) => {
          setExportProgress(progress.value);
          if (progress.label) setExportLabel(progress.label);
        },
      );
      const url = trackUrl(URL.createObjectURL(pdf.blob));
      const links = await createRelayLinks(pdf.blob, "id-card.pdf");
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
      autoDownloadBlob(pdf.blob, "id-card.pdf");
      setReadyDialogOpen(true);
    } catch (err) {
      if (!isCancelled(err)) {
        setError(
          getErrorMessage(err, "The ID card PDF could not be created. Try a lower image quality or a different page size."),
        );
      }
    } finally {
      setExporting(false);
      setExportLabel(undefined);
    }
  };

  const renderSidePanel = (key: SideKey) => {
    const side = sides[key];
    const copy = SIDE_COPY[key];
    const busyHere = busy?.side === key;
    return (
      <section key={key} aria-label={copy.title} className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-[-0.01em] text-ink">{copy.title}</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-faint">{copy.hint}</p>
          </div>
          {side && (
            <Button
              variant="secondary"
              size="sm"
              icon="trash"
              disabled={exporting}
              onClick={() => removeSide(key)}
            >
              Remove
            </Button>
          )}
        </div>

        {!side && (
          <div className="mt-4 space-y-3">
            <FileDropzone
              accept={ACCEPT}
              compact
              icon="idCard"
              title={`Add a photo of the ${key}`}
              hint="JPG, PNG or WebP · up to 50 MB"
              onFiles={(files) => {
                if (files[0]) void loadSide(key, files[0]);
              }}
            />
            <Button variant="secondary" size="sm" icon="scan" onClick={() => setCameraFor(key)}>
              Use the camera
            </Button>
          </div>
        )}

        {side && (
          <>
            <p className="mt-2 truncate text-xs text-ink-faint">
              {side.name} · {side.width} × {side.height} px · {IMAGE_LABEL[side.kind]}
            </p>
            {busyHere && (
              <ProgressBar className="mt-3" value={busy?.value ?? 0} label={busy?.label ?? "Working…"} />
            )}
            {side.note && !busyHere && (
              <Alert tone="warning" className="mt-3">
                {side.note}
              </Alert>
            )}

            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`${copy.title} filter`}>
              {SCAN_FILTER_OPTIONS.map((option) => {
                const active = side.filter === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => patchSide(key, { filter: option.id })}
                    className={
                      active
                        ? "rounded-lg border border-brand bg-brand px-2.5 py-1 text-xs font-semibold text-white"
                        : "rounded-lg border border-line-strong bg-card px-2.5 py-1 text-xs font-semibold text-ink-soft hover:border-brand/40 hover:text-ink"
                    }
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 flex min-h-[120px] items-center justify-center rounded-xl border border-line bg-paper-deep/40 p-2">
              {side.preview ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={side.preview.url}
                  alt={`Corrected ${key} of the card`}
                  className="h-auto max-h-[220px] w-auto max-w-full rounded-lg shadow-card"
                />
              ) : (
                <span className="inline-flex items-center gap-2 text-xs text-ink-faint">
                  <Spinner className="h-3.5 w-3.5" /> Rendering the preview…
                </span>
              )}
            </div>
          </>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-4">
      <InAppBrowserNotice />
      {error && (
        <Alert tone="error" title="Could not finish that">
          {error}
        </Alert>
      )}

      {cameraFor && (
        <CameraCapture
          captureLabel={`Capture ${cameraFor}`}
          busy={exporting}
          onClose={() => setCameraFor(null)}
          onCapture={(blob, fileName) => {
            const key = cameraFor;
            setCameraFor(null);
            void loadSide(key, new File([blob], `${key}-${fileName}`, { type: "image/jpeg" }));
          }}
        />
      )}

      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        {renderSidePanel("front")}
        {renderSidePanel("back")}
      </div>

      <section aria-label="Export" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <h2 className="font-display text-xl font-semibold tracking-[-0.01em] text-ink">Download the PDF</h2>
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-faint">
          Both sides are placed on one page, or each side gets its own page — you choose. The PDF is built on your
          device and carries no watermark.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Layout">
            <Segmented
              ariaLabel="Card layout"
              size="sm"
              value={layout}
              onChange={(value) => {
                setLayout(value);
                setResult(null);
              }}
              options={[
                { value: "single", label: "One page" },
                { value: "separate", label: "Two pages" },
              ]}
            />
          </Field>

          <Field label="Page size" htmlFor="idc-page-size">
            <select
              id="idc-page-size"
              className="input-base"
              value={pageSize}
              onChange={(event) => {
                setPageSize(event.target.value as "a4" | "letter" | "a3");
                setResult(null);
              }}
            >
              <option value="a4">A4</option>
              <option value="letter">US Letter</option>
              <option value="a3">A3</option>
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
                { value: "portrait", label: "Portrait" },
                { value: "landscape", label: "Landscape" },
              ]}
            />
          </Field>

          <Field label="Margin" htmlFor="idc-margin" hint="White space around the page, in millimetres.">
            <input
              id="idc-margin"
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
        </div>

        <div className="mt-4">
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
              <Button size="lg" icon="download" disabled={!front} onClick={() => void createPdf()}>
                Download as PDF
              </Button>
              {!front && <span className="text-xs text-ink-faint">Add the front of the card first.</span>}
            </>
          )}
        </div>

        {result && !readyDialogOpen && (
          <DownloadReady
            url={result.url}
            downloadUrl={result.downloadUrl}
            openUrl={result.openUrl}
            blob={result.blob}
            filename="id-card.pdf"
            title="Your ID card PDF is ready"
            downloadLabel="Download PDF"
            meta={`${result.pageCount} ${result.pageCount === 1 ? "page" : "pages"} · ${formatBytes(result.size)}`}
            showOpen
          />
        )}
      </section>

      {result && readyDialogOpen && (
        <DownloadReadyDialog
          url={result.url}
          downloadUrl={result.downloadUrl}
          openUrl={result.openUrl}
          blob={result.blob}
          filename="id-card.pdf"
          title="Your ID card PDF is ready"
          downloadLabel="Download PDF"
          meta={`${result.pageCount} ${result.pageCount === 1 ? "page" : "pages"} · ${formatBytes(result.size)}`}
          showOpen
          onClose={() => setReadyDialogOpen(false)}
        />
      )}
    </div>
  );
}


