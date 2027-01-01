"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/lib/cx";
import { NAV_LINKS, TOOL_CATEGORY_LINKS } from "@/lib/site";
import { useTheme } from "@/lib/theme";
import { Icon } from "./icons";
import { Logo } from "./logo";

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const { resolved, toggle } = useTheme();

  useEffect(() => {
    setOpen(false);
    setToolsOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Close the desktop category menu on outside clicks and Escape.
  useEffect(() => {
    if (!toolsOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!toolsRef.current?.contains(event.target as Node)) setToolsOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setToolsOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [toolsOpen]);

  const isActive = (href: string) => {
    if (href === "/#tools") return false;
    const clean = href.replace(/\/$/, "");
    return pathname === href || pathname === clean || pathname === `${clean}/`;
  };

  const onCategoryRoute = TOOL_CATEGORY_LINKS.some((link) => isActive(link.href));

  return (
    <header
      className="sticky top-0 z-40 border-b border-line bg-paper/95"
      style={{
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingLeft: "env(safe-area-inset-left, 0px)",
        paddingRight: "env(safe-area-inset-right, 0px)",
      }}
    >
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <Logo />

        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          <div className="relative" ref={toolsRef}>
            <button
              type="button"
              aria-expanded={toolsOpen}
              aria-haspopup="true"
              onClick={() => setToolsOpen((value) => !value)}
              className={cx(
                "inline-flex items-center gap-1 rounded border border-transparent px-3 py-2 text-sm font-semibold transition-colors",
                toolsOpen || onCategoryRoute
                  ? "border-line bg-ink/5 text-ink"
                  : "text-ink-soft hover:bg-ink/5 hover:text-ink",
              )}
            >
              Tools
              <Icon
                name="chevronDown"
                className={cx("h-4 w-4 transition-transform", toolsOpen && "rotate-180")}
              />
            </button>
            {toolsOpen && (
              <div className="absolute left-0 top-full z-50 mt-1.5 w-60 rounded border border-line bg-card p-1.5 shadow-lift">
                <Link
                  href="/#tools"
                  onClick={() => setToolsOpen(false)}
                  className="flex items-center gap-2 rounded px-2.5 py-2 text-sm font-semibold text-ink hover:bg-paper"
                >
                  <Icon name="layers" className="h-4 w-4 text-brand" />
                  All tools
                </Link>
                <div className="my-1.5 border-t border-line" />
                {TOOL_CATEGORY_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setToolsOpen(false)}
                    className={cx(
                      "flex items-center gap-2 rounded px-2.5 py-2 text-sm font-semibold transition-colors",
                      isActive(link.href)
                        ? "bg-brand-soft text-brand-deep"
                        : "text-ink-soft hover:bg-paper hover:text-ink",
                    )}
                  >
                    <Icon name={link.icon} className="h-4 w-4 text-brand" />
                    {link.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
          {NAV_LINKS.slice(1).map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={cx(
                "rounded border border-transparent px-3 py-2 text-sm font-semibold transition-colors",
                isActive(link.href) ? "bg-ink/5 text-ink border-line" : "text-ink-soft hover:bg-ink/5 hover:text-ink",
              )}
            >
              {link.label}
            </Link>
          ))}
          <Link
            href="/#tools"
            className="ml-2 inline-flex h-9 items-center gap-1.5 rounded border border-brand-solid bg-brand-solid px-3.5 text-sm font-semibold text-white hover:bg-brand-solid-hover hover:border-brand-solid-hover"
          >
            Open a tool
            <Icon name="arrowRight" className="h-4 w-4" />
          </Link>
          <button
            type="button"
            className="ml-2 inline-flex h-9 w-9 items-center justify-center rounded border border-line-strong bg-card text-ink hover:bg-paper hover:border-line"
            aria-label={resolved === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            onClick={toggle}
          >
            <Icon name={resolved === "dark" ? "sun" : "moon"} className="h-4 w-4" />
          </button>
        </nav>

        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded border border-line-strong bg-card text-ink hover:bg-paper hover:border-line md:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen((value) => !value)}
        >
          <Icon name={open ? "x" : "menu"} className="h-5 w-5" />
        </button>
      </div>

      {open && (
        <div id="mobile-nav" className="border-t border-line bg-paper px-5 pb-5 pt-3 md:hidden">
          <nav aria-label="Mobile" className="flex flex-col gap-1">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className={cx(
                  "rounded border border-transparent px-3 py-2.5 text-[15px] font-semibold transition-colors",
                  isActive(link.href) ? "bg-ink/5 text-ink border-line" : "text-ink-soft hover:bg-ink/5 hover:text-ink",
                )}
              >
                {link.label}
              </Link>
            ))}
            <p className="mt-4 text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
              Browse by category
            </p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {TOOL_CATEGORY_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className={cx(
                    "inline-flex items-center gap-1.5 rounded border px-2.5 py-2.5 text-sm font-semibold transition-colors",
                    isActive(link.href)
                      ? "border-brand bg-brand-soft text-brand-deep"
                      : "border-line bg-card text-ink-soft hover:border-brand hover:text-ink",
                  )}
                >
                  <Icon name={link.icon} className="h-4 w-4" />
                  {link.label}
                </Link>
              ))}
            </div>
            <Link
              href="/#tools"
              onClick={() => setOpen(false)}
              className="mt-2 inline-flex h-11 items-center justify-center gap-2 rounded border border-brand-solid bg-brand-solid px-4 text-sm font-semibold text-white hover:bg-brand-solid-hover hover:border-brand-solid-hover"
            >
              Open a tool
              <Icon name="arrowRight" className="h-4 w-4" />
            </Link>
            <button
              type="button"
              className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded border border-line-strong bg-card text-ink px-4 text-sm font-semibold hover:bg-paper hover:border-line transition-colors"
              aria-label={resolved === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              onClick={() => {
                toggle();
                setOpen(false);
              }}
            >
              <Icon name={resolved === "dark" ? "sun" : "moon"} className="h-4 w-4" />
              {resolved === "dark" ? "Light mode" : "Dark mode"}
            </button>
          </nav>
        </div>
      )}
    </header>
  );
}
