import { describe, expect, it } from "vitest";
import { emptyCoverDesign, templateStyle, type CoverDesign } from "./design";
import { parseCoverBackup, parseCoverDesign, sanitizeText, serializeCoverBackup } from "./validate";

const logo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

function sample(): CoverDesign {
  const design = emptyCoverDesign("lab");
  design.name = "Physics lab 1";
  design.fields.university = "Example University";
  design.fields.submissionDate = "30 December 2026";
  design.style = templateStyle("modern");
  design.logo = { dataUrl: logo, heightPct: 9, align: "center" };
  return design;
}

describe("sanitizeText", () => {
  it("strips control characters, trims and caps length", () => {
    expect(sanitizeText("  A\u0000B\u0007C\u001f  ", 10)).toBe("ABC");
    expect(sanitizeText("abcdefghijkl", 5)).toBe("abcde");
    expect(sanitizeText(42, 5)).toBeNull();
    expect(sanitizeText("line1\r\nline2", 20)).toBe("line1\nline2");
  });
});

describe("parseCoverDesign", () => {
  it("accepts a valid design unchanged", () => {
    const design = sample();
    const result = parseCoverDesign(design);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.design).toEqual(design);
  });

  it("rejects unknown properties at every level", () => {
    const design = sample() as unknown as Record<string, unknown>;
    expect(parseCoverDesign({ ...design, extra: 1 }).ok).toBe(false);
    expect(parseCoverDesign({ ...design, fields: { ...(design.fields as object), extra: "x" } }).ok).toBe(false);
    expect(parseCoverDesign({ ...design, style: { ...(design.style as object), extra: "x" } }).ok).toBe(false);
    expect(parseCoverDesign({ ...design, logo: { ...(design.logo as object), extra: "x" } }).ok).toBe(false);
  });

  it("rejects non-objects, wrong versions and bad ids", () => {
    expect(parseCoverDesign("not a design").ok).toBe(false);
    expect(parseCoverDesign(null).ok).toBe(false);
    expect(parseCoverDesign([1, 2, 3]).ok).toBe(false);
    expect(parseCoverDesign({ ...sample(), version: 2 }).ok).toBe(false);
    expect(parseCoverDesign({ ...sample(), id: "has spaces!" }).ok).toBe(false);
    expect(parseCoverDesign({ ...sample(), docType: "thesis" }).ok).toBe(false);
  });

  it("rejects bad colours, templates, fonts and borders", () => {
    const base = sample();
    expect(parseCoverDesign({ ...base, style: { ...base.style, accent: "red" } }).ok).toBe(false);
    expect(parseCoverDesign({ ...base, style: { ...base.style, accent: "#12345" } }).ok).toBe(false);
    expect(parseCoverDesign({ ...base, style: { ...base.style, template: "fancy" } }).ok).toBe(false);
    expect(parseCoverDesign({ ...base, style: { ...base.style, font: "comic" } }).ok).toBe(false);
    expect(parseCoverDesign({ ...base, style: { ...base.style, border: "thick" } }).ok).toBe(false);
  });

  it("validates the logo strictly", () => {
    const base = sample();
    expect(parseCoverDesign({ ...base, logo: { dataUrl: "javascript:alert(1)", heightPct: 9, align: "center" } }).ok).toBe(false);
    expect(parseCoverDesign({ ...base, logo: { dataUrl: "data:image/svg+xml;base64,AAAA", heightPct: 9, align: "center" } }).ok).toBe(false);
    expect(parseCoverDesign({ ...base, logo: { dataUrl: logo, heightPct: 1, align: "center" } }).ok).toBe(false);
    expect(parseCoverDesign({ ...base, logo: { dataUrl: logo, heightPct: 30, align: "center" } }).ok).toBe(false);
    expect(parseCoverDesign({ ...base, logo: { dataUrl: logo, heightPct: 9, align: "top" } }).ok).toBe(false);
    expect(parseCoverDesign({ ...base, logo: null }).ok).toBe(true);
  });

  it("trims over-long field text instead of failing", () => {
    const base = sample();
    const long = "x".repeat(500);
    const result = parseCoverDesign({ ...base, fields: { ...base.fields, title: long } });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.design.fields.title.length).toBe(220);
  });
});

describe("backup files", () => {
  it("round-trips through the export envelope", () => {
    const design = sample();
    const text = serializeCoverBackup(design);
    const result = parseCoverBackup(text);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.design).toEqual(design);
  });

  it("also accepts a bare design object", () => {
    expect(parseCoverBackup(JSON.stringify(sample())).ok).toBe(true);
  });

  it("gives clear errors for bad files", () => {
    const invalid = parseCoverBackup("not json at all");
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.error).toContain("not a valid cover design backup");

    const envelope = parseCoverBackup(JSON.stringify({ app: "other-app", kind: "cover-design", design: sample() }));
    expect(envelope.ok).toBe(false);

    const extra = parseCoverBackup(JSON.stringify({ app: "student-toolkit", kind: "cover-design", design: sample(), extra: 1 }));
    expect(extra.ok).toBe(false);

    const huge = parseCoverBackup("x".repeat(3_300_000));
    expect(huge.ok).toBe(false);
    if (!huge.ok) expect(huge.error).toContain("too large");
  });
});
