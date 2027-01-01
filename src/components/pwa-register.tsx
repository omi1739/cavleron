"use client";

import { useEffect, useState } from "react";
import { Icon } from "./icons";

/**
 * Registers the service worker in production builds only (keeps dev HMR clean)
 * and tells the user when a new version has been installed, so they can reload
 * instead of silently running an outdated copy of the app.
 */
export function PwaRegister() {
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker
        .register("/sw.js")
        .then((registration) => {
          // A version that finished installing while the tab was open.
          const notifyIfWaiting = () => {
            if (registration.waiting && navigator.serviceWorker.controller) setUpdateAvailable(true);
          };
          notifyIfWaiting();
          registration.addEventListener("updatefound", () => {
            const installing = registration.installing;
            if (!installing) return;
            installing.addEventListener("statechange", () => {
              if (installing.state === "installed") notifyIfWaiting();
            });
          });
        })
        .catch(() => {
          // Registration failures (private mode, unsupported browser) are non-fatal.
        });

      // The service worker controls the page from the next reload onwards.
      let hadController = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!hadController) {
          // First install — nothing to update, don't nag the visitor.
          hadController = true;
          return;
        }
        setUpdateAvailable(true);
      });
    };

    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });

    return () => window.removeEventListener("load", register);
  }, []);

  if (!updateAvailable) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-start gap-3 rounded-xl border border-brand/40 bg-card p-4 shadow-lift sm:inset-x-auto sm:right-6 sm:bottom-6"
    >
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
        <Icon name="sparkle" className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-ink">A new version is ready</p>
        <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">
          Refresh to use the latest tools. Your saved designs and files are not affected.
        </p>
        <div className="mt-2.5 flex gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex h-9 items-center rounded border border-brand-solid bg-brand-solid px-3.5 text-[13px] font-semibold text-white hover:border-brand-solid-hover hover:bg-brand-solid-hover"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setUpdateAvailable(false)}
            className="inline-flex h-9 items-center rounded border border-line-strong bg-card px-3.5 text-[13px] font-semibold text-ink hover:bg-paper"
          >
            Later
          </button>
        </div>
      </div>
    </div>
  );
}
