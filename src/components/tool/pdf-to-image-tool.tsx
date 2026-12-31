"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, ProgressBar, Segmented } from "@/components/ui";
import { Icon } from "@/components/icons";
import { PdfThumbnail } from "@/components/pdf/pdf-thumbnail";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { useSinglePdf } from "@/components/pdf/use-single-pdf";
import { downloadBlob, downloadBlobsSequentially } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { formatBytes, stripExtension } from "@/lib/format";
import { parsePageRanges } from "@/lib/pdf/pages";
import { canvasToBlob, clampDpi, pagePixelSize, releaseCanvas, renderPdfPageToCanvas } from "@/lib/pdf/render";
import { createZipBlob, safeZipName } from "@/lib/zip";

type OutFormat = "jpg" | "png";

interface ImageResult {
  pageNumber: number;
  name: string;
  blob: Blob;
  width: number;
  height: number;
}

const DPI_OPTIONS = [
  { value: "72", label: "72 DPI" },
  { value: "108", label: "108 DPI" },
  { value: "150", label: "150 DPI" },
  { value: "200", label: "200 DPI" },
  { value: "300", label: "300 DPI" },
  { value: "600", label: "600 DPI" },
];

export function PdfToImageTool() {
  const { pdf, loading, error: openError, open, clear } = useSinglePdf();
  const [format, setFormat] = useState<OutFormat>("jpg");
  const [dpi, setDpi] = useState("150");
  const [quality, setQuality] = useState(90);
  const [rangeMode, setRangeMode] = useState<"all" | "custom">("all");
  const [rangeText, setRangeText] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<ImageResult[]>([]);
  const [firstPageSize, setFirstPageSize] = useState<{ width: number; height: number } | null>(null);
  const [zipBusy, setZipBusy] = useState(false);
  const cancelRef = useRef(false);
  const taskRef = useRef<{ cancel: () => void } | null>(null);

  useEffect(() => {
    setResults([]);
    setError(null);
    setRangeMode("all");
    setRangeText("");
  }, [pdf?.name, pdf?.size]);

  useEffect(() => {
    if (!pdf) {
      setFirstPageSize(null);
      return;
    }
    let cancelled = false;
    pdf.doc
      .getPage(1)
      .then((page) => {
        if (!cancelled) setFirstPageSize(pagePixelSize(page, Number(dpi)));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pdf, dpi]);

  useEffect(
    () => () => {
      cancelRef.current = true;
      try {
        taskRef.current?.cancel();
      } catch {
        // Render already finished.
      }
    },
    [],
  );

  if (!pdf) {
    return (
      <div className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <FileDropzone
          accept="application/pdf,.pdf"
          onFiles={(files) => {
            if (files[0]) void open(files[0]);
          }}
          title={loading ? "Opening PDF…" : "Drop a PDF here, or tap to choose one"}
          hint="PDF only · up to 100 MB · pages are rendered on your device"
          icon="pdfImage"
          disabled={loading}
        />
        {openError && (
          <Alert tone="error" title="Could not open this PDF" className="mt-4">
            {openError}
          </Alert>
        )}
        <div className="mt-4 flex flex-wrap gap-2 text-xs text-ink-faint">
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> JPG or PNG output</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Choose pages and resolution</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Save one image or download all as ZIP</span>
        </div>
      </div>
    );
  }

  const pageCount = pdf.doc.numPages;
  const baseName = stripExtension(pdf.name) || "document";
  const selectedRange = rangeMode === "all" ? { pages: Array.from({ length: pageCount }, (_, index) => index + 1), error: null } : parsePageRanges(rangeText, pageCount);

  const handleCancel = () => {
    cancelRef.current = true;
    try {
      taskRef.current?.cancel();
    } catch {
      // Render already finished.
    }
  };

  const convert = async () => {
    if (running || selectedRange.error) return;
    const pages = selectedRange.pages;
    if (pages.length === 0) return;
    setError(null);
    setResults([]);
    setRunning(true);
    setProgress(0);
    setProgressLabel("Preparing…");
    cancelRef.current = false;
    const output: ImageResult[] = [];
    try {
      const safeDpi = clampDpi(Number(dpi));
      for (let index = 0; index < pages.length; index += 1) {
        if (cancelRef.current) break;
        const pageNumber = pages[index];
        setProgressLabel(`Rendering page ${pageNumber} (${index + 1} of ${pages.length})…`);
        const page = await pdf.doc.getPage(pageNumber);
        const canvas = await renderPdfPageToCanvas(page, {
          dpi: safeDpi,
          whiteBackground: true,
          onTask: (task) => {
            taskRef.current = task;
            if (cancelRef.current && task) task.cancel();
          },
          isCancelled: () => cancelRef.current,
        });
        try {
          if (cancelRef.current) break;
          const blob = await canvasToBlob(
            canvas,
            format === "jpg" ? "image/jpeg" : "image/png",
            format === "jpg" ? Math.max(0.5, Math.min(1, quality / 100)) : undefined,
          );
          const ext = format === "jpg" ? "jpg" : "png";
          output.push({
            pageNumber,
            name: `${baseName}-page-${String(pageNumber).padStart(Math.max(2, String(pageCount).length), "0")}.${ext}`,
            blob,
            width: canvas.width,
            height: canvas.height,
          });
        } finally {
          releaseCanvas(canvas);
        }
        setProgress(Math.round(((index + 1) / pages.length) * 100));
      }
      if (!cancelRef.current) setResults(output);
    } catch (cause) {
      const cancelled = cause instanceof Error && (cause as { code?: string }).code === "cancelled";
      if (!cancelled && !cancelRef.current) setError(getErrorMessage(cause, "The pages could not be converted to images."));
    } finally {
      taskRef.current = null;
      setRunning(false);
    }
  };

  const downloadZip = async () => {
    if (results.length === 0 || zipBusy) return;
    setZipBusy(true);
    setError(null);
    try {
      const zip = await createZipBlob(results.map((item) => ({ name: safeZipName(item.name, "page.jpg"), blob: item.blob })));
      downloadBlob(zip, `${baseName}-images-${format}.zip`);
    } catch (cause) {
      setError(getErrorMessage(cause, "The ZIP archive could not be created."));
    } finally {
      setZipBusy(false);
    }
  };

  const totalBytes = results.reduce((sum, item) => sum + item.blob.size, 0);

  return (
    <div className="space-y-4">
      {error && <Alert tone="error" title="Could not convert the PDF">{error}</Alert>}
      {openError && <Alert tone="error" title="Could not open the new PDF">{openError}</Alert>}

      <div className="grid gap-5 lg:grid-cols-[330px_minmax(0,1fr)] lg:items-start">
        <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5 lg:sticky lg:top-20">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-paper text-brand">
              <Icon name="file" className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink" title={pdf.name}>{pdf.name}</p>
              <p className="text-[11px] text-ink-faint">{pageCount} pages · {formatBytes(pdf.size)}</p>
            </div>
            <button
              type="button"
              disabled={running}
              onClick={() => {
                clear();
              }}
              className="rounded text-xs font-semibold text-brand underline decoration-brand/30 underline-offset-2 disabled:opacity-50"
            >
              Change PDF
            </button>
          </div>

          <div className="mt-4">
            <span className="mb-1.5 block text-[13px] font-semibold text-ink">Image format</span>
            <Segmented
              ariaLabel="Image format"
              value={format}
              onChange={(value) => {
                setFormat(value);
                setResults([]);
              }}
              options={[
                { value: "jpg", label: "JPG" },
                { value: "png", label: "PNG" },
              ]}
            />
          </div>

          <div className="mt-4">
            <label htmlFor="p2i-dpi" className="block text-[13px] font-semibold text-ink">Resolution</label>
            <select
              id="p2i-dpi"
              value={dpi}
              onChange={(event) => {
                setDpi(event.target.value);
                setResults([]);
              }}
              className="mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
            >
              {DPI_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.value === "150" ? "150 DPI (recommended for reading)" : option.label}
                </option>
              ))}
            </select>
            {firstPageSize && (
              <p className="mt-1.5 text-xs text-ink-faint">
                Page 1 at {clampDpi(Number(dpi))} DPI: {firstPageSize.width} × {firstPageSize.height} px
                {clampDpi(Number(dpi)) >= 300 ? " — large pages may hit the 12,000 px safety limit." : ""}
              </p>
            )}
          </div>

          {format === "jpg" && (
            <div className="mt-4">
              <label htmlFor="p2i-quality" className="flex items-center justify-between text-[13px] font-semibold text-ink">
                JPG quality <span className="font-mono text-xs text-ink-soft">{quality}%</span>
              </label>
              <input
                id="p2i-quality"
                type="range"
                min={60}
                max={100}
                step={5}
                value={quality}
                onChange={(event) => {
                  setQuality(Number(event.target.value));
                  setResults([]);
                }}
                className="mt-2 w-full accent-[#0c6b52]"
              />
            </div>
          )}

          <div className="mt-4">
            <span className="mb-1.5 block text-[13px] font-semibold text-ink">Pages</span>
            <Segmented
              ariaLabel="Pages to convert"
              value={rangeMode}
              onChange={(value) => {
                setRangeMode(value);
                setResults([]);
                if (value === "custom" && !rangeText) setRangeText(pageCount <= 10 ? Array.from({ length: pageCount }, (_, i) => i + 1).join(", ") : `1-${pageCount}`);
              }}
              options={[
                { value: "all", label: `All (${pageCount})` },
                { value: "custom", label: "Pages" },
              ]}
            />
            {rangeMode === "custom" && (
              <>
                <input
                  id="p2i-range"
                  type="text"
                  value={rangeText}
                  onChange={(event) => {
                    setRangeText(event.target.value);
                    setResults([]);
                  }}
                  placeholder="1-3, 5"
                  className="mt-2 h-9 w-full rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
                />
                {selectedRange.error ? (
                  <p role="alert" className="mt-1.5 text-xs font-medium text-danger">{selectedRange.error}</p>
                ) : (
                  <p className="mt-1.5 text-xs text-ink-faint">{selectedRange.pages.length} page{selectedRange.pages.length === 1 ? "" : "s"} selected</p>
                )}
              </>
            )}
          </div>

          <div className="mt-4 border-t border-line pt-4">
            {running ? (
              <div className="space-y-2.5">
                <ProgressBar value={progress} label={progressLabel || "Rendering pages…"} />
                <Button variant="secondary" size="sm" icon="x" onClick={handleCancel}>Cancel</Button>
              </div>
            ) : (
              <Button
                className="w-full"
                size="lg"
                icon="pdfImage"
                onClick={() => void convert()}
                disabled={Boolean(selectedRange.error) || selectedRange.pages.length === 0}
              >
                Convert {selectedRange.pages.length || 0} page{selectedRange.pages.length === 1 ? "" : "s"} to {format.toUpperCase()}
              </Button>
            )}
          </div>

          {results.length > 0 && (
            <div className="animate-fade-up mt-4 rounded-2xl border border-ok/30 bg-ok-soft/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-ink">
                  {results.length === 1 ? "Your image is ready" : `${results.length} images are ready`}
                </h3>
                <Badge tone="ok">{formatBytes(totalBytes)}</Badge>
              </div>
              <div className="mt-3 space-y-2">
                {results.length === 1 ? (
                  <Button className="w-full" icon="download" onClick={() => downloadBlob(results[0].blob, results[0].name)}>
                    Download image
                  </Button>
                ) : (
                  <>
                    <Button className="w-full" icon="download" onClick={() => void downloadZip()} disabled={zipBusy}>
                      {zipBusy ? "Creating ZIP…" : `Download all (${results.length}) as ZIP`}
                    </Button>
                    <Button
                      className="w-full"
                      variant="secondary"
                      size="sm"
                      icon="download"
                      onClick={() => void downloadBlobsSequentially(results.map((item) => ({ blob: item.blob, filename: item.name })))}
                    >
                      Download files one by one
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}
        </section>

        <section aria-label="Converted page previews" className="space-y-3">
          <div>
            <h2 className="text-sm font-bold text-ink">Preview <span className="font-medium text-ink-faint">({pageCount} pages)</span></h2>
            <p className="mt-0.5 text-xs text-ink-faint">
              In “Pages” mode only the selected pages are rendered to images; previews below always show the whole document.
            </p>
          </div>
          {results.length > 0 && (
            <ul className="grid gap-2 sm:grid-cols-2">
              {results.map((item) => (
                <li key={item.pageNumber} className="flex items-center gap-2.5 rounded-xl border border-line bg-card p-2.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line bg-paper text-brand">
                    <Icon name="image" className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-bold text-ink" title={item.name}>{item.name}</span>
                    <span className="block text-[11px] text-ink-faint">Page {item.pageNumber} · {item.width} × {item.height} px · {formatBytes(item.blob.size)}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Download ${item.name}`}
                    onClick={() => downloadBlob(item.blob, item.name)}
                    className="rounded-lg border border-line-strong bg-card p-1.5 text-ink-soft hover:text-ink"
                  >
                    <Icon name="download" className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-2 gap-3 min-[420px]:grid-cols-3 sm:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: Math.min(pageCount, 60) }, (_, index) => (
              <div key={index + 1} className="overflow-hidden rounded-xl border border-line bg-card p-1.5 shadow-card">
                <div className="relative flex items-center justify-center rounded-lg bg-paper-deep/60 p-2">
                  <PdfThumbnail doc={pdf.doc} pageNumber={index + 1} width={150} height={160} className="h-[160px] w-full" />
                  <span className="absolute left-1.5 top-1.5 rounded-md bg-ink/80 px-1.5 py-0.5 text-[10px] font-bold text-white">{index + 1}</span>
                </div>
              </div>
            ))}
          </div>
          {pageCount > 60 && (
            <p className="text-xs text-ink-faint">Preview is limited to the first 60 pages to keep your device responsive. All {pageCount} pages can still be converted.</p>
          )}
        </section>
      </div>
    </div>
  );
}
