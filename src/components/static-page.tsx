import type { ReactNode } from "react";

export function StaticPage({
  eyebrow,
  title,
  intro,
  updated,
  children,
}: {
  eyebrow: string;
  title: string;
  intro?: string;
  updated?: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">{eyebrow}</p>
        <h1 className="mt-3 font-display text-4xl font-medium tracking-[-0.02em] text-ink sm:text-5xl sm:leading-[1.05]">
          {title}
        </h1>
        {intro && <p className="mt-5 text-base leading-relaxed text-ink-soft sm:text-lg">{intro}</p>}
        {updated && <p className="mt-4 text-xs font-medium uppercase tracking-[0.12em] text-ink-faint">Last updated: {updated}</p>}
      </header>
      <div className="prose-legal mt-8">{children}</div>
    </div>
  );
}
