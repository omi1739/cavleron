"use client";

import { useState } from "react";
import { Alert, Field } from "@/components/ui";
import { attendanceStats, roundTo } from "@/lib/study/grades";

export function AttendanceCalculatorTool() {
  const [attended, setAttended] = useState("18");
  const [total, setTotal] = useState("20");
  const [required, setRequired] = useState("75");

  const attendedValue = Number(attended);
  const totalValue = Number(total);
  const requiredValue = Number(required);
  const blank = attended.trim() === "" || total.trim() === "" || required.trim() === "";
  const stats = blank ? null : attendanceStats(attendedValue, totalValue, requiredValue);

  return (
    <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr] lg:items-start">
      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <h2 className="font-display text-xl font-semibold text-ink">Your attendance</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field label="Classes attended" htmlFor="att-attended">
            <input
              id="att-attended"
              className="input-base"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={attended}
              onChange={(event) => setAttended(event.target.value)}
            />
          </Field>
          <Field label="Classes held so far" htmlFor="att-total">
            <input
              id="att-total"
              className="input-base"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={total}
              onChange={(event) => setTotal(event.target.value)}
            />
          </Field>
          <Field label="Required (%)" htmlFor="att-required" hint="Check your department’s rule — many use 75%.">
            <input
              id="att-required"
              className="input-base"
              type="number"
              min={1}
              max={100}
              step={1}
              inputMode="numeric"
              value={required}
              onChange={(event) => setRequired(event.target.value)}
            />
          </Field>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-ink-faint">
          The estimate assumes every future class you attend adds to both counts. If your department counts attendance
          per class or per week differently, treat this as a guide and confirm with your teacher.
        </p>
      </section>

      <aside className="space-y-3 rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        {!stats ? (
          <Alert tone="warning">Enter numbers with attended ≤ held and a required percentage between 1 and 100.</Alert>
        ) : (
          <>
            <div className="rounded-xl border border-brand/25 bg-brand-soft/60 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-deep">Attendance</p>
              <p className="mt-1 font-display text-4xl font-semibold tabular-nums text-ink">
                {roundTo(stats.percent, 1).toFixed(1)}%
              </p>
              <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                {attendedValue} of {totalValue} classes · requirement {stats.requiredPercent}%
              </p>
            </div>
            {stats.meets ? (
              <Alert
                tone="success"
                title={`You can still miss ${stats.canMiss} more class${stats.canMiss === 1 ? "" : "es"}`}
              >
                Missing {stats.canMiss + 1} class{stats.canMiss === 0 ? "" : "es"} in total would take you below{" "}
                {stats.requiredPercent}%.
              </Alert>
            ) : stats.reachable ? (
              <Alert
                tone="warning"
                title={`Attend ${stats.mustAttend} more class${stats.mustAttend === 1 ? "" : "es"} in a row`}
              >
                Attending {stats.mustAttend} consecutive class{stats.mustAttend === 1 ? "" : "es"} brings you back up
                to {stats.requiredPercent}%.
              </Alert>
            ) : (
              <Alert tone="error" title="100% can no longer be reached">
                At least one class has already been missed, so a 100% requirement cannot be met. Ask your department
                whether a condonation is possible.
              </Alert>
            )}
          </>
        )}
      </aside>
    </div>
  );
}
