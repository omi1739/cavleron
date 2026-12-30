import {
  COVER_DOC_TYPES,
  COVER_LIMITS,
  COVER_TEMPLATES,
  type CoverAlign,
  type CoverBorder,
  type CoverDesign,
  type CoverDocType,
  type CoverFields,
  type CoverFontChoice,
  type CoverLogo,
  type CoverLogoAlign,
  type CoverStyle,
  type CoverTemplate,
} from "./design";

export type ParseResult = { ok: true; design: CoverDesign } | { ok: false; error: string };

const FIELD_KEYS = [
  "university",
  "department",
  "courseCode",
  "courseTitle",
  "title",
  "subtitle",
  "studentName",
  "studentId",
  "section",
  "teacher",
  "teacherDesignation",
  "submissionDate",
  "note",
] as const;

const STYLE_KEYS = ["template", "accent", "ink", "font", "align", "border"] as const;
const LOGO_KEYS = ["dataUrl", "heightPct", "align"] as const;
const DESIGN_KEYS = ["version", "id", "name", "docType", "fields", "style", "logo", "createdAt", "updatedAt"] as const;

const TEMPLATES = COVER_TEMPLATES.map((item) => item.id);
const DOC_TYPES = COVER_DOC_TYPES.map((item) => item.id);
const FONTS: CoverFontChoice[] = ["mixed", "serif", "sans"];
const ALIGNS: CoverAlign[] = ["left", "center"];
const BORDERS: CoverBorder[] = ["none", "single", "double", "frame"];
const LOGO_ALIGNS: CoverLogoAlign[] = ["left", "center", "right"];
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const LOGO_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

/** Remove control characters and trim to a maximum length. Returns null for non-strings. */
export function sanitizeText(value: unknown, maxChars: number): string | null {
  if (typeof value !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const cleaned = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\r\n?/g, "\n").trim();
  return cleaned.length > maxChars ? cleaned.slice(0, maxChars) : cleaned;
}

function hasOnlyKeys(record: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(record).every((key) => allowed.includes(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseFields(value: unknown): CoverFields | string {
  if (!isRecord(value)) return "The fields section is missing or not an object.";
  if (!hasOnlyKeys(value, FIELD_KEYS)) return "The cover fields contain an unknown property.";
  const fields: Record<string, string> = {};
  for (const key of FIELD_KEYS) {
    const text = sanitizeText(value[key] ?? "", COVER_LIMITS.fieldChars);
    if (text === null) return `The field “${key}” must be text.`;
    fields[key] = text;
  }
  return fields as unknown as CoverFields;
}

function parseStyle(value: unknown): CoverStyle | string {
  if (!isRecord(value)) return "The style section is missing or not an object.";
  if (!hasOnlyKeys(value, STYLE_KEYS)) return "The cover style contains an unknown property.";
  if (!TEMPLATES.includes(value.template as CoverTemplate)) return "Unknown template.";
  if (typeof value.accent !== "string" || !COLOR_PATTERN.test(value.accent)) {
    return "The accent colour must be a #rrggbb value.";
  }
  if (typeof value.ink !== "string" || !COLOR_PATTERN.test(value.ink)) {
    return "The ink colour must be a #rrggbb value.";
  }
  if (!FONTS.includes(value.font as CoverFontChoice)) return "Unknown font choice.";
  if (!ALIGNS.includes(value.align as CoverAlign)) return "Unknown text alignment.";
  if (!BORDERS.includes(value.border as CoverBorder)) return "Unknown border style.";
  return {
    template: value.template as CoverTemplate,
    accent: value.accent.toLowerCase(),
    ink: value.ink.toLowerCase(),
    font: value.font as CoverFontChoice,
    align: value.align as CoverAlign,
    border: value.border as CoverBorder,
  };
}

function parseLogo(value: unknown): CoverLogo | null | string {
  if (value === null || value === undefined) return null;
  if (!isRecord(value)) return "The logo section is not an object.";
  if (!hasOnlyKeys(value, LOGO_KEYS)) return "The logo section contains an unknown property.";
  if (typeof value.dataUrl !== "string" || !LOGO_PATTERN.test(value.dataUrl)) {
    return "The logo must be a PNG, JPG or WebP image stored as a data URL.";
  }
  if (value.dataUrl.length > COVER_LIMITS.logoDataUrlChars) return "The logo image is too large for a design file.";
  const height = value.heightPct;
  if (typeof height !== "number" || !Number.isFinite(height)) return "The logo height must be a number.";
  if (height < COVER_LIMITS.logoHeightMin || height > COVER_LIMITS.logoHeightMax) {
    return "The logo height is outside the allowed range.";
  }
  if (!LOGO_ALIGNS.includes(value.align as CoverLogoAlign)) return "Unknown logo alignment.";
  return { dataUrl: value.dataUrl, heightPct: Math.round(height * 10) / 10, align: value.align as CoverLogoAlign };
}

/** Parse and strictly validate a design object (from storage or an imported file). */
export function parseCoverDesign(raw: unknown): ParseResult {
  if (!isRecord(raw)) return { ok: false, error: "This file does not contain a cover page design." };
  if (!hasOnlyKeys(raw, DESIGN_KEYS)) return { ok: false, error: "The design file contains an unknown property." };
  if (raw.version !== 1) return { ok: false, error: "This design file was made by a newer or unsupported version." };
  if (typeof raw.id !== "string" || !ID_PATTERN.test(raw.id)) return { ok: false, error: "The design id is not valid." };
  if (!DOC_TYPES.includes(raw.docType as CoverDocType)) return { ok: false, error: "Unknown document type." };

  const name = sanitizeText(raw.name ?? "Untitled design", COVER_LIMITS.nameChars);
  if (name === null || !name) return { ok: false, error: "The design name is missing." };

  const fields = parseFields(raw.fields);
  if (typeof fields === "string") return { ok: false, error: fields };

  const style = parseStyle(raw.style);
  if (typeof style === "string") return { ok: false, error: style };

  const logo = parseLogo(raw.logo);
  if (typeof logo === "string") return { ok: false, error: logo };

  const createdAt = typeof raw.createdAt === "number" && Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now();
  const updatedAt = typeof raw.updatedAt === "number" && Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now();

  return {
    ok: true,
    design: {
      version: 1,
      id: raw.id,
      name,
      docType: raw.docType as CoverDocType,
      fields,
      style,
      logo,
      createdAt,
      updatedAt,
    },
  };
}

/** Parse the text of an imported backup file. Size and JSON errors are reported plainly. */
export function parseCoverBackup(text: string): ParseResult {
  const bytes = new TextEncoder().encode(text).byteLength;
  if (bytes > COVER_LIMITS.designFileBytes) {
    return { ok: false, error: "This design file is too large. Design files should be a few hundred kilobytes at most." };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "This file is not a valid cover design backup (it is not readable JSON)." };
  }
  // Accept our own small envelope or a bare design object.
  if (isRecord(parsed) && "app" in parsed) {
    if (!hasOnlyKeys(parsed, ["app", "kind", "design"]) || parsed.app !== "student-toolkit" || parsed.kind !== "cover-design") {
      return { ok: false, error: "The design backup contains an unknown property." };
    }
    return parseCoverDesign(parsed.design);
  }
  return parseCoverDesign(parsed);
}

/** Serialise a design as a backup file with a small wrapper envelope. */
export function serializeCoverBackup(design: CoverDesign): string {
  return JSON.stringify({ app: "student-toolkit", kind: "cover-design", design });
}

