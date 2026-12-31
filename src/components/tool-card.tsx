import Link from "next/link";
import { cx } from "@/lib/cx";
import { categoryById, type ToolDefinition } from "@/lib/tools";
import { Icon } from "./icons";

export function ToolCard({
  tool,
  index,
  showCategory = false,
}: {
  tool: ToolDefinition;
  index?: number;
  showCategory?: boolean;
}) {
  const inner = (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-xl border border-brand/15 bg-brand-soft text-brand transition-colors group-hover:bg-brand group-hover:text-white">
          <Icon name={tool.icon} className="h-[22px] w-[22px]" />
        </span>
        {typeof index === "number" && (
          <span className="font-mono text-[11px] tracking-widest text-ink-faint">
            {String(index + 1).padStart(2, "0")}
          </span>
        )}
      </div>

      <h3 className="mt-4 font-display text-[22px] font-semibold leading-tight tracking-[-0.01em] text-ink">
        {tool.name}
      </h3>
      <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-soft">{tool.description}</p>

      <div className="mt-5 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand">
          Open tool
          <Icon name="arrowRight" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </span>
        {showCategory && (
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
            {categoryById(tool.category).shortName}
          </span>
        )}
      </div>
    </>
  );

  if (tool.status !== "available") {
    return (
      <div className={cx("flex h-full flex-col rounded-2xl border border-dashed border-line-strong bg-card/50 p-5")}>
        <div className="flex items-start justify-between gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl border border-line bg-paper-deep text-ink-faint">
            <Icon name={tool.icon} className="h-[22px] w-[22px]" />
          </span>
          <span className="rounded-full border border-line bg-paper px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
            Release {tool.release}
          </span>
        </div>
        <h3 className="mt-4 font-display text-xl font-semibold text-ink-soft">{tool.name}</h3>
        <p className="mt-2 text-sm leading-relaxed text-ink-faint">{tool.description}</p>
      </div>
    );
  }

  return (
    <Link
      href={`/${tool.slug}/`}
      className="group flex h-full flex-col rounded-2xl border border-line bg-card p-5 shadow-card transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-brand/35 hover:shadow-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      {inner}
    </Link>
  );
}
