"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Alert, Button, Divider, Field, ProgressBar, Segmented, Toggle } from "@/components/ui";
import { downloadBlob } from "@/lib/download";
import { getErrorMessage } from "@/lib/errors";
import { formatBytes } from "@/lib/format";
import { cancelPdfProcessing, createTextPdf } from "@/lib/pdf/client";
import {
  TEXT_PDF_LIMITS,
  type TextPdfOrientation,
  type TextPdfPageSize,
} from "@/lib/textpdf/layout";

const SAMPLE_TEXT = `Student Toolkit — Notes & Handout

This document was created directly in your browser with selectable English and Bangla text.

বাংলা নমুনা:
শিক্ষা ও গবেষণার জন্য বিনামূল্যে ব্যবহারযোগ্য একটি সহজ টুলকিট।`;

export function TextToPdfTool() {
  const [title, setTitle] = useState("Notes");
  const [text, setText] = useState(SAMPLE_TEXT);
  const [pageSize, setPageSize] = useState<TextPdfPageSize>("a4");
  const [orientation, setOrientation] = useState<TextPdfOrientation>("portrait");
  const [marginMm, setMarginMm] = useState(18);
  const [fontSize, setFontSize] = useState(11);
  const [lineHeight, setLineHeight] = useState(1.55);
  const [bold, setBold] = useState(false);
  const [pageNumbers, setPageNumbers] = useState(true);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    blob: Blob;
    pageCount: number;
    size: number;
    replacedCharacters: string[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Any change to the text, the title or a layout setting invalidates the
  // current result, so the "PDF is ready" banner and the downloaded file can
  // never disagree with what is on screen.
  useEffect(() => {
    setResult(null);
  }, [title, text, pageSize, orientation, marginMm, fontSize, lineHeight, bold, pageNumbers]);

  async function handleImportText(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("Text files must be under 2 MB.");
      return;
    }
    try {
      const content = await file.text();
      setText(content);
      setTitle(file.name.replace(/\.[^.]+$/, "") || "Notes");
      setError(null);
      setResult(null);
    } catch {
      setError("Could not read that text file.");
    }
  }

  async function handleBuild() {
    if (!text.trim()) {
      setError("Enter or paste some text before creating a PDF.");
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    setProgress(2);
    setProgressLabel("Starting…");
    try {
      const output = await createTextPdf(
        {
          text,
          title: title.trim() || "Document",
          options: { pageSize, orientation, marginMm, fontSize, lineHeight, pageNumbers, bold },
        },
        (update) => {
          setProgress(update.value);
          if (update.label) setProgressLabel(update.label);
        },
      );
      setResult(output);
    } catch (err) {
      const msg = getErrorMessage(err, "Could not create the PDF.");
      if (msg !== "Processing was cancelled.") setError(msg);
    } finally {
      setBusy(false);
    }
  }

  function handleCancel() {
    cancelPdfProcessing();
    setBusy(false);
    setProgress(0);
    setProgressLabel("");
  }

  function handleDownload() {
    if (!result) return;
    const base = title.trim().replace(/\s+/g, "-").toLowerCase() || "document";
    downloadBlob(result.blob, `${base}.pdf`);
  }

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-5 rounded-2xl border border-line bg-card p-5 shadow-soft sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Field label="Document title" htmlFor="t2p-title" className="min-w-[200px] flex-1">
            <input
              id="t2p-title"
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Assignment notes"
              className="h-10 w-full rounded-xl border border-line-strong bg-paper px-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
            />
          </Field>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,text/plain,text/markdown"
              onChange={handleImportText}
              className="hidden"
            />
            <Button variant="secondary" icon="upload" onClick={() => fileInputRef.current?.click()}>
              Import .txt / .md
            </Button>
          </div>
        </div>

        <Field
          label="Text content"
          htmlFor="t2p-text"
          labelExtra={<span className="text-xs tabular-nums text-ink-faint">{wordCount} words</span>}
          hint="English uses Helvetica; Bangla automatically embeds Noto Sans Bengali locally inside your browser."
        >
          <textarea
            id="t2p-text"
            rows={12}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setResult(null);
            }}
            placeholder="Paste or type your notes here…"
            className="w-full rounded-xl border border-line-strong bg-paper px-3.5 py-2.5 text-sm leading-relaxed text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          />
        </Field>

        {error && (
          <Alert tone="error" title="Could not build PDF">
            {error}
          </Alert>
        )}

        {busy && (
          <div className="space-y-2 rounded-xl border border-line bg-paper p-4">
            <ProgressBar value={progress} label={progressLabel || "Building PDF…"} />
            <Button variant="ghost" size="sm" onClick={handleCancel}>
              Cancel
            </Button>
          </div>
        )}

        {result && (
          <div className="space-y-3">
            <Alert
              tone="success"
              title="PDF is ready"
              action={
                <Button size="sm" icon="download" onClick={handleDownload}>
                  Download PDF
                </Button>
              }
            >
              {result.pageCount} {result.pageCount === 1 ? "page" : "pages"} · {formatBytes(result.size)} · selectable
              text.
            </Alert>
            {result.replacedCharacters.length > 0 && (
              <Alert tone="warning" title="Some characters could not be drawn">
                These characters were replaced with <code className="font-mono">?</code> because neither Helvetica nor
                Noto Sans Bengali includes them:{" "}
                <span className="font-mono font-semibold">{result.replacedCharacters.join(" ")}</span>
              </Alert>
            )}
          </div>
        )}
      </div>

      <aside className="space-y-4">
        <div className="space-y-4 rounded-2xl border border-line bg-card p-5 shadow-soft">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">Page settings</p>

          <Field label="Page size">
            <Segmented
              ariaLabel="Page size"
              size="sm"
              value={pageSize}
              onChange={setPageSize}
              options={[
                { value: "a4", label: "A4" },
                { value: "letter", label: "Letter" },
                { value: "a3", label: "A3" },
              ]}
            />
          </Field>

          <Field label="Orientation">
            <Segmented
              ariaLabel="Orientation"
              size="sm"
              value={orientation}
              onChange={setOrientation}
              options={[
                { value: "portrait", label: "Portrait" },
                { value: "landscape", label: "Landscape" },
              ]}
            />
          </Field>

          <Divider />

          <Field label={`Margin: ${marginMm} mm`} htmlFor="t2p-margin">
            <input
              id="t2p-margin"
              type="range"
              min={TEXT_PDF_LIMITS.minMarginMm}
              max={TEXT_PDF_LIMITS.maxMarginMm}
              step={2}
              value={marginMm}
              onChange={(event) => setMarginMm(Number(event.target.value))}
              className="w-full accent-brand"
            />
          </Field>

          <Field label={`Font size: ${fontSize} pt`} htmlFor="t2p-font-size">
            <input
              id="t2p-font-size"
              type="range"
              min={TEXT_PDF_LIMITS.minFontSize}
              max={TEXT_PDF_LIMITS.maxFontSize}
              step={1}
              value={fontSize}
              onChange={(event) => setFontSize(Number(event.target.value))}
              className="w-full accent-brand"
            />
          </Field>

          <Field label={`Line height: ${lineHeight.toFixed(2)}`} htmlFor="t2p-line-height">
            <input
              id="t2p-line-height"
              type="range"
              min={TEXT_PDF_LIMITS.minLineHeight}
              max={TEXT_PDF_LIMITS.maxLineHeight}
              step={0.05}
              value={lineHeight}
              onChange={(event) => setLineHeight(Number(event.target.value))}
              className="w-full accent-brand"
            />
          </Field>

          <div className="space-y-2.5 pt-1">
            <Toggle id="t2p-bold" checked={bold} onChange={setBold} label="Bold text" />
            <Toggle id="t2p-pages" checked={pageNumbers} onChange={setPageNumbers} label="Add page numbers" />
          </div>

          <Divider />

          <Button className="w-full" icon="file" onClick={handleBuild} disabled={busy || !text.trim()}>
            {busy ? "Creating PDF…" : "Create PDF"}
          </Button>
        </div>
      </aside>
    </div>
  );
}
