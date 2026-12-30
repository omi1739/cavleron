"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Alert, Badge, Button, IconButton, ProgressBar, Spinner } from "@/components/ui";
import { Icon } from "@/components/icons";
import { PdfThumbnail } from "@/components/pdf/pdf-thumbnail";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { downloadBlob } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { LIMITS, validatePdfFile } from "@/lib/files";
import { formatBytes, stripExtension } from "@/lib/format";
import { cancelPdfProcessing, mergePdfs } from "@/lib/pdf/client";
import { describePdfOpenError, loadPdfJs } from "@/lib/pdf/pdfjs";
import type { MergePagePayload, MergeSourcePayload } from "@/lib/pdf/types";

const ACCEPT = "application/pdf,.pdf";

interface SourceDoc {
  id: string;
  name: string;
  size: number;
  pageCount: number;
  file: File;
  pdf: PDFDocumentProxy;
}

interface MergePage {
  id: string;
  docId: string;
  /** 1-based page number in the source document. */
  pageNumber: number;
  /** Extra clockwise rotation: 0, 90, 180 or 270. */
  rotation: number;
}

interface MergeResult {
  blob: Blob;
  pageCount: number;
  size: number;
  signature: string;
  filename: string;
}

let docCounter = 0;
let pageCounter = 0;
const nextDocId = () => `doc-${(docCounter += 1)}`;
const nextPageId = () => `page-${(pageCounter += 1)}`;

