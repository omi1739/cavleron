"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui";
import { countText, formatReadingTime } from "@/lib/study/text";

export function WordCounterTool() {
  const [text, setText] = useState("");
  const stats = useMemo(() => countText(text), [text]);

  const tiles: Array<{ label: string; value: string }> = [
    { label: "Words", value: stats.words.toLocaleString() },
    { label: "Characters", value: stats.characters.toLocaleString() },
    { label: "Characters (no spaces)", value: stats.charactersNoSpaces.toLocaleString() },
    { label: "Sentences", value: stats.sentences.toLocaleString() },
    { label: "Paragraphs", value: stats.paragraphs.toLocaleString() },
    { label: "Lines", value: stats.lines.toLocaleString() },
    { label: "Reading time", value: formatReadingTime(stats.readingMinutes) },
  ];

  return (
    <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr] lg:items-start">
      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <label htmlFor="wc-text" className="text-[13px] font-semibold text-ink">
          Your text
        </label>
        <textarea
          id="wc-text"
          className="input-base mt-2 min-h-[300px] resize-y font-normal leading-relaxed"
          placeholder="Paste or type your essay, report or notes here — Bangla and English are both counted."
          value={text}
          onChange={(event) => setText(event.target.value)}
          spellCheck={false}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" icon="copy" onClick={() => void navigator.clipboard?.writeText(text)} disabled={!text}>
            Copy text
          </Button>
          <Button variant="ghost" size="sm" icon="trash" onClick={() => setText("")} disabled={!text}>
            Clear
          </Button>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-ink-faint">
          Words are letter/number runs (Bangla matras count inside a word). Sentences end with . ! ? … or the Bangla
          dari (।). Paragraphs are separated by a blank line. Reading time is estimated at 200 words per minute.
        </p>
      </section>

      <aside className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <dl className="grid grid-cols-2 gap-2.5">
          {tiles.map((tile) => (
            <div key={tile.label} className="rounded-xl border border-line bg-paper/70 px-3 py-2.5">
              <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">{tile.label}</dt>
              <dd className="mt-0.5 font-display text-2xl font-semibold tabular-nums text-ink">{tile.value}</dd>
            </div>
          ))}
        </dl>
      </aside>
    </div>
  );
}
