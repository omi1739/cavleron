"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons";
import { cx } from "@/lib/cx";
import {
  canShareFile,
  copyTextToClipboard,
  isInAppBrowser,
  isStandalonePwa,
  isTouchDevice,
  shareFile,
} from "@/lib/download";
import { sanitizeFilename } from "@/lib/format";

const PRIMARY =
  "inline-flex min-h-10 select-none items-center justify-center gap-2 rounded border border-brand-solid bg-brand-solid px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const SECONDARY =
  "inline-flex min-h-10 select-none items-center justify-center gap-2 rounded border border-line-strong bg-card px-4 py-2 text-sm font-semibold text-ink transition hover:border-ink/40 hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

const DIALOG_BASE =
  "inline-flex min-h-12 w-full select-none items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const DIALOG_PRIMARY = cx(
  DIALOG_BASE,
  "border border-brand-solid bg-brand-solid text-white hover:border-brand-solid-hover hover:bg-brand-solid-hover",
);
const DIALOG_SECONDARY = cx(
  DIALOG_BASE,
  "border border-line-strong bg-card text-ink hover:border-ink/40 hover:bg-paper",
);

export interface DownloadReadyProps {
  /** Blob URL of the finished file (fallback and share source). */
  url: string;
  /** Real same-origin URL served by the service worker as an attachment. */
  downloadUrl?: string;
  /** Real same-origin URL served inline for the browser's file viewer. */
  openUrl?: string;
  blob: Blob;
  filename: string;
  title: string;
  downloadLabel: string;
  meta?: string;
  /** Show the "Open in new tab" link (useful for PDFs). */
  showOpen?: boolean;
}

function useShareSupport(blob: Blob, filename: string): boolean {
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    setSupported(canShareFile(blob, filename));
  }, [blob, filename]);
  return supported;
}

function useShareAction(blob: Blob, filename: string, title: string) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [blob, filename]);
  const share = async () => {
    setFailed(false);
    const ok = await shareFile(blob, filename, title);
    if (!ok) setFailed(true);
  };
  return { failed, share };
}

function useDownloadEnvironment(): { inApp: boolean; nativeShareFirst: boolean } {
  const [environment, setEnvironment] = useState({ inApp: false, nativeShareFirst: false });
  useEffect(() => {
    const inApp = isInAppBrowser();
    setEnvironment({
      inApp,
      nativeShareFirst: inApp || isStandalonePwa() || isTouchDevice(),
    });
  }, []);
  return environment;
}

/**
 * "File is ready" card with a native download link (works inside a real tap
 * even when programmatic downloads are blocked by mobile browsers), a native
 * Share / Save button where supported, and an optional open-in-new-tab link.
 */
export function DownloadReady({
  url,
  downloadUrl,
  openUrl,
  blob,
  filename,
  title,
  downloadLabel,
  meta,
  showOpen = false,
}: DownloadReadyProps) {
  const shareSupported = useShareSupport(blob, filename);
  const { failed, share } = useShareAction(blob, filename, title);
  const { inApp } = useDownloadEnvironment();
  const safeName = sanitizeFilename(filename, "download");
  const openHref = openUrl ?? url;
  // A relayed same-origin URL must NOT use the `download` attribute: Chromium
  // then bypasses the service worker and fetches a nonexistent static path.
  // A plain navigation reaches the worker, whose Content-Disposition header
  // makes the browser save the file without leaving the page.
  const downloadAttrs = downloadUrl ? { href: downloadUrl } : { href: url, download: safeName };

  return (
    <div className="mt-4 rounded-2xl border border-ok/30 bg-ok-soft/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-2 text-sm font-bold text-ink">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-ok-soft text-ok">
            <Icon name="check" className="h-3.5 w-3.5" />
          </span>
          {title}
        </h3>
        {meta && (
          <span className="rounded-full border border-ok/20 bg-ok-soft px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-ok">
            {meta}
          </span>
        )}
      </div>
      <p className="mt-2 text-xs leading-relaxed text-ink-soft">
        Tap {downloadLabel} to save the file. If nothing happens, use Share / Save or open it in a new tab.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <a {...downloadAttrs} className={PRIMARY}>
          <Icon name="download" className="h-4 w-4" />
          {downloadLabel}
        </a>
        {shareSupported && (
          <button type="button" onClick={() => void share()} className={SECONDARY}>
            <Icon name="save" className="h-4 w-4" />
            Share / Save
          </button>
        )}
        {showOpen && (
          <a href={openHref} target="_blank" rel="noopener noreferrer" className={SECONDARY}>
            <Icon name="eye" className="h-4 w-4" />
            Open in new tab
          </a>
        )}
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-xs leading-relaxed text-danger">
          Your browser blocked the share sheet. Tap {downloadLabel} or open the file in a new tab.
        </p>
      )}
      {inApp && (
        <p className="mt-2 text-xs leading-relaxed text-accent-deep">
          You are in an app&apos;s built-in browser, which can block downloads. Open this page in Chrome or Safari
          for reliable saving.
        </p>
      )}
    </div>
  );
}

