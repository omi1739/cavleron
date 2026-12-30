import { describe, expect, it } from "vitest";
import {
  formatBytes,
  formatDate,
  formatPercentChange,
  parseNonNegativeNumber,
  parsePositiveNumber,
  parseSizeToBytes,
  percentChange,
  replaceExtension,
  sanitizeFilename,
  stripExtension,
} from "./format";

describe("formatBytes", () => {
  it("formats bytes, kilobytes, megabytes and gigabytes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1024)).toBe("1 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(100 * 1024)).toBe("100 KB");
    expect(formatBytes(1024 * 1024)).toBe("1 MB");
    expect(formatBytes(1024 * 1024 * 1024)).toBe("1 GB");
  });

  it("returns a dash for invalid values", () => {
    expect(formatBytes(-1)).toBe("—");
    expect(formatBytes(Number.NaN)).toBe("—");
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe("—");
  });
});

describe("percentChange", () => {
  it("computes signed change", () => {
    expect(percentChange(1000, 500)).toBe(-50);
    expect(percentChange(1000, 1250)).toBe(25);
    expect(percentChange(0, 50)).toBe(0);
  });

  it("formats with a minus sign and sensible rounding", () => {
    expect(formatPercentChange(-62.4)).toBe("−62%");
    expect(formatPercentChange(12.4)).toBe("+12%");
    expect(formatPercentChange(-8.2)).toBe("−8.2%");
    expect(formatPercentChange(0.01)).toBe("0%");
  });
});

describe("number parsing", () => {
  it("accepts positive numbers within range", () => {
    expect(parsePositiveNumber("12")).toBe(12);
    expect(parsePositiveNumber(" 12.5 ", 20)).toBe(12.5);
    expect(parsePositiveNumber(5, 10)).toBe(5);
  });

  it("rejects zero, negatives, blanks, junk and values over the maximum", () => {
    expect(parsePositiveNumber("0")).toBeNull();
    expect(parsePositiveNumber("-3")).toBeNull();
    expect(parsePositiveNumber("")).toBeNull();
    expect(parsePositiveNumber("abc")).toBeNull();
    expect(parsePositiveNumber("12001", 12000)).toBeNull();
  });

  it("allows zero for non-negative numbers", () => {
    expect(parseNonNegativeNumber("0")).toBe(0);
    expect(parseNonNegativeNumber(0)).toBe(0);
    expect(parseNonNegativeNumber("")).toBeNull();
    expect(parseNonNegativeNumber("-1")).toBeNull();
  });

  it("converts KB and MB to bytes", () => {
    expect(parseSizeToBytes("100", "KB")).toBe(102_400);
    expect(parseSizeToBytes("1.5", "MB")).toBe(1_572_864);
    expect(parseSizeToBytes("0", "KB")).toBeNull();
    expect(parseSizeToBytes("nope", "MB")).toBeNull();
  });
});

describe("filenames", () => {
  it("strips directories and unsafe characters", () => {
    expect(sanitizeFilename("../../etc/passwd.png")).toBe("passwd.png");
    expect(sanitizeFilename("a<b>:c?.png")).toBe("a_b__c_.png");
    expect(sanitizeFilename("  photo   final .png...")).toBe("photo final .png");
  });

  it("falls back for empty names and keeps the extension when truncating", () => {
    expect(sanitizeFilename("...", "file")).toBe("file");
    const long = sanitizeFilename(`${"a".repeat(200)}.png`);
    expect(long.length).toBeLessThanOrEqual(120);
    expect(long.endsWith(".png")).toBe(true);
  });

  it("removes and replaces extensions", () => {
    expect(stripExtension("holiday.photo.jpg")).toBe("holiday.photo");
    expect(stripExtension("noext")).toBe("noext");
    expect(replaceExtension("photo.png", ".jpg")).toBe("photo.jpg");
    expect(replaceExtension("photo", "webp")).toBe("photo.webp");
  });
});

describe("formatDate", () => {
  it("formats a local date for display", () => {
    expect(formatDate(new Date(2026, 0, 15).getTime())).toBe("15 Jan 2026");
    expect(formatDate("not a date")).toBe("");
  });
});
