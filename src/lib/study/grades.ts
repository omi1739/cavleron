/**
 * Academic calculator helpers (GPA, CGPA, attendance).
 * Pure functions — covered by unit tests and shared by the calculator tools.
 */

export interface GradeBand {
  grade: string;
  points: number;
}

/**
 * Common 4.0 letter-grade scale used by many universities in Bangladesh
 * (UGC-style A+ … F). Users can also type a custom grade point where offered.
 */
export const GRADE_SCALE_4: GradeBand[] = [
  { grade: "A+", points: 4.0 },
  { grade: "A", points: 4.0 },
  { grade: "A-", points: 3.7 },
  { grade: "B+", points: 3.3 },
  { grade: "B", points: 3.0 },
  { grade: "B-", points: 2.7 },
  { grade: "C+", points: 2.3 },
  { grade: "C", points: 2.0 },
  { grade: "C-", points: 1.7 },
  { grade: "D+", points: 1.3 },
  { grade: "D", points: 1.0 },
  { grade: "F", points: 0.0 },
];

export interface CourseInput {
  name?: string;
  credits: number;
  grade: string;
}

export function gradePoints(grade: string, scale: GradeBand[] = GRADE_SCALE_4): number | null {
  const normalized = grade.trim().toUpperCase();
  if (!normalized) return null;
  const band = scale.find((entry) => entry.grade.toUpperCase() === normalized);
  return band ? band.points : null;
}

export interface GpaResult {
  gpa: number;
  totalCredits: number;
  /** Credit points earned (credits × grade points). */
  qualityPoints: number;
  counted: number;
  skipped: number;
}

/** Credit-weighted grade point average. Invalid rows are skipped and reported. */
export function computeGpa(courses: CourseInput[], scale: GradeBand[] = GRADE_SCALE_4): GpaResult {
  let totalCredits = 0;
  let qualityPoints = 0;
  let counted = 0;
  let skipped = 0;

  for (const course of courses) {
    const points = gradePoints(course.grade, scale);
    const credits = Number(course.credits);
    if (points === null || !Number.isFinite(credits) || credits <= 0) {
      skipped += 1;
      continue;
    }
    totalCredits += credits;
    qualityPoints += credits * points;
    counted += 1;
  }

  return {
    gpa: totalCredits > 0 ? qualityPoints / totalCredits : 0,
    totalCredits,
    qualityPoints,
    counted,
    skipped,
  };
}

export interface SemesterInput {
  name?: string;
  credits: number;
  gpa: number;
}

export interface CgpaResult {
  cgpa: number;
  totalCredits: number;
  /** Total credit points (credits × GPA). */
  totalPoints: number;
  counted: number;
  skipped: number;
}

/** Cumulative GPA across semesters, weighted by each semester's credits. */
export function computeCgpa(semesters: SemesterInput[]): CgpaResult {
  let totalCredits = 0;
  let totalPoints = 0;
  let counted = 0;
  let skipped = 0;

  for (const semester of semesters) {
    const credits = Number(semester.credits);
    const gpa = Number(semester.gpa);
    if (!Number.isFinite(credits) || credits <= 0 || !Number.isFinite(gpa) || gpa < 0 || gpa > 5) {
      skipped += 1;
      continue;
    }
    totalCredits += credits;
    totalPoints += credits * gpa;
    counted += 1;
  }

  return {
    cgpa: totalCredits > 0 ? totalPoints / totalCredits : 0,
    totalCredits,
    totalPoints,
    counted,
    skipped,
  };
}

export interface AttendanceResult {
  /** Current attendance as a percentage (0 when there have been no classes). */
  percent: number;
  /** Classes that can still be missed while staying at or above the requirement (0 if already below). */
  canMiss: number;
  /** Consecutive classes that must be attended to climb back to the requirement (0 if already above). */
  mustAttend: number;
  requiredPercent: number;
  /**
   * True when the attendance already satisfies the requirement. Decided with a
   * small tolerance because percentages such as 29/100 are not exact in
   * floating point — callers must branch on this, not on `percent >= required`.
   */
  meets: boolean;
  /** False when the requirement can no longer be reached (only possible with a 100% requirement after a miss). */
  reachable: boolean;
}

/**
 * Attendance percentage with "how many can I still miss" and
 * "how many must I attend to recover" figures.
 */
export function attendanceStats(attended: number, total: number, requiredPercent: number): AttendanceResult | null {
  if (!Number.isFinite(attended) || !Number.isFinite(total) || !Number.isFinite(requiredPercent)) return null;
  if (attended < 0 || total < 0 || attended > total) return null;
  if (requiredPercent <= 0 || requiredPercent > 100) return null;

  const percent = total > 0 ? (attended / total) * 100 : 0;
  const requirement = requiredPercent / 100;
  const meets = total > 0 && percent >= requiredPercent - 1e-9;

  let canMiss = 0;
  let mustAttend = 0;
  let reachable = true;

  if (total === 0) {
    // Nothing has been held yet: the first class attended is 1 of 1 = 100%.
    canMiss = 0;
    mustAttend = 1;
  } else if (meets) {
    // Largest total T with attended / T >= requirement → floor(attended / requirement) - total.
    const maxTotal = Math.floor(attended / requirement + 1e-9);
    canMiss = Math.max(0, maxTotal - total);
  } else if (requiredPercent >= 100) {
    // 100% is unreachable once any class has been missed.
    reachable = false;
    mustAttend = 0;
  } else {
    // Smallest x with (attended + x) / (total + x) >= requirement.
    const needed = (requirement * total - attended) / (1 - requirement);
    mustAttend = Math.max(1, Math.ceil(needed - 1e-9));
  }

  return { percent, canMiss, mustAttend, requiredPercent, meets, reachable };
}

/** Round to a fixed number of decimals without floating-point noise. */
export function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}
