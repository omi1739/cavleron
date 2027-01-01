import Link from "next/link";
import { BackButton } from "./back-button";
import { Icon } from "./icons";
import { ToolCard } from "./tool-card";
import { Badge } from "./ui";
import {
  AVAILABLE_TOOLS,
  CATEGORIES,
  CATEGORY_ICON,
  categoryById,
  type CategoryId,
} from "@/lib/tools";

/**
 * One page per tool category (/pdf/, /image/, /scanner/ …) so every tool is
 * reachable in a click or two instead of scrolling the whole home directory.
 * Deliberately short: the tool cards carry the only descriptions.
 */
export function CategoryPage({ id }: { id: CategoryId }) {
  const category = categoryById(id);
  const tools = AVAILABLE_TOOLS.filter((tool) => tool.category === id);
  const others = CATEGORIES.filter((item) => item.id !== id);

  return (
    <div className="mx-auto w-full max-w-6xl px-5 pt-6 sm:px-8 sm:pt-8">
      <BackButton />

      <nav aria-label="Breadcrumb" className="mt-4">
        <ol className="flex flex-wrap gap-1.5 text-xs font-medium text-ink-faint">
          <li>
            <Link href="/" className="rounded border border-transparent hover:border-line hover:text-ink">
              Home
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-ink-soft">
            {category.shortName}
          </li>
        </ol>
      </nav>

      <header className="mt-6 flex flex-wrap items-center gap-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-solid text-white">
          <Icon name={CATEGORY_ICON[id]} className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-medium text-ink">{category.name}</h1>
          <p className="mt-1 text-sm text-ink-soft">{category.tagline}</p>
        </div>
        <Badge className="ml-auto">
          {tools.length} {tools.length === 1 ? "tool" : "tools"}
        </Badge>
      </header>

      <section aria-label="Tools in this category" className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {tools.map((tool) => (
          <ToolCard key={tool.slug} tool={tool} />
        ))}
      </section>

      <nav aria-label="Other categories" className="mt-10 border-t border-line pt-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
          Browse other categories
        </p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {others.map((item) => (
            <li key={item.id}>
              <Link
                href={`/${item.id}/`}
                className="inline-flex items-center gap-1.5 rounded border border-line bg-card px-3 py-1.5 text-sm font-semibold text-ink-soft transition-colors hover:border-brand hover:text-brand"
              >
                <Icon name={CATEGORY_ICON[item.id]} className="h-4 w-4" />
                {item.shortName}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
