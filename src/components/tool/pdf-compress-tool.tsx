"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, ProgressBar, Segmented } from "@/components/ui";
import { Icon } from "@/components/icons";
import { PdfThumbnail } from "@/components/pdf/pdf-thumbnail";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { useSinglePdf } from "@/components/pdf/use-single-pdf";
import { downloadBlob } from "@/lib/download";
import { getErrorMessage, ToolError } from "@/lib/errors";
import { formatBytes, stripExtension } from "@/lib/format";
import { cancelPdfProcessing, createPdfFromImagePages, optimizePdf } from "@/lib/pdf/client";
import { canvasToBlob, clampDpi, releaseCanvas, renderPdfPageToCanvas } from "@/lib/pdf/render";

type CompressMethod = "lossless" | "raster";

const RASTER_PAGE_LIMIT = 100;
const DPI_OPTIONS = [
  { value: "72", label: "72 DPI — smallest" },
  { value: "110", label: "110 DPI — compact" },
  { value: "150", label: "150 DPI — recommended" },
  { value: "220", label: "220 DPI — sharper" },
  { value: "300", label: "300 DPI — print" },
];

interface CompressResult {
  blob: Blob;
  pageCount: number;
  size: number;
  originalSize: number;
  note: string;
  targetMet: boolean | null;
}

