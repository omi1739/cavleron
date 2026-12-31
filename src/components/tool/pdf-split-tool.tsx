"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, ProgressBar, Segmented } from "@/components/ui";
import { Icon } from "@/components/icons";
import { PdfThumbnail } from "@/components/pdf/pdf-thumbnail";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { useSinglePdf } from "@/components/pdf/use-single-pdf";
import { downloadBlob, downloadBlobsSequentially } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { cx } from "@/lib/cx";
import { formatBytes, stripExtension } from "@/lib/format";
import { chunkPages, formatPageRanges, parseRangeGroups } from "@/lib/pdf/pages";
import { cancelPdfProcessing, extractPdfPages } from "@/lib/pdf/client";
import { createZipBlob, safeZipName } from "@/lib/zip";
import type { ExtractGroup } from "@/lib/pdf/types";

type SplitMode = "selected" | "ranges" | "every";

interface SplitResultFile {
  name: string;
  blob: Blob;
  size: number;
  pageCount: number;
}

export function PdfSplitTool() {
  const { pdf, loading, error: openError, open, clear } = useSinglePdf();
  const [mode, setMode] = useState<SplitMode>("selected");
  const [selected, setSelected] = useState<number[]>([]);
  const [rangeText, setRangeText] = useState("");
  const [perFile, setPerFile] = useState(1);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ files: SplitResultFile[]; originalSize: number } | null>(null);
  const [zipBusy, setZipBusy] = useState(false);

  useEffect(() => {
    setSelected([]);
    setRangeText("");
    setMode("selected");
    setPerFile(1);
    setResult(null);
    setError(null);
  }, [pdf?.name, pdf?.size]);

  const baseName = pdf ? stripExtension(pdf.name) || "document" : "document";

  const plan = useMemo((): { groups: ExtractGroup[]; error: string | null } => {
    if (!pdf) return { groups: [], error: null };
    const pageCount = pdf.doc.numPages;
    if (mode === "selected") {
      const pages = [...selected].sort((a, b) => a - b);
      if (pages.length === 0) return { groups: [], error: "Select at least one page to extract." };
      return {
        groups: [{ name: `${baseName}-selected.pdf`, pages }],
        error: null,
      };
    }
    if (mode === "ranges") {
      const parsed = parseRangeGroups(rangeText, pageCount);
      if (parsed.error) return { groups: [], error: parsed.error };
      return {
        groups: parsed.groups.map((pages, index) => ({
          name: `${baseName}-pages-${formatPageRanges(pages).replace(/[^0-9,-]+/g, "-")}-${index + 1}.pdf`,
          pages,
        })),
        error: null,
      };
    }
    const size = Math.max(1, Math.min(pageCount, Math.floor(perFile) || 1));
    const all = Array.from({ length: pageCount }, (_, index) => index + 1);
    const groups = chunkPages(all, size).map((pages) => ({
      name:
        pages.length === 1
          ? `${baseName}-page-${pages[0]}.pdf`
          : `${baseName}-pages-${pages[0]}-${pages[pages.length - 1]}.pdf`,
      pages,
    }));
    return { groups, error: null };
  }, [pdf, mode, selected, rangeText, perFile, baseName]);

  const togglePage = (page: number) => {
    setSelected((current) =>
      current.includes(page) ? current.filter((value) => value !== page) : [...current, page].sort((a, b) => a - b),
    );
    setResult(null);
  };

  const markChanged = () => {
    setResult(null);
    setError(null);
  };

  const handleSplit = async () => {
    if (!pdf || plan.error || plan.groups.length === 0 || running) return;
    setRunning(true);
    setResult(null);
    setError(null);
    setProgress(0);
    setProgressLabel("Reading PDF…");
    try {
      const bytes = await pdf.file.arrayBuffer();
      const output = await extractPdfPages(bytes, plan.groups, ({ value, label }) => {
        setProgress(value);
        if (label) setProgressLabel(label);
      });
      setResult({
        files: output.files.map((file) => ({ name: file.name, blob: file.blob, size: file.size, pageCount: file.pageCount })),
        originalSize: pdf.size,
      });
    } catch (cause) {
      const cancelled = cause instanceof Error && (cause as { code?: string }).code === "cancelled";
      if (!cancelled) setError(getErrorMessage(cause, "The pages could not be extracted from this PDF."));
    } finally {
      setRunning(false);
    }
  };

  const handleCancel = () => {
    cancelPdfProcessing();
    setRunning(false);
  };

  const downloadZip = async () => {
    if (!result || result.files.length === 0 || zipBusy) return;
    setZipBusy(true);
    try {
      const entries = result.files.map((file) => ({ name: safeZipName(file.name, "pages.pdf"), blob: file.blob }));
      const zip = await createZipBlob(entries);
      downloadBlob(zip, `${baseName}-split.zip`);
    } catch (cause) {
      setError(getErrorMessage(cause, "The ZIP archive could not be created."));
    } finally {
      setZipBusy(false);
    }
  };

  const downloadAllIndividually = async () => {
    if (!result) return;
    await downloadBlobsSequentially(result.files.map((file) => ({ blob: file.blob, filename: file.name })));
  };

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
          icon="split"
          disabled={loading}
        />
        {loading && <p className="mt-3 text-xs font-medium text-ink-soft">Checking the file and counting pages…</p>}
        {openError && (
          <Alert tone="error" title="Could not open this PDF" className="mt-4">
            {openError}
          </Alert>
        )}
        <div className="mt-4 flex flex-wrap gap-2 text-xs text-ink-faint">
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Extract selected pages into one PDF</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Split by ranges or every N pages</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Download separately or as a ZIP</span>
        </div>
      </div>
    );
  }

  const pageCount = pdf.doc.numPages;
  const totalPages = plan.groups.reduce((sum, group) => sum + group.pages.length, 0);

  return (
    <div className="space-y-4">
      {error && <Alert tone="error" title="Could not split this PDF">{error}</Alert>}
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
              onClick={() => {
                if (running) return;
                clear();
              }}
              className="rounded text-xs font-semibold text-brand underline decoration-brand/30 underline-offset-2 disabled:opacity-50"
              disabled={running}
            >
              Change PDF
            </button>
          </div>

          <div className="mt-4">
            <span className="mb-1.5 block text-[13px] font-semibold text-ink">How do you want to split it?</span>
            <Segmented
              ariaLabel="Split mode"
              value={mode}
              onChange={(value) => {
                setMode(value);
                markChanged();
              }}
              options={[
                { value: "selected", label: "Selected pages" },
                { value: "ranges", label: "Page ranges" },
                { value: "every", label: "Every N pages" },
              ]}
            />
          </div>

          {mode === "selected" && (
            <div className="mt-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-ink-soft">Tap pages to include them in the new PDF.</p>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(Array.from({ length: pageCount }, (_, index) => index + 1));
                      setResult(null);
                    }}
                    className="text-xs font-semibold text-brand underline underline-offset-2"
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelected([]);
                      setResult(null);
                    }}
                    className="text-xs font-semibold text-ink-soft underline underline-offset-2"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <p className="mt-2 text-sm font-semibold text-ink">
                {selected.length} of {pageCount} pages selected
              </p>
              {selected.length > 0 && (
                <p className="mt-0.5 text-xs text-ink-faint">Pages: {formatPageRanges(selected)}</p>
              )}
            </div>
          )}

          {mode === "ranges" && (
            <div className="mt-4">
              <label htmlFor="split-ranges" className="block text-xs font-semibold text-ink">
                Page ranges — one PDF per range
              </label>
              <input
                id="split-ranges"
                type="text"
                value={rangeText}
                onChange={(event) => {
                  setRangeText(event.target.value);
                  markChanged();
                }}
                placeholder="1-3, 4-6, 7"
                className="mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink focus-visible:outline-2 focus-visible:outline-brand"
              />
              <p className="mt-1.5 text-xs leading-relaxed text-ink-faint">
                Separate each range with a comma. “1-3, 5-8” makes two PDFs. Pages 1 to {pageCount} are available.
              </p>
            </div>
          )}

          {mode === "every" && (
            <div className="mt-4">
              <label htmlFor="split-every" className="block text-xs font-semibold text-ink">
                Pages per PDF file
              </label>
              <input
                id="split-every"
                type="number"
                min={1}
                max={Math.min(pageCount, 500)}
                value={perFile}
                onChange={(event) => {
                  setPerFile(Math.max(1, Math.min(pageCount, Math.floor(Number(event.target.value)) || 1)));
                  markChanged();
                }}
                className="mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-paper px-3 text-sm text-ink"
              />
              <p className="mt-1.5 text-xs leading-relaxed text-ink-faint">
                Use 1 to save every page as its own PDF, or a larger number to split into chunks.
              </p>
            </div>
          )}

          {plan.error && mode !== "selected" && (
            <p role="alert" className="mt-3 rounded-lg border border-danger/25 bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
              {plan.error}
            </p>
          )}

          <div className="mt-4 border-t border-line pt-4">
            {running ? (
              <div className="space-y-2.5">
                <ProgressBar value={progress} label={progressLabel || "Splitting PDF…"} />
                <Button variant="secondary" size="sm" icon="x" onClick={handleCancel}>Cancel</Button>
              </div>
            ) : (
              <Button
                className="w-full"
                size="lg"
                icon="split"
                onClick={() => void handleSplit()}
                disabled={Boolean(plan.error) || plan.groups.length === 0}
              >
                {plan.groups.length <= 1
                  ? `Extract ${totalPages || 0} page${totalPages === 1 ? "" : "s"} to PDF`
                  : `Split into ${plan.groups.length} PDFs`}
              </Button>
            )}
            {mode === "selected" && selected.length === 0 && !running && (
              <p className="mt-2 text-xs text-ink-faint">Select at least one page on the right to continue.</p>
            )}
          </div>

          {result && (
            <div className="animate-fade-up mt-4 rounded-2xl border border-ok/30 bg-ok-soft/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-ink">
                  {result.files.length === 1 ? "Your PDF is ready" : `${result.files.length} PDFs are ready`}
                </h3>
                <Badge tone="ok">{result.files.length === 1 ? formatBytes(result.files[0].size) : "ZIP"}</Badge>
              </div>
              {result.files.length === 1 ? (
                <>
                  <p className="mt-1.5 truncate text-[11px] text-ink-faint" title={result.files[0].name}>{result.files[0].name}</p>
                  <Button className="mt-3 w-full" icon="download" onClick={() => downloadBlob(result.files[0].blob, result.files[0].name)}>
                    Download PDF
                  </Button>
                </>
              ) : (
                <div className="mt-3 space-y-2">
                  <Button className="w-full" icon="download" onClick={() => void downloadZip()} disabled={zipBusy}>
                    {zipBusy ? "Creating ZIP…" : `Download all (${result.files.length}) as ZIP`}
                  </Button>
                  <Button className="w-full" variant="secondary" size="sm" icon="download" onClick={() => void downloadAllIndividually()}>
                    Download files one by one
                  </Button>
                  <ul className="max-h-44 space-y-1 overflow-auto pr-1">
                    {result.files.map((file) => (
                      <li key={file.name} className="flex items-center gap-2 rounded-lg bg-card/70 px-2 py-1.5">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11px] font-semibold text-ink" title={file.name}>{file.name}</span>
                          <span className="block text-[10px] text-ink-faint">{file.pageCount} page{file.pageCount === 1 ? "" : "s"} · {formatBytes(file.size)}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => downloadBlob(file.blob, file.name)}
                          className="rounded px-1.5 py-1 text-[11px] font-semibold text-brand underline underline-offset-2"
                        >
                          Download
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>

        <section aria-label="PDF pages" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-ink">
                {mode === "selected" ? "Choose pages" : "Pages in this PDF"}
                <span className="font-medium text-ink-faint"> ({pageCount})</span>
              </h2>
              <p className="mt-0.5 text-xs text-ink-faint">
                {mode === "selected"
                  ? "Tap a page to select or deselect it. Selected pages keep their original order."
                  : mode === "ranges"
                    ? `Planned output: ${plan.groups.length || 0} PDF file${plan.groups.length === 1 ? "" : "s"} covering ${totalPages} page${totalPages === 1 ? "" : "s"}.`
                    : `Planned output: ${plan.groups.length || 0} PDF file${plan.groups.length === 1 ? "" : "s"} of up to ${Math.max(1, Math.floor(perFile) || 1)} page${perFile === 1 ? "" : "s"} each.`}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 min-[420px]:grid-cols-3 sm:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: pageCount }, (_, index) => {
              const pageNumber = index + 1;
              const isSelected = selected.includes(pageNumber);
              return (
                <button
                  key={pageNumber}
                  type="button"
                  aria-label={`Page ${pageNumber}${mode === "selected" ? (isSelected ? " (selected)" : " (not selected)") : ""}`}
                  aria-pressed={mode === "selected" ? isSelected : undefined}
                  onClick={() => {
                    if (mode === "selected") togglePage(pageNumber);
                  }}
                  className={cx(
                    "group overflow-hidden rounded-xl border bg-card p-1.5 text-left shadow-card transition-colors",
                    mode === "selected" ? "cursor-pointer hover:border-brand/60" : "cursor-default",
                    isSelected ? "border-brand ring-2 ring-brand/30" : "border-line",
                  )}
                >
                  <div className="relative flex items-center justify-center rounded-lg bg-paper-deep/60 p-2">
                    <PdfThumbnail
                      doc={pdf.doc}
                      pageNumber={pageNumber}
                      width={150}
                      height={170}
                      className="h-[170px] w-full"
                    />
                    <span className="absolute left-1.5 top-1.5 rounded-md bg-ink/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {pageNumber}
                    </span>
                    {mode === "selected" && (
                      <span
                        className={cx(
                          "absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full border text-white",
                          isSelected ? "border-brand bg-brand" : "border-ink/20 bg-white/85 text-transparent",
                        )}
                      >
                        <Icon name="check" className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
