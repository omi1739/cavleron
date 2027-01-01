"use client";

import { useMemo, useState } from "react";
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

  return (
    <div className="min-w-0 space-y-6">
      {/* Search bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          {!normalizedQuery && activeGroup ? (
            <button
              type="button"
              onClick={() => setSelectedCategory(null)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
            >
              <Icon name="arrowRight" className="h-4 w-4 rotate-180" />
              Back to all categories
            </button>
          ) : (
            <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
              {normalizedQuery ? "Search results" : "All tools"}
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
          <div className="space-y-4">
            <p className="text-sm text-ink-faint">
              {searchResults.length} {searchResults.length === 1 ? "tool" : "tools"} found for &ldquo;{query.trim()}&rdquo;
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
              {searchResults.map((tool) => (
                <ToolCard key={tool.slug} tool={tool} showCategory />
              ))}
            </div>
          </div>
        )
      ) : activeGroup ? (
        /* 2. Selected category's tools */
        <div className="space-y-5">
          <div className="flex flex-col gap-1 border-b border-line pb-3 sm:flex-row sm:items-baseline sm:justify-between">
            <div className="flex items-center gap-2.5">
              <Icon name={CATEGORY_ICON[activeGroup.category.id]} className="h-5 w-5 text-brand" />
              <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
                {activeGroup.category.name}
              </h2>
              <span className="text-xs font-medium tabular-nums text-ink-faint">
                {activeGroup.tools.length} {activeGroup.tools.length === 1 ? "tool" : "tools"}
              </span>
            </div>
            <p className="text-sm text-ink-faint">{activeGroup.category.tagline}</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {activeGroup.tools.map((tool) => (
              <ToolCard key={tool.slug} tool={tool} />
            ))}
          </div>
        </div>
      ) : (
        /* 3. Default homepage view: every available tool, grouped by category,
           so each tool page is reachable (and indexable) from the home page. */
        <div className="space-y-9">
          {/* The tools the home page promises as "common tools" — the ones
              marked featured in the tool list, one tap from the top. */}
          {featuredTools.length > 0 && (
            <section aria-label="Common tools">
              <div className="flex items-center gap-2.5 border-b border-line pb-3">
                <Icon name="star" className="h-5 w-5 shrink-0 text-brand" />
                <h3 className="font-display text-xl font-bold tracking-[-0.02em] text-ink sm:text-2xl">
                  Common tools
                </h3>
                <span className="text-xs font-medium tabular-nums text-ink-faint">
                  {featuredTools.length} tools
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {featuredTools.map((tool) => (
                  <Link
                    key={tool.slug}
                    href={`/${tool.slug}/`}
                    className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3.5 py-2 text-sm font-semibold text-ink-soft transition-colors hover:border-brand hover:text-brand"
                  >
                    <Icon name={tool.icon} className="h-4 w-4 shrink-0 text-brand" />
                    {tool.name}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {categoryGroups.map(({ category, tools }) => (
            <section key={category.id} aria-label={category.name}>
              {/* Sticks under the site header, so the category grouping stays
                  visible the whole way down a long list on a phone. */}
              <div className="sticky top-16 z-20 flex items-center gap-2.5 border-b border-line bg-paper/95 py-2.5 backdrop-blur-sm">
                <Icon name={CATEGORY_ICON[category.id]} className="h-5 w-5 shrink-0 text-brand" />
                <h3 className="min-w-0 truncate font-display text-xl font-bold tracking-[-0.02em] text-ink sm:text-2xl">
                  {category.name}
                </h3>
                <span className="shrink-0 text-xs font-medium tabular-nums text-ink-faint">
                  {tools.length} {tools.length === 1 ? "tool" : "tools"}
                </span>
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pt-3">
                <p className="text-sm text-ink-faint">{category.tagline}</p>
                <button
                  type="button"
                  onClick={() => setSelectedCategory(category.id)}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
                >
                  Show only this category
                  <Icon name="arrowRight" className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                {tools.map((tool) => (
                  <ToolCard key={tool.slug} tool={tool} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
