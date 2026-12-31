import { describe, expect, it } from "vitest";
import {
  layoutTextToPages,
  pageSizePoints,
  sanitizeText,
  wrapTextLines,
  type MeasureText,
  type TextToPdfOptions,
} from "./layout";

// Latin glyphs: 0.5 em per character. Bengali: 0.75 em per character.
const measure: MeasureText = (text, script, fontSize) => {
  let em = 0;
  for (const character of Array.from(text)) {
    em += character === " " ? 0.3 : script === "bengali" || character.codePointAt(0)! > 0x97f ? 0.75 : 0.5;
  }
  return em * fontSize;
};

const baseOptions: TextToPdfOptions = {
  pageSize: "a4",
  orientation: "portrait",
  marginMm: 20,
  fontSize: 10,
  lineHeight: 1.5,
  pageNumbers: true,
  bold: false,
};

describe("pageSizePoints", () => {
  it("returns A4, Letter and A3 in portrait and swaps for landscape", () => {
    expect(pageSizePoints("a4", "portrait")).toEqual({ width: 595.28, height: 841.89 });
    expect(pageSizePoints("a4", "landscape")).toEqual({ width: 841.89, height: 595.28 });
    expect(pageSizePoints("letter", "portrait")).toEqual({ width: 612, height: 792 });
    expect(pageSizePoints("a3", "portrait")).toEqual({ width: 841.89, height: 1190.55 });
  });
});

describe("sanitizeText", () => {
  it("normalises newlines, tabs and special spaces", () => {
    expect(sanitizeText("a\r\nb\rc\td\u00a0e").text).toBe("a\nb\nc    d e");
  });

  it("keeps WinAnsi, Bengali, danda and joiners but replaces unsupported characters", () => {
    const result = sanitizeText("Hi café — বাংলা। 😀 中文");
    expect(result.text).toBe("Hi café – বাংলা। ? ??");
    expect(result.replacedCharacters).toEqual(["😀", "中", "文"]);
  });

  it("allows zero-width joiners for Bengali conjuncts", () => {
    expect(sanitizeText("ক্ষ\u200dম").replacedCharacters).toEqual([]);
  });
});

describe("wrapTextLines", () => {
  const options = { ...baseOptions };

  it("wraps words to the available width and splits mixed-script runs", () => {
    const lines = wrapTextLines("Hello বাংলা world again", 100, options.fontSize, measure);
    // Every line fits within 100pt (with synthetic metrics: "Hello " = 2.5+1.5 = 4 units * 10? see helper).
    for (const line of lines) {
      const width = line.reduce((sum, run) => sum + measure(run.text, run.script, 10), 0);
      expect(width).toBeLessThanOrEqual(100);
    }
    const flat = lines.map((line) => line.map((run) => run.text).join("")).join(" ");
    expect(flat.replace(/\s+/g, " ")).toBe("Hello বাংলা world again");
  });

  it("keeps blank lines between paragraphs", () => {
    const lines = wrapTextLines("first\n\nsecond", 500, 10, measure);
    expect(lines.map((line) => line.map((run) => run.text).join(""))).toEqual(["first", "", "second"]);
  });

  it("breaks a single word that is wider than the line", () => {
    const lines = wrapTextLines("ABCDEFGHIJKLMNOPQRSTUVWXYZ", 30, 10, measure);
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(measure(line[0].text, "latin", 10)).toBeLessThanOrEqual(30);
    }
    expect(lines.map((line) => line[0].text).join("")).toBe("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
  });

  it("merges consecutive characters of the same script into fewer runs", () => {
    const lines = wrapTextLines("Hi বাংলা there", 500, 10, measure);
    expect(lines.length).toBe(1);
    expect(lines[0].map((run) => run.script)).toEqual(["latin", "bengali", "latin"]);
    expect(lines[0].map((run) => run.text)).toEqual(["Hi ", "বাংলা", " there"]);
  });

  it("keeps the leading indentation of a paragraph", () => {
    const lines = wrapTextLines("    indented line\nnext", 500, 10, measure);
    expect(lines[0].map((run) => run.text).join("")).toBe("    indented line");
    expect(lines[1].map((run) => run.text).join("")).toBe("next");
    // The indent must not push the line over the width limit.
    const indented = wrapTextLines("    word", 100, 10, measure);
    const width = indented[0].reduce((sum, run) => sum + measure(run.text, run.script, 10), 0);
    expect(width).toBeLessThanOrEqual(100);
  });
});

describe("layoutTextToPages", () => {
  it("clamps options and lays out a single page", () => {
    const result = layoutTextToPages("Hello world", { ...baseOptions, marginMm: 999, fontSize: 999, lineHeight: 0 }, measure);
    expect(result.marginPt).toBeCloseTo(40 * (72 / 25.4), 3);
    expect(result.fontSize).toBe(36);
    expect(result.lineHeightPt).toBeCloseTo(36 * 1.05, 3);
    expect(result.pageCount).toBe(1);
    expect(result.pages[0][0]).toEqual([{ text: "Hello world", script: "latin" }]);
  });

  it("returns one page with one empty line for empty text", () => {
    const result = layoutTextToPages("", baseOptions, measure);
    expect(result.pageCount).toBe(1);
    expect(result.pages).toEqual([[[]]]);
    expect(result.lineCount).toBe(1);
  });

  it("paginates when the text is taller than the page", () => {
    const text = Array.from({ length: 120 }, (_, index) => `Line ${index + 1}`).join("\n");
    const result = layoutTextToPages(text, baseOptions, measure);
    const expectedLinesPerPage = Math.floor(
      (841.89 - 2 * (20 * (72 / 25.4)) - Math.max(16, 10 * 1.3)) / (10 * 1.5),
    );
    expect(result.linesPerPage).toBe(expectedLinesPerPage);
    expect(result.lineCount).toBe(120);
    expect(result.pageCount).toBe(Math.ceil(120 / expectedLinesPerPage));
    expect(result.pages.flat().length).toBe(120);
  });

  it("reserves footer space when page numbers are enabled", () => {
    const text = Array.from({ length: 48 }, () => "x").join("\n");
    const withNumbers = layoutTextToPages(text, { ...baseOptions, pageNumbers: true }, measure);
    const withoutNumbers = layoutTextToPages(text, { ...baseOptions, pageNumbers: false }, measure);
    expect(withNumbers.linesPerPage).toBeLessThan(withoutNumbers.linesPerPage);
    expect(withoutNumbers.pageCount).toBeLessThan(withNumbers.pageCount);
  });

  it("reports replaced characters alongside the pages", () => {
    const result = layoutTextToPages("Valid 😀", baseOptions, measure);
    expect(result.replacedCharacters).toEqual(["😀"]);
    expect(result.pages[0][0]).toEqual([{ text: "Valid ?", script: "latin" }]);
  });

  it("uses landscape page dimensions", () => {
    const result = layoutTextToPages("Wide", { ...baseOptions, orientation: "landscape" }, measure);
    expect(result.pageWidthPt).toBe(841.89);
    expect(result.pageHeightPt).toBe(595.28);
  });
});
