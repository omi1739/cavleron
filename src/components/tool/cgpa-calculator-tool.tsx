"use client";

import { useMemo, useState } from "react";
import { Alert, Button, IconButton } from "@/components/ui";
import { computeCgpa, roundTo, type SemesterInput } from "@/lib/study/grades";

interface SemesterRow extends SemesterInput {
  id: number;
}

let rowId = 0;

export function CgpaCalculatorTool() {
  const [rows, setRows] = useState<SemesterRow[]>([
    { id: (rowId += 1), name: "Semester 1", credits: 20, gpa: 3.5 },
    { id: (rowId += 1), name: "Semester 2", credits: 20, gpa: 3.75 },
  ]);
  const result = useMemo(() => computeCgpa(rows), [rows]);
  const patch = (id: number, change: Partial<SemesterRow>) =>
    setRows((list) => list.map((row) => (row.id === id ? { ...row, ...change } : row)));

  return (
    <div className="grid gap-5 lg:grid-cols-[1.45fr_1fr] lg:items-start">
      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <h2 className="font-display text-xl font-semibold text-ink">Semester results</h2>
        <p className="mt-1 text-xs leading-relaxed text-ink-faint">
          Enter each semester’s completed credit hours and its GPA. Semesters with more credits weigh more, which is how
          a cumulative GPA is normally worked out.
        </p>
        <div className="mt-4 space-y-2.5">
          {rows.map((row, index) => (
            <div key={row.id} className="grid grid-cols-[1fr_76px_86px_32px] gap-2 rounded-xl border border-line bg-paper/60 p-2.5">
              <input
                className="input-base"
                placeholder={`Semester ${index + 1}`}
                aria-label={`Semester ${index + 1} name`}
                value={row.name ?? ""}
                onChange={(event) => patch(row.id, { name: event.target.value })}
              />
              <input
                className="input-base"
                type="number"
                min={0}
                max={60}
                step={1}
                inputMode="decimal"
                aria-label={`Semester ${index + 1} credits`}
                value={row.credits}
                onChange={(event) => patch(row.id, { credits: Number(event.target.value) })}
              />
              <input
                className="input-base"
                type="number"
                min={0}
                max={5}
                step={0.01}
                inputMode="decimal"
                aria-label={`Semester ${index + 1} GPA`}
                value={row.gpa}
                onChange={(event) => patch(row.id, { gpa: Number(event.target.value) })}
              />
              <IconButton
                icon="trash"
                label={`Remove semester ${index + 1}`}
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
            onClick={() =>
              setRows((list) => [...list, { id: (rowId += 1), name: `Semester ${list.length + 1}`, credits: 20, gpa: 0 }])
            }
          >
            Add semester
          </Button>
          <Button
            variant="ghost"
            icon="trash"
            onClick={() => setRows([{ id: (rowId += 1), name: "Semester 1", credits: 20, gpa: 0 }])}
          >
            Reset
          </Button>
        </div>
        <p className="mt-3 text-[11px] text-ink-faint">Columns: semester name · credit hours · GPA.</p>
      </section>

      <aside className="space-y-3 rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <div className="rounded-xl border border-brand/25 bg-brand-soft/60 px-4 py-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-deep">Your CGPA</p>
          <p className="mt-1 font-display text-4xl font-semibold tabular-nums text-ink">
            {result.counted ? roundTo(result.cgpa, 2).toFixed(2) : "—"}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-ink-soft">
            {result.counted} semester{result.counted === 1 ? "" : "s"} · {roundTo(result.totalCredits, 2)} total credits ·{" "}
            {roundTo(result.totalPoints, 1)} grade points
          </p>
        </div>
        {result.skipped > 0 && (
          <Alert tone="warning">
            {result.skipped} row{result.skipped === 1 ? " was" : "s were"} skipped — a GPA must be between 0 and 5 and
            credits must be positive.
          </Alert>
        )}
        <p className="text-xs leading-relaxed text-ink-faint">
          This assumes every semester counts in full towards the degree. Check your university’s regulations about
          retakes and excluded semesters.
        </p>
      </aside>
    </div>
  );
}
