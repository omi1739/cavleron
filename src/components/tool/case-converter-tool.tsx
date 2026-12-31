"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { cx } from "@/lib/cx";
import { CASE_OPTIONS, convertCase, type CaseStyle } from "@/lib/study/text";

export function CaseConverterTool() {
  const [text, setText] = useState("");
  const [style, setStyle] = useState<CaseStyle>("title");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const output = convertCase(text, style);

  async function copyOutput() {
    try {
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(output);
      setCopyState("copied");
    } catch {
      // Clipboard access can be blocked (insecure context, older WebKit, permissions).
      setCopyState("failed");
    }
    window.setTimeout(() => setCopyState("idle"), 2400);
  }

  return (
    <div className="space-y-4">
      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <h2 className="text-[13px] font-semibold text-ink">Choose a style</h2>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Text case style">
          {CASE_OPTIONS.map((option) => {
            const active = style === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStyle(option.id)}
                className={cx(
                  "rounded-lg border px-3 py-1.5 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand",
                  active
                    ? "border-brand bg-brand text-white"
                    : "border-line-strong bg-card text-ink-soft hover:border-brand/40 hover:text-ink",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-ink-faint">
          {CASE_OPTIONS.find((option) => option.id === style)?.hint}
        </p>

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div>
            <label htmlFor="cc-input" className="text-[13px] font-semibold text-ink">
              Original text
            </label>
            <textarea
              id="cc-input"
              className="input-base mt-2 min-h-[220px] resize-y leading-relaxed"
              placeholder="Paste your text here…"
              value={text}
              onChange={(event) => setText(event.target.value)}
              spellCheck={false}
            />
          </div>
          <div>
            <label htmlFor="cc-output" className="text-[13px] font-semibold text-ink">
              Converted text
            </label>
            <textarea
              id="cc-output"
              className="input-base mt-2 min-h-[220px] resize-y leading-relaxed"
              value={output}
              readOnly
              spellCheck={false}
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon="copy"
            disabled={!output}
            onClick={() => void copyOutput()}
          >
            {copyState === "copied" ? "Copied" : "Copy converted text"}
          </Button>
          <Button variant="ghost" size="sm" icon="trash" disabled={!text} onClick={() => setText("")}>
            Clear
          </Button>
          {copyState === "failed" && (
            <p role="status" className="text-xs font-medium text-danger">
              The browser blocked copying — select the text and press Ctrl+C.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
