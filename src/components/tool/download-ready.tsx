"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { canShareFile, shareFile } from "@/lib/download";

const PRIMARY =
  "inline-flex min-h-10 select-none items-center justify-center gap-2 rounded border border-brand-solid bg-brand-solid px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";
const SECONDARY =
  "inline-flex min-h-10 select-none items-center justify-center gap-2 rounded border border-line-strong bg-card px-4 py-2 text-sm font-semibold text-ink transition hover:border-ink/40 hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

export interface DownloadReadyProps {
  /** Object URL of the finished file. */
  url: string;
  blob: Blob;
  filename: string;
  title: string;
  downloadLabel: string;
  meta?: string;
  /** Show the "Open in new tab" link (useful for PDFs). */
  showOpen?: boolean;
}

/**
 * "File is ready" card with a native download link (works inside a real tap
 * even when programmatic downloads are blocked by mobile browsers), a native
 * Share / Save button where supported, and an optional open-in-new-tab link.
 */
export function DownloadReady({
  url,
  blob,
  filename,
  title,
  downloadLabel,
  meta,
  showOpen = false,
}: DownloadReadyProps) {
  const [shareSupported, setShareSupported] = useState(false);

  useEffect(() => {
    setShareSupported(canShareFile(blob, filename));
  }, [blob, filename]);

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
        If the download did not start automatically, tap the button below to save it.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <a href={url} download={filename} className={PRIMARY}>
          <Icon name="download" className="h-4 w-4" />
          {downloadLabel}
        </a>
        {shareSupported && (
          <button
            type="button"
            onClick={() => void shareFile(blob, filename, title)}
            className={SECONDARY}
          >
            <Icon name="save" className="h-4 w-4" />
            Share / Save
          </button>
        )}
        {showOpen && (
          <a href={url} target="_blank" rel="noopener noreferrer" className={SECONDARY}>
            <Icon name="eye" className="h-4 w-4" />
            Open in new tab
          </a>
        )}
      </div>
    </div>
  );
}
