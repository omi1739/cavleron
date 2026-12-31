"use client";

import { useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { ToolCard } from "@/components/tool-card";
import { cx } from "@/lib/cx";
import {
  AVAILABLE_TOOLS,
  CATEGORIES,
  categoryById,
  type CategoryId,
} from "@/lib/tools";

type FilterId = "all" | CategoryId;

export function ToolDirectory() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterId>("all");

  const normalizedQuery = query.trim().toLowerCase();

  const categoryCounts = useMemo(() => {
    const counts = new Map<CategoryId, number>();
    for (const tool of AVAILABLE_TOOLS) {
      counts.set(tool.category, (counts.get(tool.category) ?? 0) + 1);
    }
    return counts;
  }, []);

  const filteredTools = useMemo(() => {
    if (normalizedQuery) {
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
    }
    if (filter === "all") return AVAILABLE_TOOLS;
    return AVAILABLE_TOOLS.filter((tool) => tool.category === filter);
  }, [normalizedQuery, filter]);

  const tabs: Array<{ id: FilterId; label: string }> = [
    { id: "all", label: `All (${AVAILABLE_TOOLS.length})` },
    ...CATEGORIES.filter((cat) => (categoryCounts.get(cat.id) ?? 0) > 0).map((cat) => ({
      id: cat.id as FilterId,
      label: cat.shortName,
    })),
  ];

  const groupedSections = useMemo(() => {
    if (normalizedQuery || filter !== "all") return null;
    return CATEGORIES.map((category) => ({
      category,
      tools: AVAILABLE_TOOLS.filter((tool) => tool.category === category.id),
    })).filter((group) => group.tools.length > 0);
  }, [normalizedQuery, filter]);

  return (
    <div className="min-w-0 space-y-8">
      {/* Search + category filter bar */}
      <div className="space-y-4 border-b border-line pb-4 lg:flex lg:items-center lg:justify-between lg:gap-6 lg:space-y-0">
        {/* Search first on mobile so users can jump immediately */}
        <div className="relative w-full lg:order-2 lg:max-w-xs lg:shrink-0">
          <label htmlFor="tool-search" className="sr-only">
            Search tools
          </label>
          <input
            id="tool-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search tools…"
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

        {/* Swipeable category tabs on mobile, clean row on desktop */}
        <div
          role="tablist"
          aria-label="Filter tools by category"
          className="-mx-5 flex gap-5 overflow-x-auto px-5 pb-1 lg:order-1 lg:mx-0 lg:min-w-0 lg:flex-wrap lg:gap-x-5 lg:gap-y-2 lg:overflow-visible lg:px-0 lg:pb-0"
        >
          {tabs.map((tab) => {
            const active = !normalizedQuery && filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setQuery("");
                  setFilter(tab.id);
                }}
                className={cx(
                  "relative shrink-0 whitespace-nowrap border-b-2 pb-1.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                  active
                    ? "border-brand text-ink"
                    : "border-transparent text-ink-faint hover:text-ink-soft",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Results */}
      {filteredTools.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-card px-5 py-10 text-center">
          <p className="font-display text-lg font-semibold text-ink">
            No tools match &ldquo;{query.trim()}&rdquo;
          </p>
          <p className="mt-1 text-sm text-ink-faint">
            Try searching for photo, signature, PDF, scanner, GPA, poster, QR or OCR.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setFilter("all");
            }}
            className="mt-4 inline-flex h-9 items-center rounded-lg border border-line-strong bg-paper px-3.5 text-sm font-semibold text-ink hover:border-brand hover:text-brand"
          >
            Show all sections
          </button>
        </div>
      ) : groupedSections ? (
        <div className="space-y-12">
          {groupedSections.map(({ category, tools }) => (
            <section
              key={category.id}
              id={`section-${category.id}`}
              aria-labelledby={`heading-${category.id}`}
              className="scroll-mt-20"
            >
              <div className="flex flex-col gap-1 border-b border-line pb-3 sm:flex-row sm:items-baseline sm:justify-between">
                <div className="flex items-baseline gap-2.5">
                  <h2
                    id={`heading-${category.id}`}
                    className="font-display text-xl font-bold tracking-[-0.015em] text-ink sm:text-2xl"
                  >
                    {category.name}
                  </h2>
                  <span className="text-xs font-medium tabular-nums text-ink-faint">
                    {tools.length}
                  </span>
                </div>
                <p className="text-sm text-ink-faint">{category.tagline}</p>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                {tools.map((tool) => (
                  <ToolCard key={tool.slug} tool={tool} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-ink-soft">
              {normalizedQuery
                ? `${filteredTools.length} ${filteredTools.length === 1 ? "result" : "results"} for “${query.trim()}”`
                : `${categoryById(filter as CategoryId).name} (${filteredTools.length})`}
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
              className="text-sm font-semibold text-brand hover:underline"
            >
              Show all sections
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
            {filteredTools.map((tool) => (
              <ToolCard key={tool.slug} tool={tool} showCategory={Boolean(normalizedQuery)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
