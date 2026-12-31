import { describe, expect, it } from "vitest";
import {
  cleanAnnotationText,
  findUnsupportedCharacters,
  isStandardFontSafe,
  parseAnnotationPages,
} from "./annotate";

describe("standard font safety", () => {
  it("accepts English, Latin-1 and WinAnsi punctuation", () => {
    expect(isStandardFontSafe("CONFIDENTIAL — Page 1 of 4")).toBe(true);
    expect(isStandardFontSafe("Café résumé – “quoted” €10")).toBe(true);
    expect(isStandardFontSafe("line one\nline two")).toBe(true);
    expect(findUnsupportedCharacters("Hello world")).toEqual([]);
  });

  it("flags Bangla and other non-Latin scripts", () => {
    expect(isStandardFontSafe("গোপনীয়")).toBe(false);
    expect(findUnsupportedCharacters("Hi গোপন")).toEqual(["গ", "ো", "প", "ন"]);
    expect(isStandardFontSafe("日本語")).toBe(false);
    expect(findUnsupportedCharacters("ok 日本")).toEqual(["日", "本"]);
    expect(isStandardFontSafe("")).toBe(true);
  });
});

describe("parseAnnotationPages", () => {
  it("treats empty and 'all' as every page", () => {
    expect(parseAnnotationPages("", 10)).toEqual({ pages: "all", error: null });
    expect(parseAnnotationPages("  All ", 10)).toEqual({ pages: "all", error: null });
  });

  it("parses ranges and rejects bad input", () => {
    expect(parseAnnotationPages("1-3, 5", 10)).toEqual({ pages: [1, 2, 3, 5], error: null });
    expect(parseAnnotationPages("2", 4)).toEqual({ pages: [2], error: null });
    const bad = parseAnnotationPages("1-9", 4);
    expect(bad.error).toContain("between 1 and 4");
    expect(bad.pages).toEqual([]);
    expect(parseAnnotationPages("3-1", 4).error).toContain("backwards");
    expect(parseAnnotationPages("abc", 4).error).not.toBeNull();
  });
});

describe("cleanAnnotationText", () => {
  it("collapses whitespace and trims to the limit", () => {
    expect(cleanAnnotationText("  Approved   by\n  Department ")).toBe("Approved by Department");
    expect(cleanAnnotationText("abcdef", 3)).toBe("abc");
  });
});
