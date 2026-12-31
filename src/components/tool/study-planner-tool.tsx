"use client";

import { useState } from "react";
import { Alert, Button, Field, IconButton } from "@/components/ui";
import { downloadBlob } from "@/lib/download";
import { useLocalStorageState } from "@/lib/hooks/use-local-storage";
import { DAY_NAMES, isListOf, isStudyEntry, MAX_SAVED_ITEMS, newEntryId, type StudyEntry } from "@/lib/study/planner";
import { drawWeeklyPng } from "@/lib/study/weekly-image";

const STORAGE_KEY = "student-toolkit.study-planner.v1";
const isStudyList = isListOf(isStudyEntry);

export function StudyPlannerTool() {
  const [entries, setEntries, , storageFailed] = useLocalStorageState<StudyEntry[]>(STORAGE_KEY, [], isStudyList);
  const [day, setDay] = useState(0);
  const [start, setStart] = useState("18:00");
  const [end, setEnd] = useState("19:00");
  const [subject, setSubject] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    if (!subject.trim()) {
      setError("Enter what you plan to study.");
      return;
    }
    if (end && start && end <= start) {
      setError("The end time should be after the start time.");
      return;
    }
    if (entries.length >= MAX_SAVED_ITEMS) {
      setError(`You can save up to ${MAX_SAVED_ITEMS} study sessions on this device. Delete an old one to add another.`);
      return;
    }
    setError(null);
    setEntries((list) => [
      ...list,
      { id: newEntryId(), day, start, end, subject: subject.trim().slice(0, 80), note: note.trim().slice(0, 120) },
    ]);
    setSubject("");
    setNote("");
  };

  const exportPng = async () => {
    try {
      const blob = await drawWeeklyPng({
        heading: "Weekly study plan",
        subtitle: "Made with Student Toolkit · processed in your browser",
        emptyText: "Free",
        rows: entries.map((entry) => ({ day: entry.day, start: entry.start, end: entry.end, title: entry.subject, detail: entry.note })),
      });
      downloadBlob(blob, "study-plan.png");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The study plan image could not be created.");
    }
  };

  const totalMinutes = entries.reduce((sum, entry) => {
    if (!entry.start || !entry.end) return sum;
    const [sh, sm] = entry.start.split(":").map(Number);
    const [eh, em] = entry.end.split(":").map(Number);
    const minutes = eh * 60 + em - (sh * 60 + sm);
    return minutes > 0 ? sum + minutes : sum;
  }, 0);

  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;

  return (
    <div className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      {storageFailed && (
        <Alert tone="warning" title="This browser is not saving your plan">
          Local storage is blocked (usually private browsing or a full disk), so your study plan disappears when this
          tab closes. Keep the tab open, or export the PNG somewhere safe.
        </Alert>
      )}
      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <h2 className="font-display text-xl font-semibold text-ink">Plan a study session</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-6">
          <Field label="Day" htmlFor="sp-day">
            <select id="sp-day" className="input-base" value={day} onChange={(e) => setDay(Number(e.target.value))}>
              {DAY_NAMES.map((name, index) => (
                <option key={name} value={index}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="From" htmlFor="sp-start">
            <input id="sp-start" className="input-base" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="To" htmlFor="sp-end">
            <input id="sp-end" className="input-base" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
          <Field label="Subject" htmlFor="sp-subject" className="sm:col-span-2">
            <input id="sp-subject" className="input-base" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={80} placeholder="Calculus revision" />
          </Field>
          <Field label="Note (optional)" htmlFor="sp-note">
            <input id="sp-note" className="input-base" value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="Chapter 3 problems" />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button icon="plus" onClick={add}>
            Add session
          </Button>
          <Button variant="secondary" icon="download" disabled={entries.length === 0} onClick={() => void exportPng()}>
            Download plan as PNG
          </Button>
          <Button variant="ghost" icon="trash" disabled={entries.length === 0} onClick={() => setEntries([])}>
            Clear plan
          </Button>
          <span className="ml-auto text-xs text-ink-faint tabular-nums">
            {entries.length} session{entries.length === 1 ? "" : "s"} · {hours}h {mins}m planned
          </span>
        </div>
      </section>

      <section aria-label="Weekly study plan" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <h2 className="font-display text-xl font-semibold text-ink">Your week</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {DAY_NAMES.map((dayName, index) => {
            const items = entries.filter((entry) => entry.day === index).sort((a, b) => a.start.localeCompare(b.start));
            return (
              <div key={dayName} className="rounded-2xl border border-line bg-paper/60 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand">{dayName}</p>
                {items.length === 0 ? (
                  <p className="mt-2 text-xs text-ink-faint">Free</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {items.map((entry) => (
                      <li key={entry.id} className="flex items-start justify-between gap-2 rounded-lg border border-line bg-card px-2.5 py-2">
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-ink">{entry.subject}</p>
                          <p className="text-[11px] text-ink-faint tabular-nums">
                            {entry.start || "—"}–{entry.end || "—"}
                            {entry.note ? ` · ${entry.note}` : ""}
                          </p>
                        </div>
                        <IconButton
                          icon="x"
                          label={`Remove ${entry.subject} on ${dayName}`}
                          size="xs"
                          variant="ghost"
                          onClick={() => setEntries((list) => list.filter((item) => item.id !== entry.id))}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-4 text-xs leading-relaxed text-ink-faint">
          Your plan is saved in this browser only. Tips: keep sessions to 45–60 minutes, leave gaps between subjects, and
          plan the hardest subject for when you are most awake.
        </p>
      </section>
    </div>
  );
}
