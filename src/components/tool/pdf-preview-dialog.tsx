"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons";
import { Spinner } from "@/components/ui";
import { cx } from "@/lib/cx";
import { downloadBlob } from "@/lib/download";
import { formatBytes } from "@/lib/format";
import { describePdfOpenError, loadPdfJs } from "@/lib/pdf/pdfjs";
import { canvasToBlob, releaseCanvas, renderPdfPageToCanvas } from "@/lib/pdf/render";

export interface PdfPreviewDialogProps {
  blob: Blob;
  filename: string;
  pageCount: number;
  onClose: () => void;
}

const BUTTON_BASE =
  "inline-flex select-none items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-55";

/**
 * Full-screen "see it as a PDF" viewer for captured scan pages. The real PDF
 * that will be downloaded is rendered page by page with PDF.js, so what you
 * see is exactly the file you get. Works on phones where embedded PDF frames
 * are unreliable, and keeps Download / Open in new tab one tap away.
 */
export function PdfPreviewDialog({ blob, filename, pageCount, onClose }: PdfPreviewDialogProps) {
  const [mounted, setMounted] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const [rendering, setRendering] = useState(true);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const urlsRef = useRef<string[]>([]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [mounted, onClose]);

  useEffect(() => {
    if (!mounted) return;
    let alive = true;
    const objectUrl = URL.createObjectURL(blob);
    setPdfUrl(objectUrl);
    setPages([]);
    setRendering(true);
    setProgress(0);
    setError(null);
    urlsRef.current = [];
    let loadedTask: { destroy: () => Promise<void> } | null = null;
    const renderedUrls: string[] = [];
    urlsRef.current = renderedUrls;

    void (async () => {
      try {
        const pdfjs = await loadPdfJs();
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (!alive) return;
        const loadingTask = pdfjs.getDocument({ data: bytes });
        loadedTask = loadingTask;
        const pdfDocument = await loadingTask.promise;
        if (!alive) return;
        const total = pdfDocument.numPages;
        for (let index = 0; index < total; index += 1) {
          if (!alive) break;
          setProgress(Math.round((index / Math.max(1, total)) * 100));
          const page = await pdfDocument.getPage(index + 1);
          try {
            const canvas = await renderPdfPageToCanvas(page, {
              dpi: 96,
              whiteBackground: true,
            });
            try {
              const pageBlob = await canvasToBlob(canvas, "image/jpeg", 0.9);
              if (!alive) break;
              const pageUrl = URL.createObjectURL(pageBlob);
              renderedUrls.push(pageUrl);
              if (alive) setPages((current) => [...current, pageUrl]);
            } finally {
              releaseCanvas(canvas);
            }
          } finally {
            page.cleanup();
          }
        }
        if (alive) {
          setProgress(100);
          setRendering(false);
        }
      } catch (err) {
        if (!alive) return;
        setError(describePdfOpenError(err, filename || "the PDF"));
        setRendering(false);
      } finally {
        if (loadedTask) await loadedTask.destroy().catch(() => undefined);
      }
    })();

    return () => {
      alive = false;
      URL.revokeObjectURL(objectUrl);
      for (const url of renderedUrls) URL.revokeObjectURL(url);
      urlsRef.current = [];
    };
  }, [mounted, blob, filename]);

  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex h-[100dvh] w-full flex-col overflow-hidden bg-[#0d1418] text-white"
      role="dialog"
      aria-modal="true"
      aria-label="PDF preview"
    >
      <header
        className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2.5 sm:px-5"
        style={{
          paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.625rem)",
          paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0px))",
          paddingRight: "max(0.75rem, env(safe-area-inset-right, 0px))",
        }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close PDF preview"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/20 text-white/85 transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ec9a4]"
        >
          <Icon name="x" className="h-5 w-5" />
        </button>
        <div className="min-w-0 text-center">
          <p className="truncate text-sm font-semibold text-white">PDF preview</p>
          <p className="truncate text-[11px] text-white/55">
            {pageCount} {pageCount === 1 ? "page" : "pages"} · {formatBytes(blob.size)}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-white/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/60">
          PDF
        </span>
      </header>

      <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5">
        {error && (
          <p
            role="alert"
            className="mx-auto mb-4 max-w-md rounded-xl border border-[#ff9d94]/40 bg-[#ff9d94]/10 px-3.5 py-2.5 text-xs leading-relaxed text-[#ffb4ad]"
          >
            {error} You can still download the file below.
          </p>
        )}

        {rendering && (
          <div className="mx-auto mb-4 max-w-md rounded-xl border border-white/10 bg-white/5 px-3.5 py-3">
            <div className="flex items-center justify-between text-xs text-white/70">
              <span className="inline-flex items-center gap-2">
                <Spinner className="h-3.5 w-3.5" />
                Rendering PDF preview…
              </span>
              <span className="tabular-nums">{progress}%</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-[#3ec9a4] transition-[width] duration-200"
                style={{ width: `${Math.max(4, Math.min(100, progress))}%` }}
              />
            </div>
          </div>
        )}

        <div className="mx-auto flex max-w-3xl flex-col items-center gap-4">
          {pages.map((url, index) => (
            <figure key={url} className="w-full">
              <figcaption className="mb-1.5 text-center text-[11px] font-semibold uppercase tracking-[0.14em] text-white/40">
                Page {index + 1} of {pages.length}
              </figcaption>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={url}
                alt={`PDF page ${index + 1}`}
                className="mx-auto block h-auto w-full max-w-[720px] rounded-lg bg-white shadow-lift"
              />
            </figure>
          ))}
        </div>
      </div>

      <footer
        className="border-t border-white/10 px-3 py-3 sm:px-5"
        style={{
          paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.75rem)",
          paddingLeft: "max(0.75rem, env(safe-area-inset-left, 0px))",
          paddingRight: "max(0.75rem, env(safe-area-inset-right, 0px))",
        }}
      >
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => downloadBlob(blob, filename)}
            className={cx(BUTTON_BASE, "flex-1 bg-[#1f9d78] px-5 py-2.5 text-white hover:bg-[#178566]")}
          >
            <Icon name="download" className="h-4 w-4" />
            Download PDF
          </button>
          {pdfUrl && (
            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={cx(
                BUTTON_BASE,
                "border border-white/20 bg-white/5 px-4 py-2.5 text-white/85 hover:bg-white/10",
              )}
            >
              <Icon name="eye" className="h-4 w-4" />
              Open in new tab
            </a>
          )}
        </div>
      </footer>
    </div>,
    document.body,
  );
}
