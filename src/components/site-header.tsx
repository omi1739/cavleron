"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cx } from "@/lib/cx";
import { NAV_LINKS } from "@/lib/site";
import { useTheme } from "@/lib/theme";
import { Icon } from "./icons";
import { Logo } from "./logo";

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { resolved, toggle } = useTheme();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const isActive = (href: string) => {
    if (href === "/#tools") return false;
    const clean = href.replace(/\/$/, "");
    return pathname === href || pathname === clean || pathname === `${clean}/`;
  };

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/95">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <Logo />

        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((link) => (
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
            className="ml-2 inline-flex h-9 items-center gap-1.5 rounded border border-brand bg-brand px-3.5 text-sm font-semibold text-white hover:bg-brand-deep hover:border-brand-deep"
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
            <Link
              href="/#tools"
              onClick={() => setOpen(false)}
              className="mt-2 inline-flex h-11 items-center justify-center gap-2 rounded border border-brand bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-deep hover:border-brand-deep"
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
