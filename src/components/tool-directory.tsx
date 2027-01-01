"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { ToolCard } from "@/components/tool-card";
import {
  AVAILABLE_TOOLS,
  CATEGORIES,
  CATEGORY_ICON,
  categoryById,
  type CategoryId,
} from "@/lib/tools";

export function ToolDirectory() {
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<CategoryId | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const normalizedQuery = query.trim().toLowerCase();

  const categoryGroups = useMemo(() => {
    return CATEGORIES.map((category) => ({
      category,
      tools: AVAILABLE_TOOLS.filter((tool) => tool.category === category.id),
    })).filter((group) => group.tools.length > 0);
  }, []);

  /** The tools marked `featured` — the "common tools" the home page promises. */
  const featuredTools = useMemo(() => AVAILABLE_TOOLS.filter((tool) => tool.featured), []);

  const searchResults = useMemo(() => {
    if (!normalizedQuery) return [];
    const terms = normalizedQuery.split(/\s+/).filter(Boolean);
    return AVAILABLE_TOOLS.filter((tool) => {
      const category = categoryById(tool.category);
      const haystack = [
        tool.name,
        tool.slug.replace(/-/g, " "),
        tool.description,
        category.name,
        category.shortName,
        ...(tool.keywords ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }, [normalizedQuery]);

  const activeGroup = useMemo(() => {
    if (!selectedCategory) return null;
    return categoryGroups.find((group) => group.category.id === selectedCategory) ?? null;
  }, [selectedCategory, categoryGroups]);

  const selectCategory = (id: CategoryId | null) => {
    setSelectedCategory(id);
    // Bring the directory header back into view after switching views so a tap
    // on a lower category card doesn't leave you halfway down the page.
    window.requestAnimationFrame(() => {
      rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  return (
    <div ref={rootRef} className="min-w-0 scroll-mt-24 space-y-5">
      {/* Search bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          {!normalizedQuery && activeGroup ? (
            <button
              type="button"
              onClick={() => selectCategory(null)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
            >
              <Icon name="arrowRight" className="h-4 w-4 rotate-180" />
              All categories
            </button>
          ) : (
            <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-ink sm:text-2xl">
              {normalizedQuery ? "Search results" : activeGroup ? activeGroup.category.name : "Browse by category"}
            </h2>
          )}
        </div>

        <div className="relative w-full sm:max-w-xs">
          <label htmlFor="tool-search" className="sr-only">
            Search tools
          </label>
          <input
            id="tool-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search any tool…"
            autoComplete="off"
            spellCheck={false}
            className="input-base h-10 bg-card pr-9 text-sm"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-ink-faint hover:bg-paper-deep hover:text-ink"
            >
              <Icon name="x" className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* 1. Search view */}
      {normalizedQuery ? (
        searchResults.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line-strong bg-card px-5 py-10 text-center">
            <p className="font-display text-lg font-semibold text-ink">
              No tools match &ldquo;{query.trim()}&rdquo;
            </p>
            <p className="mt-1 text-sm text-ink-faint">
              Try searching for photo, signature, PDF, scanner, GPA, poster, QR or OCR.
            </p>
            <button
              type="button"
              onClick={() => setQuery("")}
              className="mt-4 inline-flex h-9 items-center rounded-lg border border-line-strong bg-paper px-3.5 text-sm font-semibold text-ink hover:border-brand hover:text-brand"
            >
              Clear search
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-ink-faint">
              {searchResults.length} {searchResults.length === 1 ? "tool" : "tools"} found for &ldquo;{query.trim()}&rdquo;
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {searchResults.map((tool) => (
                <ToolCard key={tool.slug} tool={tool} showCategory />
              ))}
            </div>
          </div>
        )
      ) : activeGroup ? (
        /* 2. Selected category's tools */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line pb-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                <Icon name={CATEGORY_ICON[activeGroup.category.id]} className="h-[18px] w-[18px]" />
              </span>
              <div className="min-w-0">
                <h3 className="truncate font-display text-xl font-bold tracking-[-0.02em] text-ink">
                  {activeGroup.category.name}
                </h3>
                <p className="truncate text-xs text-ink-faint">{activeGroup.category.tagline}</p>
              </div>
            </div>
            <span className="text-xs font-medium tabular-nums text-ink-faint">
              {activeGroup.tools.length} {activeGroup.tools.length === 1 ? "tool" : "tools"}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {activeGroup.tools.map((tool) => (
              <ToolCard key={tool.slug} tool={tool} />
            ))}
          </div>
        </div>
      ) : (
        /* 3. Default homepage view: categories only, so the page stays calm and
           scannable. Pick a category to see its tools. */
        <div className="space-y-8">
          <section aria-label="Tool categories">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {categoryGroups.map(({ category, tools }) => (
                <button
                  key={category.id}
                  type="button"
                  onClick={() => selectCategory(category.id)}
                  className="group flex h-full flex-col rounded-2xl border border-line bg-card p-4 text-left shadow-card transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-brand/35 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand transition-colors group-hover:bg-brand-solid group-hover:text-white">
                      <Icon name={CATEGORY_ICON[category.id]} className="h-5 w-5" />
                    </span>
                    <span className="rounded-full border border-line bg-paper px-2 py-0.5 text-[11px] font-semibold tabular-nums text-ink-faint">
                      {tools.length} {tools.length === 1 ? "tool" : "tools"}
                    </span>
                  </div>
                  <h4 className="mt-3 font-display text-lg font-semibold leading-snug tracking-[-0.01em] text-ink">
                    {category.name}
                  </h4>
                  <p className="mt-1 flex-1 text-xs leading-relaxed text-ink-faint">{category.tagline}</p>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-brand">
                    View tools
                    <Icon
                      name="arrowRight"
                      className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                    />
                  </span>
                </button>
              ))}
            </div>
          </section>

          {featuredTools.length > 0 && (
            <section aria-label="Common tools">
              <div className="flex items-center gap-2.5 border-b border-line pb-2.5">
                <Icon name="star" className="h-[18px] w-[18px] shrink-0 text-brand" />
                <h3 className="font-display text-lg font-semibold tracking-[-0.01em] text-ink">
                  Common tools
                </h3>
                <span className="text-xs font-medium tabular-nums text-ink-faint">
                  {featuredTools.length}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {featuredTools.map((tool) => (
                  <Link
                    key={tool.slug}
                    href={`/${tool.slug}/`}
                    className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1.5 text-[13px] font-semibold text-ink-soft transition-colors hover:border-brand hover:text-brand"
                  >
                    <Icon name={tool.icon} className="h-4 w-4 shrink-0 text-brand" />
                    {tool.name}
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
