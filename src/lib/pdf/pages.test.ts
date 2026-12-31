import { describe, expect, it } from "vitest";
import { chunkPages, formatPageRanges, parsePageRanges, parseRangeGroups } from "./pages";

describe("parsePageRanges", () => {
  it("expands single pages, ranges and mixed separators", () => {
    expect(parsePageRanges("1-3, 5, 8-10", 12)).toEqual({ pages: [1, 2, 3, 5, 8, 9, 10], error: null });
    expect(parsePageRanges("2 4; 6", 6)).toEqual({ pages: [2, 4, 6], error: null });
    expect(parsePageRanges("1\u20133", 5)).toEqual({ pages: [1, 2, 3], error: null });
  });

  it("supports open-ended ranges", () => {
    expect(parsePageRanges("3-", 5)).toEqual({ pages: [3, 4, 5], error: null });
    expect(parsePageRanges("-2", 5)).toEqual({ pages: [1, 2], error: null });
  });

  it("removes duplicates but keeps the first-seen order", () => {
    expect(parsePageRanges("3, 1-2, 2, 3", 5)).toEqual({ pages: [3, 1, 2], error: null });
  });

  it("reports friendly errors for bad input", () => {
    expect(parsePageRanges("", 5).error).toMatch(/Enter page numbers/);
    expect(parsePageRanges("abc", 5).error).toMatch(/not a page number/);
    expect(parsePageRanges("0-2", 5).error).toMatch(/between 1 and 5/);
    expect(parsePageRanges("4-9", 5).error).toMatch(/between 1 and 5/);
    expect(parsePageRanges("5-2", 5).error).toMatch(/counts backwards/);
    expect(parsePageRanges("1-2", 0).error).toMatch(/no pages/);
    expect(parsePageRanges("-", 5).error).toMatch(/missing both/);
  });
});

describe("formatPageRanges", () => {
  it("compresses consecutive runs and sorts", () => {
    expect(formatPageRanges([5, 1, 2, 3, 9, 10])).toBe("1-3, 5, 9-10");
    expect(formatPageRanges([4, 4])).toBe("4");
    expect(formatPageRanges([])).toBe("");
  });
});

describe("chunkPages", () => {
  it("splits into groups of the requested size", () => {
    expect(chunkPages([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunkPages([1, 2], 1)).toEqual([[1], [2]]);
    expect(chunkPages([1, 2], 0)).toEqual([[1], [2]]);
  });
});

describe("parseRangeGroups", () => {
  it("keeps each written range as its own group", () => {
    expect(parseRangeGroups("1-3, 5, 7-9", 10)).toEqual({ groups: [[1, 2, 3], [5], [7, 8, 9]], error: null });
  });

  it("returns an error for invalid groups", () => {
    expect(parseRangeGroups("1-3, nope", 10).error).toMatch(/not a page number/);
    expect(parseRangeGroups("", 10).error).toMatch(/Enter page ranges/);
  });
});