export interface DownloadReadyDialogProps extends DownloadReadyProps {
  onClose: () => void;
}

/**
 * Full-screen (mobile bottom-sheet) confirmation shown right after a PDF or
 * image export finishes. A fresh real tap on Download / Share / Open is what
 * mobile browsers accept reliably; programmatic downloads after async work are
 * regularly ignored on phones.
 */
export function DownloadReadyDialog({
  url,
  downloadUrl,
  openUrl,
  blob,
  filename,
  title,
  downloadLabel,
  meta,
  showOpen = false,
  onClose,
}: DownloadReadyDialogProps) {
  const [mounted, setMounted] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const shareSupported = useShareSupport(blob, filename);
  const { failed, share } = useShareAction(blob, filename, title);
  const { inApp, nativeShareFirst } = useDownloadEnvironment();
  const safeName = sanitizeFilename(filename, "download");
  const openHref = openUrl ?? url;
  const downloadAttrs = downloadUrl ? { href: downloadUrl } : { href: url, download: safeName };

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setCopiedLink(false);
  }, [url]);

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

  if (!mounted) return null;

  const shareFirst = shareSupported && nativeShareFirst;
  const downloadAction = (
    <a {...downloadAttrs} className={shareFirst ? DIALOG_SECONDARY : DIALOG_PRIMARY}>
      <Icon name="download" className="h-4 w-4" />
      {downloadLabel}
    </a>
  );
  const shareAction = shareSupported ? (
    <button type="button" onClick={() => void share()} className={shareFirst ? DIALOG_PRIMARY : DIALOG_SECONDARY}>
      <Icon name="save" className="h-4 w-4" />
      Share / Save
    </button>
  ) : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex h-[100dvh] w-full items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div
        className="relative z-10 max-h-[92dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-3xl border border-line bg-card p-5 shadow-lift sm:rounded-3xl"
        style={{
          paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1.25rem)",
          paddingLeft: "max(1.25rem, env(safe-area-inset-left, 0px))",
          paddingRight: "max(1.25rem, env(safe-area-inset-right, 0px))",
        }}
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line-strong sm:hidden" aria-hidden="true" />
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-ok-soft text-ok">
            <Icon name="check" className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-semibold tracking-[-0.01em] text-ink">{title}</h2>
            <p className="mt-0.5 break-all text-xs leading-relaxed text-ink-faint">{safeName}</p>
            {meta && (
              <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-ok">{meta}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line-strong text-ink-soft transition hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-ink-soft">
          {shareFirst
            ? "Tap Share / Save to put the file in Files, Downloads or another app. You can also download it directly."
            : `Tap ${downloadLabel} to save the file. If nothing happens, use Share / Save or open it in a new tab.`}
        </p>

        {inApp && (
          <div className="mt-4 rounded-xl border border-accent/40 bg-accent-soft px-3 py-2.5 text-xs leading-relaxed text-accent-deep">
            <p>
              You are in an app&apos;s built-in browser, which often blocks downloads. Open this page in Chrome or
              Safari to save reliably.
            </p>
            <button
              type="button"
              onClick={() => void copyPageLink()}
              className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-accent/40 bg-card px-3 text-xs font-semibold text-ink transition hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              <Icon name="copy" className="h-3.5 w-3.5" />
              {copiedLink ? "Page link copied" : "Copy page link"}
            </button>
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2.5">
          {shareFirst ? (
            <>
              {shareAction}
              {downloadAction}
            </>
          ) : (
            <>
              {downloadAction}
              {shareAction}
            </>
          )}
          {showOpen && (
            <a href={openHref} target="_blank" rel="noopener noreferrer" className={DIALOG_SECONDARY}>
              <Icon name="eye" className="h-4 w-4" />
              Open in new tab
            </a>
          )}
        </div>

        {failed && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-danger/30 bg-danger-soft px-3 py-2 text-xs leading-relaxed text-danger"
          >
            Your browser blocked the share sheet. Tap {downloadLabel}, or open the file in a new tab and use its
            share button.
          </p>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-3 inline-flex h-10 w-full items-center justify-center rounded-xl text-sm font-semibold text-ink-soft transition hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Done
        </button>
      </div>
    </div>,
    document.body,
  );
}
