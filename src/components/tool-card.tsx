import Link from "next/link";
import { cx } from "@/lib/cx";
import { categoryById, type ToolDefinition } from "@/lib/tools";
import { Icon } from "./icons";

/**
 * Compact directory card: icon, name, one short description and a quiet arrow.
 * Kept low-density so category lists read as a scannable menu instead of a wall
 * of text cards.
 */
export function ToolCard({
  tool,
  index,
  showCategory = false,
}: {
  tool: ToolDefinition;
  index?: number;
  showCategory?: boolean;
}) {
  if (tool.status !== "available") {
    return (
      <div
        className={cx(
          "flex h-full items-start gap-3 rounded-xl border border-dashed border-line-strong bg-card/50 p-3.5",
        )}
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-line bg-paper-deep text-ink-faint">
          <Icon name={tool.icon} className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-base font-semibold text-ink-soft">{tool.name}</p>
          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink-faint">{tool.description}</p>
        </div>
        <span className="shrink-0 rounded-full border border-line bg-paper px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
          Soon
        </span>
      </div>
    );
  }

  return (
    <Link
      href={`/${tool.slug}/`}
      className="group flex h-full items-start gap-3 rounded-xl border border-line bg-card p-3.5 shadow-card transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-brand/35 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-brand/15 bg-brand-soft text-brand transition-colors group-hover:bg-brand-solid group-hover:text-white">
        <Icon name={tool.icon} className="h-5 w-5" />
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <h3 className="font-display text-base font-semibold leading-snug tracking-[-0.01em] text-ink sm:text-[17px]">
            {tool.name}
          </h3>
          {typeof index === "number" ? (
            <span className="mt-0.5 shrink-0 font-mono text-[10px] tracking-widest text-ink-faint">
              {String(index + 1).padStart(2, "0")}
            </span>
          ) : (
            <Icon
              name="arrowRight"
              className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-brand"
            />
          )}
        </span>
        <span className="mt-0.5 block line-clamp-2 text-xs leading-relaxed text-ink-faint">
          {tool.description}
        </span>
        {showCategory && (
          <span className="mt-1.5 inline-block text-[10px] font-semibold uppercase tracking-[0.12em] text-brand">
            {categoryById(tool.category).shortName}
          </span>
        )}
      </span>
    </Link>
  );
}
