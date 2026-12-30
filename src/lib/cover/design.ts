/**
 * Academic cover page design model and strict validation.
 *
 * Designs can be saved in the browser (IndexedDB) and exported/imported as
 * JSON backup files. Imported files are never trusted: every property is
 * checked against this schema, unknown keys are rejected, strings are capped
 * and the logo must be a small base64 PNG/JPEG/WebP image.
 */

export type CoverTemplate = "classic" | "modern" | "minimal" | "band";
export type CoverDocType = "assignment" | "lab" | "project" | "custom";
export type CoverFontChoice = "mixed" | "serif" | "sans";
export type CoverBorder = "none" | "single" | "double" | "frame";
export type CoverAlign = "left" | "center";
export type CoverLogoAlign = "left" | "center" | "right";

export interface CoverFields {
  university: string;
  department: string;
  courseCode: string;
  courseTitle: string;
  title: string;
  subtitle: string;
  studentName: string;
  studentId: string;
  section: string;
  teacher: string;
  teacherDesignation: string;
  submissionDate: string;
  note: string;
}

export interface CoverStyle {
  template: CoverTemplate;
  accent: string;
  ink: string;
  font: CoverFontChoice;
  align: CoverAlign;
  border: CoverBorder;
}

export type CoverFieldKey = keyof CoverFields;

export interface CoverLogo {
  dataUrl: string;
  /** Logo height as a percentage of the page height (4–18). */
  heightPct: number;
  align: CoverLogoAlign;
}

export interface CoverDesign {
  version: 1;
  id: string;
  name: string;
  docType: CoverDocType;
  fields: CoverFields;
  style: CoverStyle;
  logo: CoverLogo | null;
  createdAt: number;
  updatedAt: number;
}

export const COVER_LIMITS = {
  nameChars: 80,
  fieldChars: 220,
  logoHeightMin: 4,
  logoHeightMax: 18,
  logoDataUrlChars: 3_000_000,
  designFileBytes: 3_200_000,
  savedDesigns: 100,
} as const;

export const COVER_TEMPLATES: Array<{ id: CoverTemplate; label: string; hint: string }> = [
  { id: "classic", label: "Classic", hint: "Centred serif layout with a thin rule — the safe choice for any department." },
  { id: "modern", label: "Modern", hint: "Left-aligned sans layout with an accent band along the top." },
  { id: "minimal", label: "Minimal", hint: "Lots of white space and a single accent line." },
  { id: "band", label: "Band", hint: "Coloured band behind the title for lab reports and projects." },
];

export const COVER_DOC_TYPES: Array<{ id: CoverDocType; label: string; title: string; hint: string }> = [
  { id: "assignment", label: "Assignment", title: "Assignment", hint: "Course assignments and homework cover pages." },
  { id: "lab", label: "Lab report", title: "Laboratory Report", hint: "Experiment / lab report cover pages." },
  { id: "project", label: "Project report", title: "Project Report", hint: "Project and thesis-style report covers." },
  { id: "custom", label: "Custom", title: "", hint: "Anything else — set your own title." },
];

export function templateStyle(template: CoverTemplate): CoverStyle {
  switch (template) {
    case "modern":
      return { template, accent: "#0c6b52", ink: "#16242d", font: "sans", align: "left", border: "none" };
    case "minimal":
      return { template, accent: "#8f5408", ink: "#16242d", font: "serif", align: "center", border: "single" };
    case "band":
      return { template, accent: "#1d3f66", ink: "#16242d", font: "mixed", align: "center", border: "none" };
    case "classic":
    default:
      return { template: "classic", accent: "#0c6b52", ink: "#16242d", font: "serif", align: "center", border: "double" };
  }
}

export function emptyFields(docType: CoverDocType): CoverFields {
  const title = COVER_DOC_TYPES.find((item) => item.id === docType)?.title ?? "";
  return {
    university: "",
    department: "",
    courseCode: "",
    courseTitle: "",
    title,
    subtitle: "",
    studentName: "",
    studentId: "",
    section: "",
    teacher: "",
    teacherDesignation: "",
    submissionDate: "",
    note: "",
  };
}

export function newDesignId(): string {
  const random = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `cover-${Date.now().toString(36)}-${random}`;
}

export function emptyCoverDesign(docType: CoverDocType = "assignment"): CoverDesign {
  const now = Date.now();
  return {
    version: 1,
    id: newDesignId(),
    name: "My cover page",
    docType,
    fields: emptyFields(docType),
    style: templateStyle("classic"),
    logo: null,
    createdAt: now,
    updatedAt: now,
  };
}
