"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons";
import { cx } from "@/lib/cx";
import { canShareFile, copyTextToClipboard, isInAppBrowser, prefersNativeShare, shareFile } from "@/lib/download";
import { createRelayLinks } from "@/lib/download-relay";
import { formatBytes, sanitizeFilename } from "@/lib/format";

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
  const [relay, setRelay] = useState<{ download: string; open: string } | null>(null);
  const [shareSupported, setShareSupported] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  const [shareFirst, setShareFirst] = useState(false);
  const [inApp, setInApp] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const safeName = sanitizeFilename(filename, "scan.pdf");

  useEffect(() => {
    setMounted(true);
    setInApp(isInAppBrowser());
    setShareFirst(prefersNativeShare());
  }, []);

  useEffect(() => {
    setShareSupported(canShareFile(pdfBlob, filename));
  }, [pdfBlob, filename]);

  const handleShare = async () => {
    setShareFailed(false);
    const ok = await shareFile(pdfBlob, filename, "Scanned PDF");
    if (!ok) setShareFailed(true);
  };

  const copyPageLink = async () => {
    const ok = await copyTextToClipboard(window.location.href);
    setCopiedLink(ok);
  };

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
      // Give "Open in new tab" time to load the PDF before the URL expires.
      window.setTimeout(() => URL.revokeObjectURL(documentUrl), 60_000);
    };
  }, [mounted, pages, pdfBlob]);

  // Prefer a real same-origin URL served by the service worker for Download
  // and Open; blob: anchors are ignored by some phone browsers and PWAs.
  useEffect(() => {
    if (!mounted) return;
    let active = true;
    void createRelayLinks(pdfBlob, filename).then((links) => {
      if (!active) return;
      setRelay(links ? { download: links.download, open: links.open } : null);
    });
    return () => {
      active = false;
    };
  }, [mounted, pdfBlob, filename]);

  if (!mounted) return null;

  const downloadHref = relay?.download ?? pdfUrl;
  const openHref = relay?.open ?? pdfUrl;
  // Never add `download` to a relayed URL: Chrome then skips the service
  // worker and requests the missing static file directly. Plain navigation
  // reaches the worker, whose attachment header triggers the real download.
  const downloadAttrs = relay
    ? { href: relay.download }
    : pdfUrl
      ? { href: pdfUrl, download: safeName }
      : null;
  const shareIsPrimary = shareSupported && shareFirst;
  const downloadButton = downloadAttrs ? (
    <a
      {...downloadAttrs}
      className={cx(
        BUTTON_BASE,
        "py-2.5",
        shareIsPrimary
          ? "border border-white/20 bg-white/5 px-4 text-white/85 hover:bg-white/10"
          : "flex-1 bg-[#178566] px-5 text-white hover:bg-[#116b52]",
      )}
    >
      <Icon name="download" className="h-4 w-4" />
      Download PDF
    </a>
  ) : null;
  const shareButton = shareSupported ? (
    <button
      type="button"
      onClick={() => void handleShare()}
      className={cx(
        BUTTON_BASE,
        "py-2.5",
        shareIsPrimary
          ? "flex-1 bg-[#178566] px-5 text-white hover:bg-[#116b52]"
          : "border border-white/20 bg-white/5 px-4 text-white/85 hover:bg-white/10",
      )}
    >
      <Icon name="save" className="h-4 w-4" />
      Share / Save
    </button>
  ) : null;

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
        <div className="mx-auto max-w-3xl">
          <div className="flex flex-wrap items-center gap-2.5">
            {shareIsPrimary ? (
              <>
                {shareButton}
                {downloadButton}
              </>
            ) : (
              <>
                {downloadButton}
                {shareButton}
              </>
            )}
            {openHref && (
              <a
                href={openHref}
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
          {shareFailed && (
            <p role="alert" className="mt-2 text-center text-xs leading-relaxed text-[#ffb4ad]">
              Your browser blocked the share sheet. Tap Download PDF, or open the PDF in a new tab and use its share
              button.
            </p>
          )}
          {inApp && (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-[11px] leading-relaxed text-white/55">
              <span>
                You are in an app&apos;s built-in browser, which often blocks downloads. Reopen this page in Chrome or
                Safari.
              </span>
              <button
                type="button"
                onClick={() => void copyPageLink()}
                className="inline-flex select-none items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-white/85 transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3ec9a4]"
              >
                <Icon name="copy" className="h-3 w-3" />
                {copiedLink ? "Link copied" : "Copy page link"}
              </button>
            </div>
          )}
          {!inApp && shareSupported && !shareFailed && (
            <p className="mt-2 text-center text-[11px] leading-relaxed text-white/50">
              {shareFirst
                ? "Tap Share / Save → Save to Files to keep the PDF, or download it directly."
                : "On iPhone, Share / Save → Save to Files saves the PDF even if downloads are blocked."}
            </p>
          )}
        </div>
      </footer>
    </div>,
    document.body,
  );
}
