import Link from "next/link";
import { Icon } from "@/components/icons";

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-start px-5 py-20 sm:px-8 sm:py-28">
      <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-brand">404 — Page not found</p>
      <h1 className="mt-4 font-display text-4xl font-medium tracking-[-0.02em] text-ink sm:text-6xl sm:leading-[1.05]">
        This page seems to have been left out of the file.
      </h1>
      <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-soft">
        The link may be out of date, or the tool may not exist yet. Head back to the home page to see every tool that
        is available right now.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/"
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-deep"
        >
          <Icon name="home" className="h-4 w-4" />
          Back to home
        </Link>
        <Link
          href="/#tools"
          className="inline-flex h-11 items-center gap-2 rounded-lg border border-line-strong bg-card px-5 text-sm font-semibold text-ink transition-colors hover:border-ink/30"
        >
          Browse tools
          <Icon name="arrowRight" className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
