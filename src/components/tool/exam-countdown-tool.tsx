"use client";

import { useEffect, useState } from "react";
import { Alert, Badge, Button, Field, IconButton } from "@/components/ui";
import { useLocalStorageState } from "@/lib/hooks/use-local-storage";
import {
  describeDue,
  isExamEntry,
  isListOf,
  localDateString,
  MAX_SAVED_ITEMS,
  newEntryId,
  type ExamEntry,
} from "@/lib/study/planner";

const STORAGE_KEY = "student-toolkit.exams.v1";
const isExamList = isListOf(isExamEntry);

function countdownParts(targetMs: number, nowMs: number): string {
  const remaining = targetMs - nowMs;
  if (remaining <= 0) return "Finished";
  const seconds = Math.floor(remaining / 1000);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(secs)}s`;
}

export function ExamCountdownTool() {
  const [entries, setEntries, , storageFailed] = useLocalStorageState<ExamEntry[]>(STORAGE_KEY, [], isExamList);
  const [name, setName] = useState("");
  const [date, setDate] = useState(localDateString(new Date()));
  const [start, setStart] = useState("09:00");
  const [room, setRoom] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const add = () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Give the exam a name first.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError("Choose the exam date.");
      return;
    }
    if (entries.length >= MAX_SAVED_ITEMS) {
      setError(`You can save up to ${MAX_SAVED_ITEMS} exams on this device. Delete an old one to add another.`);
      return;
    }
    setError(null);
    setEntries((list) =>
      [...list, { id: newEntryId(), name: cleanName.slice(0, 120), date, start: start || "09:00", room: room.trim().slice(0, 60) }].sort((a, b) =>
        `${a.date}T${a.start}`.localeCompare(`${b.date}T${b.start}`),
      ),
    );
    setName("");
    setRoom("");
  };

  return (
    <div className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      {storageFailed && (
        <Alert tone="warning" title="This browser is not saving your list">
          Local storage is blocked (usually private browsing or a full disk), so anything you add here disappears when
          this tab closes. Keep the tab open, or copy the details somewhere safe.
        </Alert>
      )}
      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <h2 className="font-display text-xl font-semibold text-ink">Add an exam</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-4">
          <Field label="Exam name" htmlFor="exam-name" className="sm:col-span-2">
            <input id="exam-name" className="input-base" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Physics final" />
          </Field>
          <Field label="Date" htmlFor="exam-date">
            <input id="exam-date" className="input-base" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Starts at" htmlFor="exam-start">
            <input id="exam-start" className="input-base" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Room (optional)" htmlFor="exam-room">
            <input id="exam-room" className="input-base" value={room} onChange={(e) => setRoom(e.target.value)} maxLength={60} placeholder="Room 305" />
          </Field>
        </div>
        <Button className="mt-4" icon="plus" onClick={add}>
          Add exam
        </Button>
      </section>

      {entries.length > 0 && (
        <section aria-label="Upcoming exams" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
          <h2 className="font-display text-xl font-semibold text-ink">Countdowns</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {entries.map((entry) => {
              const target = new Date(`${entry.date}T${entry.start || "09:00"}:00`);
              const finished = target.getTime() <= now;
              const due = describeDue(entry.date, new Date(now));
              return (
                <li key={entry.id} className="rounded-2xl border border-line bg-paper/70 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{entry.name}</p>
                      <p className="mt-0.5 text-xs text-ink-faint">
                        {entry.date} · {entry.start || "09:00"}
                        {entry.room ? ` · ${entry.room}` : ""}
                      </p>
                    </div>
                    <IconButton
                      icon="trash"
                      label={`Delete exam ${entry.name}`}
                      size="sm"
                      variant="ghost"
                      onClick={() => setEntries((list) => list.filter((item) => item.id !== entry.id))}
                    />
                  </div>
                  <p className="mt-3 font-display text-2xl font-semibold tabular-nums text-ink">
                    {countdownParts(target.getTime(), now)}
                  </p>
                  <div className="mt-2">
                    <Badge tone={finished ? "neutral" : due.tone === "ok" ? "ok" : due.tone === "warning" ? "accent" : "danger"}>
                      {finished ? "Over" : due.text}
                    </Badge>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-xs leading-relaxed text-ink-faint">
            Exams are saved in this browser only. Browser notifications are not used, so there are no notification
            permissions to grant — keep this page open to watch a countdown, or check the list another time.
          </p>
        </section>
      )}
    </div>
  );
}
