import { describe, expect, it } from "vitest";
import {
  EMPTY_MARKS,
  MAX_WATERMARK_LENGTH,
  SIGNATURE_MAX_WIDTH,
  SIGNATURE_MIN_WIDTH,
  clampSignature,
  hasMarks,
  normalizeWatermark,
  type SignaturePlacement,
} from "./marks";

const signature = (overrides: Partial<SignaturePlacement> = {}): SignaturePlacement => ({
  image: "data:image/png;base64,AAAA",
  x: 0.5,
  y: 0.5,
  width: 0.32,
  ...overrides,
});

describe("hasMarks", () => {
  it("is false for the empty marks and for blanks", () => {
    expect(hasMarks(EMPTY_MARKS)).toBe(false);
    expect(hasMarks({ watermark: "   ", signature: null })).toBe(false);
    expect(hasMarks(null)).toBe(false);
    expect(hasMarks(undefined)).toBe(false);
  });

  it("is true for a watermark or a signature", () => {
    expect(hasMarks({ watermark: "Draft", signature: null })).toBe(true);
    expect(hasMarks({ watermark: "", signature: signature() })).toBe(true);
  });
});

describe("normalizeWatermark", () => {
  it("collapses whitespace and trims", () => {
    expect(normalizeWatermark("  Student   Toolkit \n")).toBe("Student Toolkit");
  });

  it("returns an empty string for blanks", () => {
    expect(normalizeWatermark("   \n  ")).toBe("");
  });

  it("caps the length", () => {
    expect(normalizeWatermark("x".repeat(MAX_WATERMARK_LENGTH + 40))).toHaveLength(MAX_WATERMARK_LENGTH);
  });
});

describe("clampSignature", () => {
  it("keeps a signature inside the page", () => {
    const clamped = clampSignature(signature({ x: 1.4, y: -0.2 }));
    expect(clamped.x).toBeLessThanOrEqual(1 - clamped.width);
    expect(clamped.x).toBeGreaterThanOrEqual(0);
    expect(clamped.y).toBe(0);
  });

  it("never lets the signature leave the right or bottom edge", () => {
    const clamped = clampSignature(signature({ x: 0.99, y: 0.99, width: 0.32 }));
    expect(clamped.x + clamped.width).toBeLessThanOrEqual(1);
    expect(clamped.y).toBeLessThanOrEqual(0.92);
  });

  it("caps the width to the allowed range", () => {
    expect(clampSignature(signature({ width: 5 })).width).toBe(SIGNATURE_MAX_WIDTH);
    expect(clampSignature(signature({ width: 0.001 })).width).toBe(SIGNATURE_MIN_WIDTH);
  });
});
