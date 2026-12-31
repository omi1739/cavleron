"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, IconButton, ProgressBar } from "@/components/ui";
import { Icon } from "@/components/icons";
import { PdfThumbnail } from "@/components/pdf/pdf-thumbnail";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { useSinglePdf } from "@/components/pdf/use-single-pdf";
import { downloadBlob } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { cx } from "@/lib/cx";
import { formatBytes, stripExtension } from "@/lib/format";
import { cancelPdfProcessing, assemblePdf, extractPdfPages } from "@/lib/pdf/client";
import type { AssemblePageOp } from "@/lib/pdf/types";

interface PageItem {
  id: string;
  /** 0-based index in the source PDF, or null for a blank page. */
  sourceIndex: number | null;
  /** Extra clockwise rotation in degrees. */
  rotation: number;
  widthPt: number;
  heightPt: number;
}

const A4 = { width: 595.28, height: 841.89 };

export function PdfPageManagerTool() {
  const { pdf, loading, error: openError, open, clear } = useSinglePdf();
  const [pages, setPages] = useState<PageItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string; pageCount: number; size: number } | null>(null);
  const [extractResult, setExtractResult] = useState<{ blob: Blob; name: string; pageCount: number; size: number } | null>(null);
  const idRef = useRef(0);
  const nextId = () => {
    idRef.current += 1;
    return `pm-${idRef.current}`;
  };

  // Initialise the page list whenever a new PDF is opened.
  useEffect(() => {
    setResult(null);
    setExtractResult(null);
    setError(null);
    setSelected(new Set());
    if (!pdf) {
      setPages([]);
      return;
    }
    let cancelled = false;
    const count = pdf.doc.numPages;
    const initial: PageItem[] = Array.from({ length: count }, (_, index) => ({
      id: `pm-init-${index}`,
      sourceIndex: index,
      rotation: 0,
      widthPt: A4.width,
      heightPt: A4.height,
    }));
    idRef.current = count;
    setPages(initial);
    // Read the real (rotation-aware) point size of every page in the background.
    void (async () => {
      for (let index = 0; index < count && index < 1500; index += 1) {
        if (cancelled) return;
        try {
          const page = await pdf.doc.getPage(index + 1);
          const viewport = page.getViewport({ scale: 1 });
          if (cancelled) return;
          setPages((current) =>
            current.map((item) =>
              item.id === `pm-init-${index}` ? { ...item, widthPt: viewport.width, heightPt: viewport.height } : item,
            ),
          );
        } catch {
          // Keep the A4 fallback for pages that fail to load.
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdf]);

  if (!pdf) {
    return (
      <div className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <FileDropzone
          accept="application/pdf,.pdf"
          onFiles={(files) => {
            if (files[0]) void open(files[0]);
          }}
          title={loading ? "Opening PDF…" : "Drop a PDF here, or tap to choose one"}
          hint="PDF only · up to 100 MB · the file stays on your device"
          icon="pages"
          disabled={loading}
        />
        {openError && (
          <Alert tone="error" title="Could not open this PDF" className="mt-4">
            {openError}
          </Alert>
        )}
        <div className="mt-4 flex flex-wrap gap-2 text-xs text-ink-faint">
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Reorder, rotate, duplicate and delete pages</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Add blank pages in the current page size</span>
          <span className="inline-flex items-center gap-1.5"><Icon name="check" className="h-3.5 w-3.5 text-brand" /> Extract selected pages as a new PDF</span>
        </div>
      </div>
    );
  }

  const pageCount = pdf.doc.numPages;
  const baseName = stripExtension(pdf.name) || "document";

  const invalidate = () => {
    setResult(null);
    setError(null);
  };

  const updatePages = (updater: (current: PageItem[]) => PageItem[]) => {
    setPages(updater);
    invalidate();
  };

  const rotatePage = (id: string, delta: number) => {
    updatePages((current) =>
      current.map((item) => (item.id === id ? { ...item, rotation: (((item.rotation + delta) % 360) + 360) % 360 } : item)),
    );
  };

  const rotateAll = (delta: number) => {
    updatePages((current) =>
      current.map((item) => ({ ...item, rotation: (((item.rotation + delta) % 360) + 360) % 360 })),
    );
  };

  const movePage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= pages.length) return;
    updatePages((current) => {
      const next = current.slice();
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const duplicatePage = (index: number) => {
    updatePages((current) => {
      const item = current[index];
      if (!item) return current;
      const next = current.slice();
      next.splice(index + 1, 0, { ...item, id: nextId() });
      return next;
    });
  };

  const deletePage = (id: string) => {
    updatePages((current) => current.filter((item) => item.id !== id));
    setSelected((current) => {
      if (!current.has(id)) return current;
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  };

  const addBlankPage = () => {
    const reference = pages[0];
    const blank: PageItem = {
      id: nextId(),
      sourceIndex: null,
      rotation: 0,
      widthPt: reference?.widthPt ?? A4.width,
      heightPt: reference?.heightPt ?? A4.height,
    };
    updatePages((current) => [...current, blank]);
  };

  const toggleSelected = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const reset = () => {
    const initial: PageItem[] = Array.from({ length: pageCount }, (_, index) => ({
      id: nextId(),
      sourceIndex: index,
      rotation: 0,
      widthPt: A4.width,
      heightPt: A4.height,
    }));
    setPages(initial);
    setSelected(new Set());
    invalidate();
    void (async () => {
      for (let index = 0; index < pageCount; index += 1) {
        const item = initial[index];
        try {
          const page = await pdf.doc.getPage(index + 1);
          const viewport = page.getViewport({ scale: 1 });
          setPages((current) =>
            current.map((entry) => (entry.id === item.id ? { ...entry, widthPt: viewport.width, heightPt: viewport.height } : entry)),
          );
        } catch {
          // Keep fallback size.
        }
      }
    })();
  };

  const handleCancel = () => {
    cancelPdfProcessing();
    setBusy(false);
  };

  const handleSave = async () => {
    if (busy || pages.length === 0) return;
    setBusy(true);
    setProgress(0);
    setProgressLabel("Preparing pages…");
    setError(null);
    setResult(null);
    try {
      const ops: AssemblePageOp[] = pages.map((item) =>
        item.sourceIndex === null
          ? { kind: "blank", widthPt: item.widthPt, heightPt: item.heightPt }
          : { kind: "source", pageIndex: item.sourceIndex, rotation: item.rotation },
      );
      const needsSource = pages.some((item) => item.sourceIndex !== null);
      const bytes = needsSource ? await pdf.file.arrayBuffer() : null;
      const assembled = await assemblePdf(bytes, ops, `${baseName} (edited)`, ({ value, label }) => {
        setProgress(value);
        if (label) setProgressLabel(label);
      });
      setResult({
        blob: assembled.blob,
        name: `${baseName}-edited.pdf`,
        pageCount: assembled.pageCount,
        size: assembled.size,
      });
    } catch (cause) {
      const cancelled = cause instanceof Error && (cause as { code?: string }).code === "cancelled";
      if (!cancelled) setError(getErrorMessage(cause, "The edited PDF could not be saved."));
    } finally {
      setBusy(false);
    }
  };

  const handleExtract = async () => {
    if (busy) return;
    const ordered = pages.filter((item) => selected.has(item.id) && item.sourceIndex !== null);
    if (ordered.length === 0) return;
    setBusy(true);
    setProgress(0);
    setProgressLabel("Extracting pages…");
    setError(null);
    setExtractResult(null);
    try {
      const bytes = await pdf.file.arrayBuffer();
      const output = await extractPdfPages(
        bytes,
        [{ name: `${baseName}-extracted.pdf`, pages: ordered.map((item) => (item.sourceIndex as number) + 1) }],
        ({ value, label }) => {
          setProgress(value);
          if (label) setProgressLabel(label);
        },
      );
      const file = output.files[0];
      if (file) setExtractResult({ blob: file.blob, name: file.name, pageCount: file.pageCount, size: file.size });
    } catch (cause) {
      const cancelled = cause instanceof Error && (cause as { code?: string }).code === "cancelled";
      if (!cancelled) setError(getErrorMessage(cause, "The selected pages could not be extracted."));
    } finally {
      setBusy(false);
    }
  };

  const selectedSourceCount = pages.filter((item) => selected.has(item.id) && item.sourceIndex !== null).length;

  return (
    <div className="space-y-4">
      {error && <Alert tone="error" title="The PDF could not be saved">{error}</Alert>}
      {openError && <Alert tone="error" title="Could not open the new PDF">{openError}</Alert>}

      <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
        <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5 lg:sticky lg:top-20">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-paper text-brand">
              <Icon name="file" className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink" title={pdf.name}>{pdf.name}</p>
              <p className="text-[11px] text-ink-faint">{pageCount} source pages · {formatBytes(pdf.size)}</p>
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

          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="secondary" size="sm" icon="plus" onClick={addBlankPage} disabled={busy}>Add blank page</Button>
            <Button variant="secondary" size="sm" icon="rotateLeft" onClick={() => rotateAll(-90)} disabled={busy || pages.length === 0}>
              Rotate all left
            </Button>
            <Button variant="secondary" size="sm" icon="rotateRight" onClick={() => rotateAll(90)} disabled={busy || pages.length === 0}>
              Rotate all right
            </Button>
            <Button variant="secondary" size="sm" icon="undo" onClick={reset} disabled={busy}>Reset pages</Button>
          </div>

          <div className="mt-4 border-t border-line pt-4">
            {busy ? (
              <div className="space-y-2.5">
                <ProgressBar value={progress} label={progressLabel || "Working…"} />
                <Button variant="secondary" size="sm" icon="x" onClick={handleCancel}>Cancel</Button>
              </div>
            ) : (
              <div className="space-y-2">
                <Button className="w-full" size="lg" icon="save" onClick={() => void handleSave()} disabled={pages.length === 0}>
                  Save PDF ({pages.length} page{pages.length === 1 ? "" : "s"})
                </Button>
                <Button
                  variant="secondary"
                  className="w-full"
                  icon="split"
                  onClick={() => void handleExtract()}
                  disabled={selectedSourceCount === 0}
                >
                  {selectedSourceCount === 0
                    ? "Extract selected pages"
                    : `Extract ${selectedSourceCount} selected page${selectedSourceCount === 1 ? "" : "s"}`}
                </Button>
                <button
                  type="button"
                  onClick={() => setSelected(new Set())}
                  disabled={selected.size === 0}
                  className="w-full rounded py-1 text-[11px] font-semibold text-ink-soft underline underline-offset-2 disabled:opacity-40"
                >
                  Clear selection
                </button>
              </div>
            )}
          </div>

          {result && (
            <div className="animate-fade-up mt-4 rounded-2xl border border-ok/30 bg-ok-soft/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-ink">Your edited PDF is ready</h3>
                <Badge tone="ok">{formatBytes(result.size)}</Badge>
              </div>
              <p className="mt-1.5 text-xs text-ink-soft">{result.pageCount} page{result.pageCount === 1 ? "" : "s"} · {result.name}</p>
              <Button className="mt-3 w-full" icon="download" onClick={() => downloadBlob(result.blob, result.name)}>
                Download PDF
              </Button>
            </div>
          )}

          {extractResult && (
            <div className="animate-fade-up mt-3 rounded-2xl border border-ok/30 bg-ok-soft/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-ink">Selected pages extracted</h3>
                <Badge tone="ok">{formatBytes(extractResult.size)}</Badge>
              </div>
              <p className="mt-1.5 text-xs text-ink-soft">{extractResult.pageCount} page{extractResult.pageCount === 1 ? "" : "s"} · {extractResult.name}</p>
              <Button className="mt-3 w-full" icon="download" onClick={() => downloadBlob(extractResult.blob, extractResult.name)}>
                Download extracted PDF
              </Button>
            </div>
          )}

          <p className="mt-3 text-[11px] leading-relaxed text-ink-faint">
            Saving rebuilds the PDF from the source pages in your new order. Text stays selectable, and password-protected
            PDFs must be unlocked before editing.
          </p>
        </section>

        <section aria-label="PDF pages" className="space-y-3">
          <div>
            <h2 className="text-sm font-bold text-ink">
              Pages in the edited PDF <span className="font-medium text-ink-faint">({pages.length})</span>
            </h2>
            <p className="mt-0.5 text-xs text-ink-faint">
              Use the arrows to reorder, rotate or duplicate a page. Tick a page to include it in “Extract selected pages”.
            </p>
          </div>

          {pages.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line-strong bg-card/60 p-6 text-center text-sm text-ink-soft">
              Every page was removed. Use “Reset pages” or “Add blank page” to start again.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
              {pages.map((item, index) => (
                <article key={item.id} className="rounded-xl border border-line bg-card p-2 shadow-card">
                  <div className="relative flex items-center justify-center rounded-lg bg-paper-deep/60 p-2">
                    {item.sourceIndex === null ? (
                      <div className="flex h-[170px] w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-line-strong bg-white text-xs font-semibold text-ink-faint">
                        <Icon name="file" className="h-5 w-5" />
                        Blank page
                        <span className="text-[10px] font-normal">{Math.round(item.widthPt)} × {Math.round(item.heightPt)} pt</span>
                      </div>
                    ) : (
                      <PdfThumbnail
                        doc={pdf.doc}
                        pageNumber={item.sourceIndex + 1}
                        rotation={item.rotation}
                        width={150}
                        height={170}
                        className="h-[170px] w-full"
                      />
                    )}
                    <span className="absolute left-1.5 top-1.5 rounded-md bg-ink/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {index + 1}
                    </span>
                    {item.sourceIndex !== null && (
                      <label className="absolute right-1.5 top-1.5 flex cursor-pointer items-center gap-1 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-ink shadow-sm">
                        <input
                          type="checkbox"
                          checked={selected.has(item.id)}
                          onChange={() => toggleSelected(item.id)}
                          aria-label={`Select page ${index + 1} for extraction`}
                          className="h-3 w-3 accent-[#0c6b52]"
                        />
                        Pick
                      </label>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-1">
                    <span className="truncate pl-1 text-[11px] font-medium text-ink-soft">
                      {item.sourceIndex === null ? "Blank" : `Source p.${item.sourceIndex + 1}`}
                      {` · ${Math.round(item.widthPt)}×${Math.round(item.heightPt)} pt`}
                      {item.rotation ? ` · ${item.rotation}°` : ""}
                    </span>
                    <div className="flex items-center">
                      <IconButton
                        icon="rotateLeft"
                        label={`Rotate page ${index + 1} left`}
                        size="xs"
                        variant="ghost"
                        onClick={() => rotatePage(item.id, -90)}
                        disabled={busy}
                      />
                      <IconButton
                        icon="rotateRight"
                        label={`Rotate page ${index + 1} right`}
                        size="xs"
                        variant="ghost"
                        onClick={() => rotatePage(item.id, 90)}
                        disabled={busy}
                      />
                      <IconButton
                        icon="arrowUp"
                        label={`Move page ${index + 1} earlier`}
                        size="xs"
                        variant="ghost"
                        onClick={() => movePage(index, -1)}
                        disabled={busy || index === 0}
                      />
                      <IconButton
                        icon="arrowDown"
                        label={`Move page ${index + 1} later`}
                        size="xs"
                        variant="ghost"
                        onClick={() => movePage(index, 1)}
                        disabled={busy || index === pages.length - 1}
                      />
                      <IconButton
                        icon="copy"
                        label={`Duplicate page ${index + 1}`}
                        size="xs"
                        variant="ghost"
                        onClick={() => duplicatePage(index)}
                        disabled={busy}
                      />
                      <IconButton
                        icon="trash"
                        label={`Delete page ${index + 1}`}
                        size="xs"
                        variant="ghost"
                        onClick={() => deletePage(item.id)}
                        disabled={busy}
                      />
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
