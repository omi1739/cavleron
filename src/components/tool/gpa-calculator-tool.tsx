"use client";

import { useMemo, useState } from "react";
import { Alert, Button, IconButton } from "@/components/ui";
import { GRADE_SCALE_4, computeGpa, roundTo, type CourseInput } from "@/lib/study/grades";

interface CourseRow extends CourseInput {
  id: number;
}

let rowId = 0;

export function GpaCalculatorTool() {
  const [rows, setRows] = useState<CourseRow[]>([
    { id: (rowId += 1), name: "", credits: 3, grade: "A+" },
    { id: (rowId += 1), name: "", credits: 3, grade: "A" },
    { id: (rowId += 1), name: "", credits: 3, grade: "B+" },
  ]);
  const result = useMemo(() => computeGpa(rows), [rows]);
  const patch = (id: number, change: Partial<CourseRow>) =>
    setRows((list) => list.map((row) => (row.id === id ? { ...row, ...change } : row)));

  return (
    <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr] lg:items-start">
      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <h2 className="font-display text-xl font-semibold text-ink">Courses this term</h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-faint">
          Add one row per course with its credit hours and letter grade. Rows without a valid grade or credits are
          skipped and counted so you can spot mistakes.
        </p>
        <div className="mt-4 space-y-2.5">
          {rows.map((row, index) => (
            <div key={row.id} className="grid grid-cols-[1fr_72px_92px_32px] gap-2 rounded-xl border border-line bg-paper/60 p-2.5">
              <input
                className="input-base"
                placeholder={`Course ${index + 1}`}
                aria-label={`Course ${index + 1} name`}
                value={row.name ?? ""}
                onChange={(event) => patch(row.id, { name: event.target.value })}
              />
              <input
                className="input-base"
                type="number"
                min={0}
                max={15}
                step={0.5}
                inputMode="decimal"
                aria-label={`Course ${index + 1} credits`}
                value={row.credits}
                onChange={(event) => patch(row.id, { credits: Number(event.target.value) })}
              />
              <select
                className="input-base"
                aria-label={`Course ${index + 1} grade`}
                value={row.grade}
                onChange={(event) => patch(row.id, { grade: event.target.value })}
              >
                {GRADE_SCALE_4.map((band) => (
                  <option key={band.grade} value={band.grade}>
                    {band.grade} · {band.points.toFixed(1)}
                  </option>
                ))}
              </select>
              <IconButton
                icon="trash"
                label={`Remove course ${index + 1}`}
                size="sm"
                variant="ghost"
                onClick={() => setRows((list) => list.filter((item) => item.id !== row.id))}
              />
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon="plus"
            onClick={() => setRows((list) => [...list, { id: (rowId += 1), name: "", credits: 3, grade: "A" }])}
          >
            Add course
          </Button>
          <Button variant="ghost" icon="trash" onClick={() => setRows([{ id: (rowId += 1), name: "", credits: 3, grade: "A" }])}>
            Reset
          </Button>
        </div>
      </section>

      <aside className="space-y-3 rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <div className="rounded-xl border border-brand/25 bg-brand-soft/60 px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-deep">Your GPA</p>
          <p className="mt-1 font-display text-4xl font-semibold tabular-nums text-ink">
            {result.counted ? roundTo(result.gpa, 2).toFixed(2) : "—"}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-ink-soft">
            {result.counted} course{result.counted === 1 ? "" : "s"} · {roundTo(result.totalCredits, 2)} credit hours ·{" "}
            {roundTo(result.qualityPoints, 1)} quality points
          </p>
        </div>
        {result.skipped > 0 && (
          <Alert tone="warning">
            {result.skipped} row{result.skipped === 1 ? " was" : "s were"} skipped — a counted row needs a positive
            credit value and a grade from the list.
          </Alert>
        )}
        <p className="text-xs leading-relaxed text-ink-faint">
          The list uses a common UGC-style 4.00 scale (A+ = 4.00, A = 4.00, A− = 3.70, … F = 0.00). Your university may
          publish different grade points — check its rules before you rely on this result.
        </p>
      </aside>
    </div>
  );
}
