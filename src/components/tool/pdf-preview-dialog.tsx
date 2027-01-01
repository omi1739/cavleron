"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons";
import { cx } from "@/lib/cx";
import { canShareFile, shareFile } from "@/lib/download";
import { formatBytes } from "@/lib/format";

export interface PdfPreviewDialogProps {
  /** The real PDF file that Download / Open in new tab use. */
  pdfBlob: Blob;
  filename: string;
  pageCount: number;
  /** The scanned page images placed in the PDF, in page order. */
  pages: Blob[];
  onClose: () => void;
}

const BUTTON_BASE =
  "inline-flex select-none items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-55";

/**
 * Full-screen "see it as a PDF" viewer for captured scan pages. The page
 * images are shown directly (fast and reliable on every phone browser), while
 * Download / Open in new tab use the real generated PDF blob.
 */
export function PdfPreviewDialog({ pdfBlob, filename, pageCount, pages, onClose }: PdfPreviewDialogProps) {
  const [mounted, setMounted] = useState(false);
  const [pageUrls, setPageUrls] = useState<string[]>([]);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [shareSupported, setShareSupported] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setShareSupported(canShareFile(pdfBlob, filename));
  }, [pdfBlob, filename]);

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
    const imageUrls = pages.map((page) => URL.createObjectURL(page));
    const documentUrl = URL.createObjectURL(pdfBlob);
    setPageUrls(imageUrls);
    setPdfUrl(documentUrl);
    return () => {
      for (const url of imageUrls) URL.revokeObjectURL(url);
      URL.revokeObjectURL(documentUrl);
    };
  }, [mounted, pages, pdfBlob]);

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
            {pageCount} {pageCount === 1 ? "page" : "pages"} · {formatBytes(pdfBlob.size)}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-white/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/60">
          PDF
        </span>
      </header>

      <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5">
        <div className="mx-auto flex max-w-3xl flex-col items-center gap-4">
          {pageUrls.map((url, index) => (
            <figure key={url} className="w-full">
              <figcaption className="mb-1.5 text-center text-[11px] font-semibold uppercase tracking-[0.14em] text-white/40">
                Page {index + 1} of {pageUrls.length}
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
          {pdfUrl && (
            <a
              href={pdfUrl}
              download={filename}
              className={cx(BUTTON_BASE, "flex-1 bg-[#178566] px-5 py-2.5 text-white hover:bg-[#116b52]")}
            >
              <Icon name="download" className="h-4 w-4" />
              Download PDF
            </a>
          )}
          {shareSupported && (
            <button
              type="button"
              onClick={() => void shareFile(pdfBlob, filename, "Scanned PDF")}
              className={cx(
                BUTTON_BASE,
                "border border-white/20 bg-white/5 px-4 py-2.5 text-white/85 hover:bg-white/10",
              )}
            >
              <Icon name="save" className="h-4 w-4" />
              Share / Save
            </button>
          )}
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
