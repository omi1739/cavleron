import { describe, expect, it } from "vitest";
import {
  DAY_NAMES,
  describeDue,
  daysUntil,
  isDeadlineEntry,
  isExamEntry,
  isRoutineEntry,
  isStudyEntry,
  localDateString,
  type DeadlineEntry,
  type ExamEntry,
} from "./planner";

describe("daysUntil", () => {
  const now = new Date(2026, 11, 30); // 30 Dec 2026

  it("counts calendar days from today", () => {
    expect(daysUntil("2026-12-30", now)).toBe(0);
    expect(daysUntil("2026-12-31", now)).toBe(1);
    expect(daysUntil("2027-01-09", now)).toBe(10);
    expect(daysUntil("2026-12-29", now)).toBe(-1);
  });

  it("returns NaN for a bad date", () => {
    expect(daysUntil("30/12/2026", now)).toBeNaN();
  });
});

describe("describeDue", () => {
  const now = new Date(2026, 11, 30);

  it("describes due dates relative to today", () => {
    expect(describeDue("2026-12-30", now)).toEqual({ text: "Due today", tone: "danger" });
    expect(describeDue("2026-12-31", now)).toEqual({ text: "Due tomorrow", tone: "warning" });
    expect(describeDue("2027-01-02", now)).toEqual({ text: "3 days left", tone: "warning" });
    expect(describeDue("2027-01-20", now)).toEqual({ text: "21 days left", tone: "ok" });
    expect(describeDue("2026-12-29", now)).toEqual({ text: "1 day overdue", tone: "danger" });
    expect(describeDue("2026-12-20", now)).toEqual({ text: "10 days overdue", tone: "danger" });
  });
});

describe("localDateString", () => {
  it("formats a local date as YYYY-MM-DD", () => {
    expect(localDateString(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(localDateString(new Date(2026, 11, 30))).toBe("2026-12-30");
  });
});

describe("record validators", () => {
  it("accepts well-formed records", () => {
    const exam: ExamEntry = { id: "e1-ab", name: "Physics", date: "2026-12-30", start: "09:00", room: "" };
    const deadline: DeadlineEntry = { id: "d1", title: "Lab 2", course: "", due: "2027-01-05", done: false };
    expect(isExamEntry(exam)).toBe(true);
    expect(isDeadlineEntry(deadline)).toBe(true);
    expect(isRoutineEntry({ id: "r1", day: 0, start: "09:00", end: "10:20", subject: "Math", room: "", teacher: "" })).toBe(true);
    expect(isStudyEntry({ id: "s1", day: 6, start: "18:00", end: "19:00", subject: "Reading", note: "" })).toBe(true);
  });

  it("rejects malformed records", () => {
    expect(isExamEntry({ id: "e1", name: "P", date: "30-12-2026", start: "", room: "" })).toBe(false);
    expect(isExamEntry({ id: "bad id", name: "P", date: "2026-12-30", start: "", room: "" })).toBe(false);
    expect(isExamEntry({ id: "e1", name: 42, date: "2026-12-30", start: "", room: "" })).toBe(false);
    expect(isDeadlineEntry({ id: "d1", title: "x", course: "", due: "2027-01-05", done: "no" })).toBe(false);
    expect(isRoutineEntry({ id: "r1", day: 7, start: "09:00", end: "", subject: "Math", room: "", teacher: "" })).toBe(false);
    expect(isRoutineEntry({ id: "r1", day: 0, start: "9am", end: "", subject: "Math", room: "", teacher: "" })).toBe(false);
    expect(isStudyEntry({ id: "s1", day: 0, start: "18:00", end: "19:00", subject: "x", note: 5 })).toBe(false);
    expect(isStudyEntry("nope")).toBe(false);
  });

  it("lists the week Saturday to Friday", () => {
    expect(DAY_NAMES[0]).toBe("Saturday");
    expect(DAY_NAMES[6]).toBe("Friday");
    expect(DAY_NAMES).toHaveLength(7);
  });
});
