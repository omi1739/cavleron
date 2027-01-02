"use client";

import { useEffect, useState } from "react";
import { Alert } from "@/components/ui";
import { copyTextToClipboard, isInAppBrowser } from "@/lib/download";

/**
 * Shown only inside an app's built-in browser (Facebook, Messenger, Instagram,
 * Telegram, etc.), where camera access and blob downloads are often blocked.
 * Rendering nothing in normal browsers keeps the tool pages uncluttered.
 */
export function InAppBrowserNotice() {
  const [inApp, setInApp] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setInApp(isInAppBrowser());
  }, []);

  if (!inApp) return null;

  const copyLink = async () => {
    const ok = await copyTextToClipboard(window.location.href);
    setCopied(ok);
  };

  return (
    <Alert
      tone="warning"
      title="Open this page in Chrome or Safari"
      action={
        <button
          type="button"
          onClick={() => void copyLink()}
          className="inline-flex min-h-9 items-center rounded-lg border border-line-strong bg-card px-3 text-xs font-semibold text-ink transition hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {copied ? "Link copied" : "Copy link"}
        </button>
      }
    >
      You are using an app&apos;s built-in browser, which can block camera access and PDF downloads. Use the
      menu (⋮ or …) and choose &ldquo;Open in browser&rdquo; before scanning.
    </Alert>
  );
}
