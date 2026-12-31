/**
 * Study planning data model (exam countdown, deadline tracker, routine and
 * study planner). Records are small, plain objects stored in localStorage and
 * re-validated on read.
 */

export const DAY_NAMES = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] as const;
export const DAY_SHORT = ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"] as const;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface ExamEntry {
  id: string;
  name: string;
  /** Local date, YYYY-MM-DD. */
  date: string;
  start: string;
  room: string;
}

export interface DeadlineEntry {
  id: string;
  title: string;
  course: string;
  /** Local date, YYYY-MM-DD. */
  due: string;
  done: boolean;
}

export interface RoutineEntry {
  id: string;
  /** 0 = Saturday … 6 = Friday. */
  day: number;
  start: string;
  end: string;
  subject: string;
  room: string;
  teacher: string;
}

export interface StudyEntry {
  id: string;
  day: number;
  start: string;
  end: string;
  subject: string;
  note: string;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return cleaned.length > max ? cleaned.slice(0, max) : cleaned;
}

const idOk = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9_-]{1,48}$/.test(value);
const dateOk = (value: unknown) => {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) return false;
  // Reject impossible calendar dates (2026-02-31, 2026-13-05): the pattern
  // alone would let them through and the countdown would show NaN days.
  const [year, month, day] = value.split("-").map(Number);
  const roundTrip = new Date(year, month - 1, day);
  return (
    roundTrip.getFullYear() === year && roundTrip.getMonth() === month - 1 && roundTrip.getDate() === day
  );
};
const timeOk = (value: unknown) => typeof value === "string" && (value === "" || TIME_PATTERN.test(value));
const dayOk = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 6;

export function isExamEntry(value: unknown): value is ExamEntry {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    idOk(record.id) &&
    text(record.name, 120) !== null &&
    dateOk(record.date) &&
    timeOk(record.start) &&
    text(record.room ?? "", 60) !== null
  );
}

export function isDeadlineEntry(value: unknown): value is DeadlineEntry {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    idOk(record.id) &&
    text(record.title, 160) !== null &&
    text(record.course ?? "", 80) !== null &&
    dateOk(record.due) &&
    typeof record.done === "boolean"
  );
}

export function isRoutineEntry(value: unknown): value is RoutineEntry {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    idOk(record.id) &&
    dayOk(record.day) &&
    timeOk(record.start) &&
    timeOk(record.end) &&
    text(record.subject, 80) !== null &&
    text(record.room ?? "", 40) !== null &&
    text(record.teacher ?? "", 80) !== null
  );
}

export function isStudyEntry(value: unknown): value is StudyEntry {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    idOk(record.id) &&
    dayOk(record.day) &&
    timeOk(record.start) &&
    timeOk(record.end) &&
    text(record.subject, 80) !== null &&
    text(record.note ?? "", 120) !== null
  );
}

/** Maximum records kept in one stored list (must match the read validator). */
export const MAX_SAVED_ITEMS = 300;

export function isListOf<T>(check: (item: unknown) => item is T) {
  return (value: unknown): value is T[] =>
    Array.isArray(value) && value.length <= MAX_SAVED_ITEMS && value.every(check);
}

export function newEntryId(): string {
  return `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Local YYYY-MM-DD for a Date. */
export function localDateString(date: Date): string {
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Whole days from today until the given YYYY-MM-DD date (negative when past). */
export function daysUntil(dateText: string, now: Date = new Date()): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText);
  if (!match) return Number.NaN;
  const target = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/** "2 days left" / "Due today" / "3 days overdue". */
export function describeDue(dateText: string, now: Date = new Date()): { text: string; tone: "ok" | "warning" | "danger" } {
  const days = daysUntil(dateText, now);
  if (Number.isNaN(days)) return { text: "Date not set", tone: "warning" };
  if (days === 0) return { text: "Due today", tone: "danger" };
  if (days === 1) return { text: "Due tomorrow", tone: "warning" };
  if (days > 1) return { text: `${days} days left`, tone: days <= 3 ? "warning" : "ok" };
  if (days === -1) return { text: "1 day overdue", tone: "danger" };
  return { text: `${-days} days overdue`, tone: "danger" };
}