function PageCard({
  page,
  index,
  total,
  doc,
  busy,
  onMove,
  onRotate,
  onRemove,
}: {
  page: MergePage;
  index: number;
  total: number;
  doc: SourceDoc;
  busy: boolean;
  onMove: (direction: -1 | 1) => void;
  onRotate: (delta: number) => void;
  onRemove: () => void;
}) {
  return (
    <article className="flex flex-col rounded-2xl border border-line bg-card p-2.5 shadow-card">
      <div className="relative flex h-36 items-center justify-center overflow-hidden rounded-xl border border-line bg-paper-deep/60">
        <PdfThumbnail doc={doc.pdf} pageNumber={page.pageNumber} rotation={page.rotation} width={150} height={132} />
        <span className="absolute left-1.5 top-1.5 rounded-md bg-ink/85 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">
          {index + 1}
        </span>
        {page.rotation !== 0 && (
          <span className="absolute right-1.5 top-1.5 rounded-md bg-card/95 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-soft shadow-sm">
            {page.rotation}°
          </span>
        )}
      </div>

      <p className="mt-2 truncate text-xs font-bold text-ink" title={doc.name}>
        {doc.name}
      </p>
      <p className="mt-0.5 text-[11px] text-ink-faint">
        Page {page.pageNumber} of {doc.pageCount}
      </p>

      <div className="mt-2 flex items-center justify-between gap-1">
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
            label={`Remove page ${index + 1} from the merge`}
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

export function PdfMergeTool() {
  const [docs, setDocs] = useState<SourceDoc[]>([]);
  const [pages, setPages] = useState<MergePage[]>([]);
  const [issues, setIssues] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [result, setResult] = useState<MergeResult | null>(null);

  const cancelRef = useRef(false);
  const docsRef = useRef<SourceDoc[]>([]);

  useEffect(() => {
    docsRef.current = docs;
  }, [docs]);

  // Release PDF.js documents when the tool unmounts.
  useEffect(() => {
    return () => {
      for (const doc of docsRef.current) {
        void doc.pdf.loadingTask.destroy().catch(() => undefined);
      }
    };
  }, []);

  const docById = useMemo(() => new Map(docs.map((doc) => [doc.id, doc])), [docs]);

  const signature = useMemo(
    () => JSON.stringify(pages.map((page) => `${page.docId}#${page.pageNumber}:${page.rotation}`)),
    [pages],
  );

  const resultOutdated = result !== null && result.signature !== signature;
  const busy = running || adding;

  const addFiles = async (files: File[]) => {
    if (files.length === 0 || adding || running) return;
    setIssues([]);
    setError(null);
    setAdding(true);

    const newIssues: string[] = [];
    let nextDocs = docs;
    let nextPages = pages;

    for (const file of files) {
      if (nextDocs.length >= LIMITS.MAX_PDF_FILES) {
        newIssues.push(
          `You can combine up to ${LIMITS.MAX_PDF_FILES} PDFs at once. Remove a file before adding more.`,
        );
        break;
      }
      setLoadingLabel(`Reading “${file.name}”…`);
      try {
        const validated = await validatePdfFile(file);
        const pdfjs = await loadPdfJs();
        const task = pdfjs.getDocument({ data: new Uint8Array(validated.bytes) });
        const pdf = await task.promise;
        const pageCount = pdf.numPages;

        if (nextPages.length + pageCount > LIMITS.MAX_PDF_PAGES) {
          await pdf.loadingTask.destroy().catch(() => undefined);
          newIssues.push(
            `“${file.name}” has ${pageCount} page${pageCount === 1 ? "" : "s"}. Adding it would make ${
              nextPages.length + pageCount
            } pages — the limit is ${LIMITS.MAX_PDF_PAGES}. Remove some pages first, then add this PDF.`,
          );
          continue;
        }

        const doc: SourceDoc = {
          id: nextDocId(),
          name: file.name,
          size: file.size,
          pageCount,
          file,
          pdf,
        };
        const newPages: MergePage[] = Array.from({ length: pageCount }, (_, index) => ({
          id: nextPageId(),
          docId: doc.id,
          pageNumber: index + 1,
          rotation: 0,
        }));

        nextDocs = [...nextDocs, doc];
        nextPages = [...nextPages, ...newPages];
        setDocs(nextDocs);
        setPages(nextPages);
        setResult(null);
      } catch (err) {
        newIssues.push(describePdfOpenError(err, file.name));
      }
    }

    if (newIssues.length > 0) setIssues(newIssues);
    setAdding(false);
    setLoadingLabel("");
  };

  const movePage = (index: number, direction: -1 | 1) => {
    setPages((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const rotatePage = (id: string, delta: number) => {
    setPages((current) =>
      current.map((page) =>
        page.id === id ? { ...page, rotation: (((page.rotation + delta) % 360) + 360) % 360 } : page,
      ),
    );
  };

  const removePage = (id: string) => {
    setPages((current) => current.filter((page) => page.id !== id));
  };

  const removeDoc = (id: string) => {
    const doc = docs.find((item) => item.id === id);
    if (doc) void doc.pdf.loadingTask.destroy().catch(() => undefined);
    setDocs((current) => current.filter((item) => item.id !== id));
    setPages((current) => current.filter((page) => page.docId !== id));
  };

  const resetOrder = () => {
    setPages(
      docs.flatMap((doc) =>
        Array.from({ length: doc.pageCount }, (_, index) => ({
          id: nextPageId(),
          docId: doc.id,
          pageNumber: index + 1,
          rotation: 0,
        })),
      ),
    );
  };

  const clearAll = () => {
    cancelRef.current = true;
    cancelPdfProcessing();
    setRunning(false);
    for (const doc of docs) void doc.pdf.loadingTask.destroy().catch(() => undefined);
    setDocs([]);
    setPages([]);
    setIssues([]);
    setResult(null);
    setError(null);
  };

  const handleCancel = () => {
    cancelRef.current = true;
    cancelPdfProcessing();
    setRunning(false);
  };

  const handleMerge = async () => {
    if (busy || docs.length === 0 || pages.length === 0) return;
    setError(null);
    setResult(null);
    cancelRef.current = false;
    setRunning(true);
    setProgress(0);
    setProgressLabel("Reading PDFs…");
    const signatureAtStart = signature;

    try {
      // Only send the documents that still have pages in the merge.
      const usedIds: string[] = [];
      for (const page of pages) {
        if (!usedIds.includes(page.docId)) usedIds.push(page.docId);
      }

      const payloadDocs: MergeSourcePayload[] = [];
      for (let index = 0; index < usedIds.length; index += 1) {
        if (cancelRef.current) return;
        const doc = docById.get(usedIds[index]);
        if (!doc) throw new Error("A source PDF is missing from this merge. Remove its pages and try again.");
        setProgressLabel(`Reading “${doc.name}”…`);
        const bytes = await doc.file.arrayBuffer();
        if (cancelRef.current) return;
        payloadDocs.push({ id: doc.id, name: doc.name, bytes, pageCount: doc.pageCount });
        setProgress(Math.round(((index + 1) / usedIds.length) * 8));
      }

      const payloadPages: MergePagePayload[] = pages.map((page) => ({
        docId: page.docId,
        pageNumber: page.pageNumber,
        rotation: page.rotation,
      }));

      const exported = await mergePdfs(payloadDocs, payloadPages, ({ value, label }) => {
        setProgress(value);
        if (label) setProgressLabel(label);
      });
      if (cancelRef.current) return;

      const firstDoc = docById.get(usedIds[0]);
      setResult({
        blob: exported.blob,
        pageCount: exported.pageCount,
        size: exported.size,
        signature: signatureAtStart,
        filename: `${stripExtension(firstDoc?.name ?? "document")}-merged.pdf`,
      });
    } catch (err) {
      const cancelled = err instanceof Error && (err as { code?: string }).code === "cancelled";
      if (!cancelled && !cancelRef.current) {
        setError(getErrorMessage(err, "The PDFs could not be merged. Try removing the file that failed and adding it again."));
      }
    } finally {
      setRunning(false);
    }
  };

  const handleDownload = () => {
    if (!result) return;
    downloadBlob(result.blob, result.filename);
  };

  return (
    <div className="space-y-4">
      {error && (
        <Alert tone="error" title="Could not merge the PDFs">
          {error}
        </Alert>
      )}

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

      {docs.length === 0 ? (
        <div className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
          <FileDropzone
            accept={ACCEPT}
            multiple
            onFiles={(files) => void addFiles(files)}
            title={adding ? loadingLabel || "Reading PDF…" : "Drop PDF files here, or tap to choose them"}
            hint="PDF only · up to 100 MB each · up to 20 PDFs and 1,500 pages in total"
            icon="merge"
            disabled={adding}
          />
          {adding && (
            <p className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-ink-soft">
              <Spinner className="h-4 w-4 text-brand" />
              {loadingLabel || "Reading PDF…"}
            </p>
          )}
          <ul className="mt-4 grid gap-2 text-sm text-ink-soft sm:grid-cols-3">
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Preview every page before you export
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Reorder, rotate or remove pages freely
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 shrink-0 text-brand" /> Merged on your device — not uploaded
            </li>
          </ul>
          <p className="mt-4 rounded-xl border border-line bg-paper/70 px-3.5 py-2.5 text-xs leading-relaxed text-ink-faint">
            Password-protected PDFs cannot be opened here. Remove the password in a PDF app you trust, then add the
            unlocked copy.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
          {/* Files + export */}
          <section
            aria-label="Files and export"
            className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-5 lg:sticky lg:top-20"
          >
            <FileDropzone
              accept={ACCEPT}
              multiple
              compact
              onFiles={(files) => void addFiles(files)}
              title={adding ? loadingLabel || "Reading PDF…" : "Add more PDFs"}
              hint={`Up to ${LIMITS.MAX_PDF_FILES} PDFs · 100 MB each · ${LIMITS.MAX_PDF_PAGES} pages total`}
              icon="plus"
              disabled={busy}
            />

            <div className="mt-4">
              <h2 className="text-[13px] font-semibold text-ink">
                Source files <span className="font-normal text-ink-faint">({docs.length})</span>
              </h2>
              <ul className="mt-2 space-y-2">
                {docs.map((doc) => (
                  <li
                    key={doc.id}
                    className="flex items-center gap-2 rounded-xl border border-line bg-paper/60 px-2.5 py-2"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-card text-brand">
                      <Icon name="file" className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-ink" title={doc.name}>
                        {doc.name}
                      </p>
                      <p className="text-[11px] text-ink-faint">
                        {doc.pageCount} page{doc.pageCount === 1 ? "" : "s"} · {formatBytes(doc.size)}
                      </p>
                    </div>
                    <IconButton
                      icon="trash"
                      label={`Remove ${doc.name} and its pages`}
                      variant="ghost"
                      size="xs"
                      onClick={() => removeDoc(doc.id)}
                      disabled={busy}
                    />
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
                Removing a source file removes its pages from the merge. You can also remove single pages on the right.
              </p>
            </div>

            <div className="mt-4 border-t border-line pt-4">
              {running ? (
                <div className="space-y-2.5">
                  <ProgressBar value={progress} label={progressLabel || "Merging PDFs…"} />
                  <Button variant="secondary" size="sm" icon="x" onClick={handleCancel}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <div className="space-y-2">
                  <Button
                    className="w-full"
                    size="lg"
                    icon="merge"
                    onClick={() => void handleMerge()}
                    disabled={busy || pages.length === 0}
                  >
                    Merge {pages.length} page{pages.length === 1 ? "" : "s"}
                  </Button>
                  <div className="flex gap-2">
                    <Button
                      className="flex-1"
                      variant="secondary"
                      size="sm"
                      icon="undo"
                      onClick={resetOrder}
                      disabled={busy}
                    >
                      Reset order
                    </Button>
                    <Button
                      className="flex-1"
                      variant="ghost"
                      size="sm"
                      icon="x"
                      onClick={clearAll}
                      disabled={busy && !running}
                    >
                      Clear all
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {result && (
              <div className="animate-fade-up mt-4 rounded-2xl border border-ok/30 bg-ok-soft/40 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-2 text-sm font-bold text-ink">
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-ok-soft text-ok">
                      <Icon name="check" className="h-3.5 w-3.5" />
                    </span>
                    Your merged PDF is ready
                  </h3>
                  <Badge tone="ok">PDF</Badge>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-ink-soft">
                  {result.pageCount} page{result.pageCount === 1 ? "" : "s"} · {formatBytes(result.size)}
                </p>
                <p className="mt-1 truncate text-[11px] text-ink-faint" title={result.filename}>
                  {result.filename}
                </p>
                {resultOutdated && (
                  <p className="mt-2 text-xs font-medium leading-relaxed text-accent-deep">
                    The page list changed after this PDF was made. Merge again to apply the changes.
                  </p>
                )}
                <Button className="mt-3 w-full" icon="download" onClick={handleDownload}>
                  Download PDF
                </Button>
              </div>
            )}
          </section>

          {/* Page grid */}
          <section aria-label="Pages in the merged PDF" className="space-y-4">
            {adding && (
              <Alert tone="info">
                <span className="inline-flex items-center gap-2">
                  <Spinner className="h-4 w-4" />
                  {loadingLabel || "Reading PDF…"}
                </span>
              </Alert>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-ink">
                  Pages in the final PDF <span className="font-medium text-ink-faint">({pages.length})</span>
                </h2>
                <p className="mt-0.5 text-xs text-ink-faint">
                  Use the arrows to change the order. Preview thumbnails appear as you scroll.
                </p>
              </div>
            </div>

            {pages.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line-strong bg-card/60 p-6 text-center text-sm text-ink-soft">
                All pages were removed. Add a PDF or restore the order with{" "}
                <button
                  type="button"
                  onClick={resetOrder}
                  className="font-semibold text-brand underline decoration-brand/30 underline-offset-2"
                >
                  Reset order
                </button>
                .
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
                {pages.map((page, index) => {
                  const doc = docById.get(page.docId);
                  if (!doc) return null;
                  return (
                    <PageCard
                      key={page.id}
                      page={page}
                      index={index}
                      total={pages.length}
                      doc={doc}
                      busy={busy}
                      onMove={(direction) => movePage(index, direction)}
                      onRotate={(delta) => rotatePage(page.id, delta)}
                      onRemove={() => removePage(page.id)}
                    />
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
