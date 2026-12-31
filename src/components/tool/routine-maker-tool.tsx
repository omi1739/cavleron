"use client";

import { useState } from "react";
import { Alert, Button, Field, IconButton } from "@/components/ui";
import { downloadBlob } from "@/lib/download";
import { useLocalStorageState } from "@/lib/hooks/use-local-storage";
import { DAY_NAMES, isListOf, isRoutineEntry, MAX_SAVED_ITEMS, newEntryId, type RoutineEntry } from "@/lib/study/planner";
import { drawWeeklyPng } from "@/lib/study/weekly-image";

const STORAGE_KEY = "student-toolkit.routine.v1";
const isRoutineList = isListOf(isRoutineEntry);

export function RoutineMakerTool() {
  const [entries, setEntries, , storageFailed] = useLocalStorageState<RoutineEntry[]>(STORAGE_KEY, [], isRoutineList);
  const [day, setDay] = useState(0);
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("10:20");
  const [subject, setSubject] = useState("");
  const [room, setRoom] = useState("");
  const [teacher, setTeacher] = useState("");
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    if (!subject.trim()) {
      setError("Enter the subject or course name.");
      return;
    }
    if (end && start && end <= start) {
      setError("The end time should be after the start time.");
      return;
    }
    if (entries.length >= MAX_SAVED_ITEMS) {
      setError(`You can save up to ${MAX_SAVED_ITEMS} classes on this device. Delete an old one to add another.`);
      return;
    }
    setError(null);
    setEntries((list) => [
      ...list,
      {
        id: newEntryId(),
        day,
        start,
        end,
        subject: subject.trim().slice(0, 80),
        room: room.trim().slice(0, 40),
        teacher: teacher.trim().slice(0, 80),
      },
    ]);
    setSubject("");
  };

  const exportPng = async () => {
    try {
      const blob = await drawWeeklyPng({
        heading: "Weekly class routine",
        subtitle: "Made with Student Toolkit · processed in your browser",
        emptyText: "No classes",
        rows: entries.map((entry) => ({
          day: entry.day,
          start: entry.start,
          end: entry.end,
          title: entry.subject,
          detail: [entry.room, entry.teacher].filter(Boolean).join(" · "),
        })),
      });
      downloadBlob(blob, "class-routine.png");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The routine image could not be created.");
    }
  };

  return (
    <div className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      {storageFailed && (
        <Alert tone="warning" title="This browser is not saving your routine">
          Local storage is blocked (usually private browsing or a full disk), so your timetable disappears when this
          tab closes. Keep the tab open, or export the PNG somewhere safe.
        </Alert>
      )}
      <section className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <h2 className="font-display text-xl font-semibold text-ink">Add a class</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-6">
          <Field label="Day" htmlFor="rt-day">
            <select id="rt-day" className="input-base" value={day} onChange={(e) => setDay(Number(e.target.value))}>
              {DAY_NAMES.map((name, index) => (
                <option key={name} value={index}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Starts" htmlFor="rt-start">
            <input id="rt-start" className="input-base" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Ends" htmlFor="rt-end">
            <input id="rt-end" className="input-base" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
          <Field label="Subject" htmlFor="rt-subject" className="sm:col-span-2">
            <input id="rt-subject" className="input-base" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={80} placeholder="Physics II" />
          </Field>
          <Field label="Room" htmlFor="rt-room">
            <input id="rt-room" className="input-base" value={room} onChange={(e) => setRoom(e.target.value)} maxLength={40} placeholder="305" />
          </Field>
          <Field label="Teacher (optional)" htmlFor="rt-teacher" className="sm:col-span-2">
            <input id="rt-teacher" className="input-base" value={teacher} onChange={(e) => setTeacher(e.target.value)} maxLength={80} placeholder="Dr. Rahman" />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button icon="plus" onClick={add}>
            Add class
          </Button>
          <Button variant="secondary" icon="download" disabled={entries.length === 0} onClick={() => void exportPng()}>
            Download routine as PNG
          </Button>
          <Button variant="ghost" icon="trash" disabled={entries.length === 0} onClick={() => setEntries([])}>
            Clear routine
          </Button>
        </div>
      </section>

      <section aria-label="Weekly routine" className="rounded-3xl border border-line bg-card p-4 shadow-card sm:p-6">
        <h2 className="font-display text-xl font-semibold text-ink">Your week</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {DAY_NAMES.map((dayName, index) => {
            const items = entries.filter((entry) => entry.day === index).sort((a, b) => a.start.localeCompare(b.start));
            return (
              <div key={dayName} className="rounded-2xl border border-line bg-paper/60 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand">{dayName}</p>
                {items.length === 0 ? (
                  <p className="mt-2 text-xs text-ink-faint">No classes yet</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {items.map((entry) => (
                      <li key={entry.id} className="flex items-start justify-between gap-2 rounded-lg border border-line bg-card px-2.5 py-2">
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-ink">{entry.subject}</p>
                          <p className="text-[11px] text-ink-faint tabular-nums">
                            {entry.start || "—"}–{entry.end || "—"}
                            {entry.room ? ` · ${entry.room}` : ""}
                            {entry.teacher ? ` · ${entry.teacher}` : ""}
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
          Your routine is saved in this browser only and never uploaded. The PNG is drawn on your device at high
          resolution for printing.
        </p>
      </section>
    </div>
  );
}
