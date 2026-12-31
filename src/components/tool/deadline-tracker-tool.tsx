"use client";

import { useEffect, useState } from "react";
import { Alert, Badge, Button, Field, IconButton } from "@/components/ui";
import { useLocalStorageState } from "@/lib/hooks/use-local-storage";
import {
  describeDue,
  isDeadlineEntry,
  isListOf,
  localDateString,
  MAX_SAVED_ITEMS,
  newEntryId,
  type DeadlineEntry,
} from "@/lib/study/planner";

const STORAGE_KEY = "student-toolkit.deadlines.v1";
const isDeadlineList = isListOf(isDeadlineEntry);

export function DeadlineTrackerTool() {
  const [entries, setEntries, , storageFailed] = useLocalStorageState<DeadlineEntry[]>(STORAGE_KEY, [], isDeadlineList);
  const [title, setTitle] = useState("");
  const [course, setCourse] = useState("");
  const [due, setDue] = useState(localDateString(new Date()));
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Refresh the "days left" badges on their own, so a tab left open overnight
  // does not keep showing yesterday's countdown.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const add = () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("Give the assignment a title first.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) {
      setError("Choose a due date.");
      return;
    }
    if (entries.length >= MAX_SAVED_ITEMS) {
      setError(`You can save up to ${MAX_SAVED_ITEMS} assignments on this device. Delete an old one to add another.`);
      return;
    }
    setError(null);
    setEntries((list) =>
      [...list, { id: newEntryId(), title: cleanTitle.slice(0, 160), course: course.trim().slice(0, 80), due, done: false }].sort(
        (a, b) => Number(a.done) - Number(b.done) || a.due.localeCompare(b.due),
      ),
    );
    setTitle("");
    setCourse("");
  };

  const toggle = (id: string) =>
    setEntries((list) =>
      list
        .map((entry) => (entry.id === id ? { ...entry, done: !entry.done } : entry))
        .sort((a, b) => Number(a.done) - Number(b.done) || a.due.localeCompare(b.due)),
    );

  return (
    <div className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      {storageFailed && (
        <Alert tone="warning" title="This browser is not saving your list">
          Local storage is blocked (usually private browsing or a full disk), so your deadlines disappear when this tab
          closes. Keep the tab open, or copy the dates somewhere safe.
        </Alert>
      )}
      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <h2 className="font-display text-xl font-semibold text-ink">Add an assignment</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-4">
          <Field label="Assignment" htmlFor="dl-title" className="sm:col-span-2">
            <input id="dl-title" className="input-base" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="Chapter 4 problems" />
          </Field>
          <Field label="Course" htmlFor="dl-course">
            <input id="dl-course" className="input-base" value={course} onChange={(e) => setCourse(e.target.value)} maxLength={80} placeholder="PHY 101" />
          </Field>
          <Field label="Due date" htmlFor="dl-due">
            <input id="dl-due" className="input-base" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
        </div>
        <Button className="mt-4" icon="plus" onClick={add}>
          Add deadline
        </Button>
      </section>

      {entries.length > 0 && (
        <section aria-label="Assignment deadlines" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
          <h2 className="font-display text-xl font-semibold text-ink">
            {entries.filter((entry) => !entry.done).length} open · {entries.filter((entry) => entry.done).length} done
          </h2>
          <ul className="mt-4 space-y-2.5">
            {entries.map((entry) => {
              const dueInfo = describeDue(entry.due, new Date(now));
              return (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-paper/70 px-3.5 py-3"
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#0c6b52]"
                    checked={entry.done}
                    aria-label={`Mark ${entry.title} as ${entry.done ? "not done" : "done"}`}
                    onChange={() => toggle(entry.id)}
                  />
                  <div className="min-w-0 flex-1">
                    <p className={`truncate font-semibold ${entry.done ? "text-ink-faint line-through" : "text-ink"}`}>
                      {entry.title}
                    </p>
                    <p className="text-xs text-ink-faint">
                      {entry.course ? `${entry.course} · ` : ""}Due {entry.due}
                    </p>
                  </div>
                  {!entry.done && (
                    <Badge tone={dueInfo.tone === "ok" ? "ok" : dueInfo.tone === "warning" ? "accent" : "danger"}>
                      {dueInfo.text}
                    </Badge>
                  )}
                  <IconButton
                    icon="trash"
                    label={`Delete ${entry.title}`}
                    size="sm"
                    variant="ghost"
                    onClick={() => setEntries((list) => list.filter((item) => item.id !== entry.id))}
                  />
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-xs leading-relaxed text-ink-faint">
            Deadlines are saved in this browser only. The page calculates “days left” from today’s date on your device.
          </p>
        </section>
      )}
    </div>
  );
}
