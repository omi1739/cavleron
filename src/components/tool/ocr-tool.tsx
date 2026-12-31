"use client";

import { useEffect, useRef, useState } from "react";
import { FileDropzone } from "@/components/tool/file-dropzone";
import { Alert, Button, Divider, Field, ProgressBar, Segmented } from "@/components/ui";
import { downloadText } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { LIMITS, inspectImage, sniffBlob, validateImageFile, validatePdfFile } from "@/lib/files";
import { formatBytes } from "@/lib/format";
import { useObjectUrl } from "@/lib/hooks/use-object-url";
import { parsePageRanges } from "@/lib/pdf/pages";
import { loadPdfJs } from "@/lib/pdf/pdfjs";
import { releaseCanvas, renderPdfPageToCanvas } from "@/lib/pdf/render";

type OcrLanguage = "eng" | "ben" | "eng+ben";

const MAX_OCR_PDF_PAGES = 25;
const OCR_PDF_DPI = 200;

interface TesseractWorkerHandle {
  recognize: (image: HTMLCanvasElement | File | Blob) => Promise<{ data: { text: string; confidence: number } }>;
  terminate: () => Promise<unknown>;
}

interface LoadedSource {
  file: File;
  kind: "image" | "pdf";
  pageCount: number;
}

export function OcrTool() {
  const [source, setSource] = useState<LoadedSource | null>(null);
  const [language, setLanguage] = useState<OcrLanguage>("eng");
  const [pageSelection, setPageSelection] = useState("");
  const [outputText, setOutputText] = useState("");
  const [confidence, setConfidence] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const workerRef = useRef<TesseractWorkerHandle | null>(null);
  const cancelledRef = useRef(false);
  /** Bumped on every new run and on cancel, so an old run can never write state. */
  const runRef = useRef(0);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);

  const previewUrl = useObjectUrl(source?.kind === "image" ? source.file : null);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      runRef.current += 1;
      renderTaskRef.current?.cancel();
      void workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  async function handleFiles(files: File[]) {
    const file = files[0];
    if (!file || busy) return;
    setError(null);
    setOutputText("");
    setConfidence(null);
    setProgress(0);
    setProgressLabel("");

    try {
      const kind = await sniffBlob(file);
      if (kind === "pdf") {
        const validated = await validatePdfFile(file);
        const pdfjs = await loadPdfJs();
        const loadingTask = pdfjs.getDocument({ data: validated.bytes });
        const doc = await loadingTask.promise;
        const pageCount = doc.numPages;
        await loadingTask.destroy();
        setSource({ file, kind: "pdf", pageCount });
        setPageSelection(pageCount > MAX_OCR_PDF_PAGES ? `1-${MAX_OCR_PDF_PAGES}` : `1-${pageCount}`);
      } else if (kind === "jpeg" || kind === "png" || kind === "webp") {
        await validateImageFile(file);
        // Same pixel/dimension limits as every other image tool, enforced
        // before the OCR engine decodes the file.
        await inspectImage(file, kind);
        setSource({ file, kind: "image", pageCount: 1 });
        setPageSelection("");
      } else {
        setError("Unsupported file type. Choose a JPG, PNG, WebP image or a PDF document.");
      }
    } catch (err) {
      setSource(null);
      setError(getErrorMessage(err, "This file could not be opened for text recognition."));
    }
  }

  async function handleExtract() {
    if (!source) return;
    const runId = runRef.current + 1;
    runRef.current = runId;
    cancelledRef.current = false;
    /** True while this run is still the current one and has not been cancelled. */
    const alive = () => !cancelledRef.current && runId === runRef.current;
    setBusy(true);
    setError(null);
    setOutputText("");
    setConfidence(null);
    setProgress(2);
    setProgressLabel("Loading OCR engine…");

    let pdfTask: ReturnType<Awaited<ReturnType<typeof loadPdfJs>>["getDocument"]> | null = null;
    let pdfDoc: Awaited<ReturnType<Awaited<ReturnType<typeof loadPdfJs>>["getDocument"]>["promise"]> | null = null;
    let worker: TesseractWorkerHandle | null = null;

    try {
      let targetPages: number[] = [1];
      if (source.kind === "pdf") {
        const parsed = parsePageRanges(pageSelection.trim() || `1-${Math.min(source.pageCount, MAX_OCR_PDF_PAGES)}`, source.pageCount);
        if (parsed.error) {
          throw new Error(parsed.error);
        }
        if (parsed.pages.length > MAX_OCR_PDF_PAGES) {
          throw new Error(
            `Please select at most ${MAX_OCR_PDF_PAGES} PDF pages at a time so your browser stays responsive.`,
          );
        }
        targetPages = parsed.pages;
      }

      const tesseract = await import("tesseract.js");
      if (!alive()) return;

      const langCount = language === "eng+ben" ? 2 : 1;
      setProgress(6);
      setProgressLabel(
        langCount === 2 ? "Loading English & Bangla language models…" : "Loading language model…",
      );

      worker = (await tesseract.createWorker(language, 1, {
        workerPath: "/vendor/tesseract/worker.min.js",
        corePath: "/vendor/tesseract/core",
        langPath: "/vendor/tesseract/lang",
        gzip: true,
        workerBlobURL: false,
        logger: (message: { status?: string; progress?: number }) => {
          if (!alive()) return;
          if (message.status === "recognizing text" && typeof message.progress === "number") {
            setProgress((current) => Math.max(current, Math.min(98, Math.round(12 + message.progress! * 84))));
          }
        },
      })) as unknown as TesseractWorkerHandle;

      // The run may have been cancelled while the model was still loading.
      if (!alive()) {
        await worker.terminate();
        return;
      }
      workerRef.current = worker;

      if (source.kind === "image") {
        setProgress(15);
        setProgressLabel("Reading image text…");
        const { data } = await worker.recognize(source.file);
        if (!alive()) return;
        setOutputText(data.text.trim());
        setConfidence(Number.isFinite(data.confidence) ? Math.round(data.confidence) : null);
        setProgress(100);
        setProgressLabel("Done");
      } else {
        const bytes = await source.file.arrayBuffer();
        const pdfjs = await loadPdfJs();
        pdfTask = pdfjs.getDocument({ data: bytes });
        pdfDoc = await pdfTask.promise;
        const sections: string[] = [];
        let confSum = 0;

        for (let index = 0; index < targetPages.length; index += 1) {
          if (!alive()) return;
          const pageNumber = targetPages[index];
          const basePct = 12 + (index / targetPages.length) * 84;
          setProgress(Math.round(basePct));
          setProgressLabel(`Reading page ${pageNumber} (${index + 1} of ${targetPages.length})…`);

          const page = await pdfDoc.getPage(pageNumber);
          const canvas = await renderPdfPageToCanvas(page, {
            dpi: OCR_PDF_DPI,
            whiteBackground: true,
            onTask: (task) => {
              renderTaskRef.current = task;
            },
            isCancelled: () => !alive(),
          });
          try {
            const { data } = await worker.recognize(canvas);
            if (!alive()) return;
            const text = data.text.trim();
            sections.push(targetPages.length > 1 ? `--- Page ${pageNumber} ---\n${text}` : text);
            confSum += Number.isFinite(data.confidence) ? data.confidence : 0;
          } finally {
            releaseCanvas(canvas);
            page.cleanup();
          }
        }

        if (!alive()) return;
        setOutputText(sections.join("\n\n"));
        setConfidence(targetPages.length > 0 ? Math.round(confSum / targetPages.length) : null);
        setProgress(100);
        setProgressLabel("Done");
      }
    } catch (err) {
      if (alive()) {
        setError(getErrorMessage(err, "Text recognition failed. Try a clearer image or a different language setting."));
      }
    } finally {
      if (pdfTask) await pdfTask.destroy().catch(() => undefined);
      if (worker) {
        await worker.terminate().catch(() => undefined);
        if (workerRef.current === worker) workerRef.current = null;
      }
      // Only the run that is still current may touch the shared UI state.
      if (runId === runRef.current) {
        renderTaskRef.current = null;
        setBusy(false);
      }
    }
  }

  function handleCancel() {
    cancelledRef.current = true;
    // Invalidate the in-flight run: it stops at its next checkpoint (a run
    // waiting for the OCR engine to load terminates it as soon as it resolves).
    runRef.current += 1;
    renderTaskRef.current?.cancel();
    if (workerRef.current) {
      void workerRef.current.terminate().catch(() => undefined);
      workerRef.current = null;
    }
    setBusy(false);
    setProgress(0);
    setProgressLabel("");
  }

  function handleReset() {
    handleCancel();
    setSource(null);
    setOutputText("");
    setConfidence(null);
    setError(null);
    setPageSelection("");
  }

  async function handleCopy() {
    if (!outputText) return;
    try {
      await navigator.clipboard.writeText(outputText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be blocked.
    }
  }

  const wordCount = outputText.trim() ? outputText.trim().split(/\s+/).length : 0;

  return (
    <div className="space-y-6">
      <FileDropzone
        accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
        title="Drop an image or PDF here, or click to choose"
        hint={`JPG, PNG, WebP (up to ${formatBytes(LIMITS.MAX_IMAGE_BYTES)}) or PDF (up to ${formatBytes(LIMITS.MAX_PDF_BYTES)}). OCR runs locally with Tesseract.js — language models are loaded from this site only when you start.`}
        onFiles={handleFiles}
        disabled={busy}
      />

      {error && (
        <Alert tone="error" title="OCR error">
          {error}
        </Alert>
      )}

      {source && (
        <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className="space-y-4 rounded-2xl border border-line bg-card p-5 shadow-soft">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{source.file.name}</p>
                <p className="text-xs text-ink-faint">
                  {source.kind === "pdf" ? `PDF · ${source.pageCount} pages` : "Image"} · {formatBytes(source.file.size)}
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={handleReset} disabled={busy}>
                Clear
              </Button>
            </div>

            {previewUrl && (
              <div className="flex max-h-56 items-center justify-center overflow-hidden rounded-xl border border-line bg-paper p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={previewUrl} alt={source.file.name} className="max-h-52 w-auto object-contain" />
              </div>
            )}

            <Divider />

            <Field
              label="Document language"
              hint="Bangla + English loads both language models from this site once and caches them for offline use."
            >
              <Segmented
                ariaLabel="OCR language"
                size="sm"
                value={language}
                onChange={setLanguage}
                options={[
                  { value: "eng", label: "English" },
                  { value: "ben", label: "Bangla" },
                  { value: "eng+ben", label: "Both" },
                ]}
              />
            </Field>

            {source.kind === "pdf" && (
              <Field
                label="Pages to scan"
                htmlFor="ocr-pages"
                hint={`e.g. 1-3, 5 (up to ${MAX_OCR_PDF_PAGES} pages per run).`}
              >
                <input
                  id="ocr-pages"
                  type="text"
                  value={pageSelection}
                  onChange={(event) => setPageSelection(event.target.value)}
                  disabled={busy}
                  placeholder={`1-${Math.min(source.pageCount, MAX_OCR_PDF_PAGES)}`}
                  className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 font-mono text-sm text-ink outline-none focus:border-brand"
                />
              </Field>
            )}

            <Button className="w-full" icon="ocr" onClick={handleExtract} disabled={busy}>
              {busy ? "Extracting text…" : "Extract text"}
            </Button>

            {busy && (
              <div className="space-y-2 rounded-xl border border-line bg-paper p-3.5">
                <ProgressBar value={progress} label={progressLabel || "Processing…"} />
                <Button variant="ghost" size="sm" onClick={handleCancel}>
                  Cancel
                </Button>
              </div>
            )}
          </div>

          <div className="space-y-4 rounded-2xl border border-line bg-card p-5 shadow-soft sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-ink">Extracted text (editable)</h2>
                <p className="text-xs text-ink-faint">
                  {wordCount} words
                  {confidence !== null ? ` · Estimated confidence: ${confidence}%` : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={handleCopy} disabled={!outputText}>
                  {copied ? "Copied" : "Copy text"}
                </Button>
                <Button
                  size="sm"
                  icon="download"
                  onClick={() =>
                    downloadText(outputText, `${source.file.name.replace(/\.[^.]+$/, "")}-ocr.txt`)
                  }
                  disabled={!outputText}
                >
                  Download .txt
                </Button>
              </div>
            </div>

            <textarea
              aria-label="Extracted text"
              rows={14}
              value={outputText}
              onChange={(event) => setOutputText(event.target.value)}
              placeholder={
                busy
                  ? "Recognising text — this can take a few seconds per page on mobile devices…"
                  : "Press Extract text to run OCR. You can review and edit the result here before copying or downloading."
              }
              className="w-full rounded-xl border border-line-strong bg-paper px-3.5 py-3 text-sm leading-relaxed text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
            />

            <Alert tone="info" title="Review before using">
              Automatic OCR can misread handwriting, blurry scans, low-contrast photos or decorative fonts. Always
              proofread the extracted text, especially numbers, names and Bangla conjuncts.
            </Alert>
          </div>
        </div>
      )}
    </div>
  );
}
