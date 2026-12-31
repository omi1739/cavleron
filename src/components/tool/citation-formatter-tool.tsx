"use client";

import { useState } from "react";
import { Button, Field, Segmented } from "@/components/ui";
import { cx } from "@/lib/cx";
import { CITATION_STYLES, formatCitation, type CitationSourceType, type CitationStyle } from "@/lib/study/citation";

const SOURCE_LABELS: Array<{ value: CitationSourceType; label: string }> = [
  { value: "book", label: "Book" },
  { value: "journal", label: "Journal article" },
  { value: "website", label: "Website" },
];

export function CitationFormatterTool() {
  const [style, setStyle] = useState<CitationStyle>("apa");
  const [sourceType, setSourceType] = useState<CitationSourceType>("book");
  const [authors, setAuthors] = useState("");
  const [title, setTitle] = useState("");
  const [year, setYear] = useState("");
  const [container, setContainer] = useState("");
  const [publisher, setPublisher] = useState("");
  const [volume, setVolume] = useState("");
  const [issue, setIssue] = useState("");
  const [pages, setPages] = useState("");
  const [url, setUrl] = useState("");
  const [accessed, setAccessed] = useState("");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  async function copyReference() {
    try {
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(reference);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
    window.setTimeout(() => setCopyState("idle"), 2400);
  }

  const reference = formatCitation(
    { authors, title, year, sourceType, container, publisher, volume, issue, pages, url, accessed },
    style,
  );
  const hasContent = Boolean(title.trim() || authors.trim());
  const isBook = sourceType === "book";
  const isJournal = sourceType === "journal";
  const isWebsite = sourceType === "website";

  return (
    <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr] lg:items-start">
      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <h2 className="font-display text-xl font-semibold text-ink">Source details</h2>
        <div className="mt-4">
          <Field label="Source type">
            <Segmented ariaLabel="Source type" size="sm" value={sourceType} onChange={setSourceType} options={SOURCE_LABELS} />
          </Field>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Authors" htmlFor="cit-authors" hint="“Family, Given” pairs separated by semicolons." className="sm:col-span-2">
            <input id="cit-authors" className="input-base" value={authors} onChange={(e) => setAuthors(e.target.value)} placeholder="Kamal, A. B.; Rahman, S." />
          </Field>
          <Field label="Title" htmlFor="cit-title" className="sm:col-span-2">
            <input id="cit-title" className="input-base" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Physics laboratory manual" />
          </Field>
          <Field label="Year" htmlFor="cit-year">
            <input id="cit-year" className="input-base" value={year} onChange={(e) => setYear(e.target.value)} placeholder="2024" inputMode="numeric" />
          </Field>
          {isBook && (
            <Field label="Publisher" htmlFor="cit-publisher">
              <input id="cit-publisher" className="input-base" value={publisher} onChange={(e) => setPublisher(e.target.value)} placeholder="Dhaka University Press" />
            </Field>
          )}
          {isJournal && (
            <>
              <Field label="Journal name" htmlFor="cit-journal">
                <input id="cit-journal" className="input-base" value={container} onChange={(e) => setContainer(e.target.value)} />
              </Field>
              <Field label="Volume" htmlFor="cit-volume">
                <input id="cit-volume" className="input-base" value={volume} onChange={(e) => setVolume(e.target.value)} />
              </Field>
              <Field label="Issue" htmlFor="cit-issue">
                <input id="cit-issue" className="input-base" value={issue} onChange={(e) => setIssue(e.target.value)} />
              </Field>
              <Field label="Pages" htmlFor="cit-pages">
                <input id="cit-pages" className="input-base" value={pages} onChange={(e) => setPages(e.target.value)} placeholder="45-58" />
              </Field>
            </>
          )}
          {isWebsite && (
            <Field label="Website name" htmlFor="cit-site">
              <input id="cit-site" className="input-base" value={container} onChange={(e) => setContainer(e.target.value)} />
            </Field>
          )}
          <Field label="URL" htmlFor="cit-url" className="sm:col-span-2">
            <input id="cit-url" className="input-base" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" inputMode="url" />
          </Field>
          <Field
            label="Accessed on"
            htmlFor="cit-accessed"
            hint="Optional, e.g. 30 December 2026. Used for online sources (APA, MLA, Harvard, Chicago and IEEE show it with the URL)."
            className="sm:col-span-2"
          >
            <input id="cit-accessed" className="input-base" value={accessed} onChange={(e) => setAccessed(e.target.value)} placeholder="30 December 2026" />
          </Field>
        </div>
      </section>

      <aside className="space-y-3 rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <h2 className="font-display text-xl font-semibold text-ink">Reference</h2>
        <div role="group" aria-label="Citation style" className="flex flex-wrap gap-2">
          {CITATION_STYLES.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={style === option.id}
              onClick={() => setStyle(option.id)}
              className={cx(
                "rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand",
                style === option.id
                  ? "border-brand bg-brand text-white"
                  : "border-line-strong bg-card text-ink-soft hover:border-brand/40 hover:text-ink",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="text-xs leading-relaxed text-ink-faint">
          {CITATION_STYLES.find((option) => option.id === style)?.note}
        </p>
        <div className="rounded-xl border border-line bg-paper/70 p-3">
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink" id="citation-output">
            {hasContent ? reference : "Fill in the details on the left and the formatted reference appears here."}
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon="copy"
          disabled={!hasContent}
          onClick={() => void copyReference()}
        >
          {copyState === "copied" ? "Copied" : "Copy reference"}
        </Button>
        {copyState === "failed" && (
          <p role="status" className="text-xs font-medium text-danger">
            The browser blocked copying — select the reference above and press Ctrl+C.
          </p>
        )}
        <p className="text-xs leading-relaxed text-ink-faint">
          Always review the generated reference against your department’s style guide and edit it before you submit —
          these five styles are common but not every university follows them exactly.
        </p>
      </aside>
    </div>
  );
}
