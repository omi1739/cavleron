import { describe, expect, it } from "vitest";
import { GRADE_SCALE_4, attendanceStats, computeCgpa, computeGpa, gradePoints, roundTo } from "./grades";

describe("gradePoints", () => {
  it("looks up the built-in 4.0 scale case-insensitively", () => {
    expect(gradePoints("a+")).toBe(4);
    expect(gradePoints(" B ")).toBe(3);
    expect(gradePoints("F")).toBe(0);
  });

  it("returns null for unknown grades", () => {
    expect(gradePoints("Z")).toBeNull();
    expect(gradePoints("")).toBeNull();
  });
});

describe("computeGpa", () => {
  it("computes a credit-weighted GPA", () => {
    const result = computeGpa([
      { name: "Physics", credits: 4, grade: "A+" },
      { name: "Math", credits: 3, grade: "B" },
      { name: "English", credits: 1, grade: "A-" },
    ]);
    // (4×4 + 3×3 + 1×3.7) / 8 = 28.7 / 8
    expect(result.totalCredits).toBe(8);
    expect(result.qualityPoints).toBeCloseTo(28.7, 5);
    expect(result.gpa).toBeCloseTo(3.5875, 4);
    expect(result.counted).toBe(3);
    expect(result.skipped).toBe(0);
  });

  it("skips invalid rows instead of failing", () => {
    const result = computeGpa([
      { credits: 3, grade: "A" },
      { credits: 0, grade: "A" },
      { credits: 3, grade: "" },
      { credits: 2, grade: "Z" },
    ]);
    expect(result.counted).toBe(1);
    expect(result.skipped).toBe(3);
    expect(result.gpa).toBe(4);
  });

  it("returns 0 when nothing counts", () => {
    expect(computeGpa([]).gpa).toBe(0);
  });

  it("accepts a custom grade scale", () => {
    const result = computeGpa([{ credits: 3, grade: "HD" }], [{ grade: "HD", points: 5 }]);
    expect(result.gpa).toBe(5);
  });

  it("exposes the default scale bands", () => {
    expect(GRADE_SCALE_4.length).toBeGreaterThan(8);
  });
});

describe("computeCgpa", () => {
  it("weights each semester by its credits", () => {
    const result = computeCgpa([
      { name: "Semester 1", credits: 20, gpa: 3.5 },
      { name: "Semester 2", credits: 30, gpa: 3.9 },
    ]);
    // (20×3.5 + 30×3.9) / 50 = (70 + 117) / 50 = 3.74
    expect(result.cgpa).toBeCloseTo(3.74, 6);
    expect(result.totalCredits).toBe(50);
    expect(result.counted).toBe(2);
  });

  it("skips invalid semesters", () => {
    const result = computeCgpa([
      { credits: 20, gpa: 4 },
      { credits: 0, gpa: 3.5 },
      { credits: 15, gpa: -1 },
      { credits: 15, gpa: 9 },
      { credits: Number.NaN, gpa: 3 },
    ]);
    expect(result.counted).toBe(1);
    expect(result.skipped).toBe(4);
    expect(result.cgpa).toBe(4);
  });

  it("returns 0 with no semesters", () => {
    expect(computeCgpa([]).cgpa).toBe(0);
  });
});

describe("attendanceStats", () => {
  it("says how many classes can still be missed", () => {
    // 18 of 20 attended = 90%; requirement 75% allows 18/0.75 = 24 total → 4 more misses.
    const result = attendanceStats(18, 20, 75);
    expect(result?.percent).toBeCloseTo(90, 6);
    expect(result?.canMiss).toBe(4);
    expect(result?.mustAttend).toBe(0);
  });

  it("says how many classes are needed to recover", () => {
    // 6 of 10 attended = 60%; require 75% → need (0.75×10 − 6) / 0.25 = 6 more in a row.
    const result = attendanceStats(6, 10, 75);
    expect(result?.percent).toBeCloseTo(60, 6);
    expect(result?.canMiss).toBe(0);
    expect(result?.mustAttend).toBe(6);
  });

  it("handles a perfect record and a 100% requirement", () => {
    expect(attendanceStats(10, 10, 75)?.canMiss).toBe(3);
    expect(attendanceStats(10, 10, 100)?.canMiss).toBe(0);
    const missed = attendanceStats(9, 10, 100);
    expect(missed?.reachable).toBe(false);
    expect(missed?.mustAttend).toBe(0);
  });

  it("handles no classes yet", () => {
    const result = attendanceStats(0, 0, 80);
    expect(result?.percent).toBe(0);
    // The first class attended is 1 of 1 = 100%, which already meets the rule.
    expect(result?.mustAttend).toBe(1);
    expect(result?.meets).toBe(false);
    expect(result?.reachable).toBe(true);
  });

  it("agrees with the UI branch for borderline percentages", () => {
    // 29/100 is 28.999999999999996 in floating point: the requirement is met,
    // so the UI must show the "can still miss" advice, not "attend 0 classes".
    const result = attendanceStats(29, 100, 29);
    expect(result?.meets).toBe(true);
    expect(result?.canMiss).toBe(0);
    expect(result?.mustAttend).toBe(0);
    const below = attendanceStats(28, 100, 29);
    expect(below?.meets).toBe(false);
    expect(below?.mustAttend).toBe(2); // (28+x)/(100+x) ≥ 0.29 needs x ≥ 1.41 → 2
  });

  it("rejects nonsense input", () => {
    expect(attendanceStats(-1, 10, 75)).toBeNull();
    expect(attendanceStats(11, 10, 75)).toBeNull();
    expect(attendanceStats(5, 10, 0)).toBeNull();
    expect(attendanceStats(5, 10, 120)).toBeNull();
    expect(attendanceStats(Number.NaN, 10, 75)).toBeNull();
  });
});

describe("roundTo", () => {
  it("rounds without floating noise", () => {
    expect(roundTo(3.586956521, 3)).toBe(3.587);
    expect(roundTo(1.005, 2)).toBe(1.01);
  });
});