export function PdfCompressTool() {
  const { pdf, loading, error: openError, open, clear } = useSinglePdf();
  const [method, setMethod] = useState<CompressMethod>("lossless");
  const [dpi, setDpi] = useState("150");
  const [quality, setQuality] = useState(80);
  const [targetKb, setTargetKb] = useState("");
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CompressResult | null>(null);
  const cancelRef = useRef(false);
  const taskRef = useRef<{ cancel: () => void } | null>(null);

  useEffect(() => {
    setResult(null);
    setError(null);
    setAck(false);
    setTargetKb("");
  }, [pdf?.name, pdf?.size]);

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
          hint="PDF only · up to 100 MB · processed on your device"
          icon="compress"
          disabled={loading}
        />
        {loading && <p className="mt-3 text-xs font-medium text-ink-soft">Checking the file and counting pages…</p>}
        {openError && (
          <Alert tone="error" title="Could not open this PDF" className="mt-4">
            {openError}
          </Alert>
        )}
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink-faint">
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Lossless rebuild keeps selectable text</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Rasterize pages for smaller files</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Optional target size in KB</span>
        </div>
      </div>
    );
  }

  const pageCount = pdf.doc.numPages;
  const baseName = stripExtension(pdf.name) || "document";
  const numericTarget = targetKb.trim() === "" ? null : Number(targetKb);

  const markChanged = () => {
    setResult(null);
    setError(null);
  };

  const handleCancel = () => {
    cancelRef.current = true;
    try {
      taskRef.current?.cancel();
    } catch {
      // Render already finished.
    }
    cancelPdfProcessing();
    setBusy(false);
  };

  const runLossless = async () => {
    setBusy(true);
    setProgress(0);
    setProgressLabel("Opening PDF…");
    setError(null);
    setResult(null);
    cancelRef.current = false;
    try {
      const bytes = await pdf.file.arrayBuffer();
      const output = await optimizePdf(bytes, ({ value, label }) => {
        setProgress(value);
        if (label) setProgressLabel(label);
      });
      if (cancelRef.current) return;
      const saved = pdf.size - output.size;
      const note =
        saved > 0
          ? `Saved ${formatBytes(saved)} (${Math.round((saved / pdf.size) * 100)}%) without touching page content. Text stays selectable.`
          : output.size === pdf.size
            ? "The rebuilt copy is the same size as the original. Page content is untouched and text stays selectable."
            : `The lossless rebuild is ${formatBytes(output.size - pdf.size)} larger than the original — this PDF was already tightly packed. Download the original copy below if the rebuild is not smaller.`;
      setResult({
        blob: output.blob,
        pageCount: output.pageCount,
        size: output.size,
        originalSize: pdf.size,
        note,
        targetMet: null,
      });
    } catch (cause) {
      const cancelled = cause instanceof Error && (cause as { code?: string }).code === "cancelled";
      if (!cancelled) setError(getErrorMessage(cause, "The PDF could not be re-saved."));
    } finally {
      setBusy(false);
    }
  };

  const runRaster = async () => {
    if (!ack) {
      setError("Tick the box to confirm you understand that rasterizing removes selectable text.");
      return;
    }
    if (pageCount > RASTER_PAGE_LIMIT) {
      setError(
        `This PDF has ${pageCount} pages. Rasterizing is limited to ${RASTER_PAGE_LIMIT} pages at a time to keep your device responsive — use PDF Split first or pick the lossless method.`,
      );
      return;
    }
    if (numericTarget !== null) {
      if (!Number.isFinite(numericTarget) || numericTarget <= 0) {
        setError("Enter a target size in KB greater than 0, or leave the target box empty.");
        return;
      }
      if (numericTarget > 512000) {
        setError("Enter a target size of 512,000 KB (500 MB) or less.");
        return;
      }
    }

    setBusy(true);
    setProgress(0);
    setProgressLabel("Preparing pages…");
    setError(null);
    setResult(null);
    cancelRef.current = false;
    const safeDpi = clampDpi(Number(dpi));
    const pageItems: Array<{ bytes: ArrayBuffer; kind: "jpeg"; widthPt: number; heightPt: number }> = [];
    let imageBytes = 0;
    let lowestQuality = 100;
    let missedTarget = false;

    try {
      const targetBytes = numericTarget !== null ? Math.round(numericTarget * 1024) : null;
      const overheadAllowance = 6000 + pageCount * 1200;
      let perPageBudget = 0;
      if (targetBytes !== null) {
        const available = Math.max(0, targetBytes * 0.97 - overheadAllowance);
        perPageBudget = Math.floor(available / pageCount);
        if (perPageBudget < 1200) {
          throw new ToolError(
            "target-too-small",
            `A ${formatBytes(targetBytes)} target is too small for ${pageCount} page${pageCount === 1 ? "" : "s"} at ${safeDpi} DPI. Try a lower resolution or a larger target.`,
          );
        }
        setProgressLabel("Rendering and fitting each page to the target size…");
      }

      for (let index = 0; index < pageCount; index += 1) {
        if (cancelRef.current) break;
        const pageNumber = index + 1;
        setProgressLabel(`Rendering page ${pageNumber} of ${pageCount}…`);
        const page = await pdf.doc.getPage(pageNumber);
        const points = page.getViewport({ scale: 1 });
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
          let blob: Blob;
          let qualityUsed: number;
          if (targetBytes === null) {
            qualityUsed = Math.max(20, Math.min(95, Math.round(quality)));
            blob = await canvasToBlob(canvas, "image/jpeg", qualityUsed / 100);
          } else {
            let low = 20;
            let high = 95;
            let best: Blob | null = null;
            qualityUsed = 20;
            while (low <= high && !cancelRef.current) {
              const mid = Math.floor((low + high) / 2);
              const candidate = await canvasToBlob(canvas, "image/jpeg", mid / 100);
              if (candidate.size <= perPageBudget) {
                best = candidate;
                qualityUsed = mid;
                low = mid + 1;
              } else {
                high = mid - 1;
              }
            }
            if (!best) {
              // Even the lowest quality is larger than this page's share.
              best = await canvasToBlob(canvas, "image/jpeg", 0.2);
              qualityUsed = 20;
              missedTarget = true;
            }
            blob = best;
          }
          lowestQuality = Math.min(lowestQuality, qualityUsed);
          imageBytes += blob.size;
          pageItems.push({
            bytes: await blob.arrayBuffer(),
            kind: "jpeg",
            widthPt: points.width,
            heightPt: points.height,
          });
        } finally {
          releaseCanvas(canvas);
        }
        setProgressLabel(`Rendered page ${pageNumber} of ${pageCount}…`);
        setProgress(Math.round(((index + 1) / pageCount) * 76));
      }

      if (cancelRef.current) throw new Error("cancelled");

      setProgressLabel("Building compressed PDF…");
      const output = await createPdfFromImagePages(pageItems, `${baseName} (compressed)`, ({ value }) => {
        setProgress(76 + Math.round((Math.max(0, Math.min(100, value)) / 100) * 24));
      });
      if (cancelRef.current) return;
      const targetMet = targetBytes !== null ? output.size <= targetBytes : null;
      let note = `Flattened ${pageCount} page${pageCount === 1 ? "" : "s"} as JPEG images at ${safeDpi} DPI. Text is no longer selectable and links, forms and annotations were not kept.`;
      if (targetBytes !== null) {
        if (targetMet) {
          note = `Target met: final size ${formatBytes(output.size)} is under your ${formatBytes(targetBytes)} goal. ${note}`;
        } else if (missedTarget || output.size > targetBytes) {
          note = `Could not reach the ${formatBytes(targetBytes)} goal at ${safeDpi} DPI (final size ${formatBytes(output.size)}, lowest JPEG quality used ${lowestQuality}%). Try a lower resolution or a larger target. ${note}`;
        }
      } else if (output.size >= pdf.size) {
        note = `The flattened copy is ${formatBytes(output.size - pdf.size)} larger than the original. Your PDF was already compact at ${safeDpi} DPI — try a lower resolution, higher compression (lower quality) or the lossless method. ${note}`;
      }
      setResult({
        blob: output.blob,
        pageCount: output.pageCount,
        size: output.size,
        originalSize: pdf.size,
        note,
        targetMet,
      });
      void imageBytes;
    } catch (cause) {
      if (!cancelRef.current) setError(getErrorMessage(cause, "The PDF could not be compressed."));
    } finally {
      taskRef.current = null;
      setBusy(false);
    }
  };

  const download = () => {
    if (!result) return;
    downloadBlob(result.blob, `${baseName}-compressed.pdf`);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {error && <Alert tone="error" title="Could not compress this PDF">{error}</Alert>}
      {openError && <Alert tone="error" title="Could not open the new PDF">{openError}</Alert>}

      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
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
            disabled={busy}
            onClick={clear}
            className="rounded text-xs font-semibold text-brand underline decoration-brand/30 underline-offset-2 disabled:opacity-50"
          >
            Change PDF
          </button>
        </div>

        <div className="mt-4">
          <span className="mb-1.5 block text-[13px] font-semibold text-ink">How should it be compressed?</span>
          <Segmented
            ariaLabel="Compression method"
            value={method}
            onChange={(value) => {
              setMethod(value);
              markChanged();
            }}
            options={[
              { value: "lossless", label: "Keep text selectable" },
              { value: "raster", label: "Rasterize pages" },
            ]}
          />
        </div>

        {method === "lossless" && (
          <div className="mt-3 space-y-2 text-xs leading-relaxed text-ink-soft">
            <p>
              Rebuilds the PDF with a compact cross-reference structure and drops unused objects, without re-encoding
              images or touching page content. Text stays selectable and searchable.
            </p>
            <Alert tone="info">
              This is genuinely lossless, so the savings depend on the file: PDFs with redundant data may shrink a
              little, while already-optimised or scanned PDFs may not shrink at all. For scanned or image-heavy PDFs
              use <strong>Rasterize pages</strong>.
            </Alert>
          </div>
        )}

        {method === "raster" && (
          <div className="mt-3 space-y-3">
            <Alert tone="warning" title="Rasterizing flattens every page">
              Each page is drawn as an image and rebuilt into a new PDF. Files often get much smaller, but text is no
              longer selectable or searchable, links and forms are not kept, and quality depends on the resolution you
              choose.
            </Alert>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="compress-dpi" className="block text-[13px] font-semibold text-ink">Resolution</label>
                <select
                  id="compress-dpi"
                  value={dpi}
                  onChange={(event) => {
                    setDpi(event.target.value);
                    markChanged();
                  }}
                  className="mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
                >
                  {DPI_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="compress-target" className="block text-[13px] font-semibold text-ink">
                  Target size in KB <span className="font-normal text-ink-faint">(optional)</span>
                </label>
                <input
                  id="compress-target"
                  type="number"
                  min={1}
                  step={10}
                  value={targetKb}
                  onChange={(event) => {
                    setTargetKb(event.target.value);
                    markChanged();
                  }}
                  placeholder="e.g. 500"
                  className="mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
                />
              </div>
            </div>
            {numericTarget === null && (
              <div>
                <label htmlFor="compress-quality" className="flex items-center justify-between text-[13px] font-semibold text-ink">
                  JPEG quality <span className="font-mono text-xs text-ink-soft">{quality}%</span>
                </label>
                <input
                  id="compress-quality"
                  type="range"
                  min={30}
                  max={95}
                  step={5}
                  value={quality}
                  onChange={(event) => {
                    setQuality(Number(event.target.value));
                    markChanged();
                  }}
                  className="mt-2 w-full accent-[#0c6b52]"
                />
              </div>
            )}
            {numericTarget !== null && (
              <p className="text-xs leading-relaxed text-ink-faint">
                Each page&apos;s JPEG quality is fitted within an equal share of {formatBytes(Math.round(numericTarget * 1024))}.
                A lower resolution makes the target easier to reach.
              </p>
            )}
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line-strong bg-paper px-3 py-2.5 text-xs leading-relaxed text-ink-soft">
              <input
                id="compress-ack"
                type="checkbox"
                checked={ack}
                onChange={(event) => setAck(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#0c6b52]"
              />
              <span>I understand that rasterizing flattens the pages and removes selectable text, links and forms.</span>
            </label>
          </div>
        )}

        <div className="mt-4 border-t border-line pt-4">
          {busy ? (
            <div className="space-y-2.5">
              <ProgressBar value={progress} label={progressLabel || "Compressing PDF…"} />
              <Button variant="secondary" size="sm" icon="x" onClick={handleCancel}>Cancel</Button>
            </div>
          ) : method === "lossless" ? (
            <Button className="w-full" size="lg" icon="compress" onClick={() => void runLossless()}>
              Rebuild PDF without losing quality
            </Button>
          ) : (
            <Button className="w-full" size="lg" icon="compress" onClick={() => void runRaster()} disabled={!ack}>
              Rasterize and compress {pageCount} page{pageCount === 1 ? "" : "s"}
            </Button>
          )}
        </div>

        {result && (
          <div className="animate-fade-up mt-4 rounded-2xl border border-ok/30 bg-ok-soft/40 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">Compressed PDF is ready</h3>
              <Badge tone={result.size < result.originalSize ? "ok" : "neutral"}>
                {formatBytes(result.originalSize)} → {formatBytes(result.size)}
              </Badge>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-soft">{result.note}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button icon="download" onClick={download}>Download compressed PDF</Button>
              {result.size >= result.originalSize && (
                <Button variant="secondary" icon="download" onClick={() => downloadBlob(pdf.file, `${baseName}-original.pdf`)}>
                  Download original copy
                </Button>
              )}
            </div>
          </div>
        )}
      </section>

      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5">
        <h2 className="text-sm font-bold text-ink">First page preview</h2>
        <p className="mt-0.5 text-xs text-ink-faint">A quick look at what you are compressing.</p>
        <div className="mt-3 flex justify-center rounded-2xl bg-paper-deep/60 p-3">
          <PdfThumbnail doc={pdf.doc} pageNumber={1} width={260} height={280} className="h-[280px] w-full max-w-[260px]" />
        </div>
      </section>
    </div>
  );
}
