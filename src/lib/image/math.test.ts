import { describe, expect, it } from "vitest";
import {
  MAX_OUTPUT_DIMENSION,
  MAX_OUTPUT_PIXELS,
  clampNumber,
  cropToPixels,
  estimateScaleForTarget,
  fitWithin,
  heightForWidth,
  normalizeAngle,
  percentToSize,
  resolveTargetSize,
  rotatedBounds,
  widthForHeight,
} from "./math";

describe("clampNumber", () => {
  it("clamps to the given range", () => {
    expect(clampNumber(5, 0, 10)).toBe(5);
    expect(clampNumber(-1, 0, 10)).toBe(0);
    expect(clampNumber(11, 0, 10)).toBe(10);
  });
});

describe("fitWithin", () => {
  it("scales down to fit the box while keeping aspect ratio", () => {
    expect(fitWithin(4000, 3000, 1000, 1000)).toEqual({ width: 1000, height: 750 });
    expect(fitWithin(3000, 4000, 1000, 1000)).toEqual({ width: 750, height: 1000 });
    expect(fitWithin(1000, 500, null, 200)).toEqual({ width: 400, height: 200 });
    expect(fitWithin(500, 1000, 200, null)).toEqual({ width: 200, height: 400 });
  });

  it("never upscales", () => {
    expect(fitWithin(800, 600, 1000, 1000)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(800, 600, null, null)).toEqual({ width: 800, height: 600 });
  });

  it("never returns a zero dimension", () => {
    expect(fitWithin(10000, 1, 1, 1)).toEqual({ width: 1, height: 1 });
  });
});

describe("resolveTargetSize", () => {
  it("uses exact dimensions when provided", () => {
    expect(resolveTargetSize(4000, 3000, { resize: { width: 600, height: 400 } })).toEqual({
      width: 600,
      height: 400,
    });
    expect(resolveTargetSize(4000, 3000, { resize: { width: 600.4, height: 400.6 } })).toEqual({
      width: 600,
      height: 401,
    });
  });

  it("prefers exact resize over max bounds", () => {
    expect(
      resolveTargetSize(4000, 3000, { resize: { width: 2000, height: 1000 }, maxWidth: 500, maxHeight: 500 }),
    ).toEqual({ width: 2000, height: 1000 });
  });

  it("falls back to fitWithin when no exact resize is set", () => {
    expect(resolveTargetSize(4000, 3000, { maxWidth: 1000, maxHeight: 1000 })).toEqual({
      width: 1000,
      height: 750,
    });
    expect(resolveTargetSize(4000, 3000, {})).toEqual({ width: 4000, height: 3000 });
  });

  it("rejects invalid or oversized output dimensions", () => {
    expect(() => resolveTargetSize(100, 100, { resize: { width: 0, height: 10 } })).toThrow();
    expect(() =>
      resolveTargetSize(100, 100, { resize: { width: MAX_OUTPUT_DIMENSION + 1, height: 10 } }),
    ).toThrow(/cannot exceed/i);
    expect(() =>
      resolveTargetSize(100, 100, { resize: { width: 8000, height: 6000 } }),
    ).toThrow(/too large/i);
    expect(MAX_OUTPUT_PIXELS).toBe(40_000_000);
  });
});

describe("aspect helpers", () => {
  it("computes the missing side", () => {
    expect(heightForWidth(800, 4, 3)).toBe(600);
    expect(widthForHeight(600, 4, 3)).toBe(800);
    expect(heightForWidth(1, 1000, 1)).toBe(1);
  });
});

describe("rotatedBounds", () => {
  it("swaps width and height for quarter turns", () => {
    expect(rotatedBounds(400, 300, 90)).toEqual({ width: 300, height: 400 });
    expect(rotatedBounds(400, 300, 270)).toEqual({ width: 300, height: 400 });
    expect(rotatedBounds(400, 300, -90)).toEqual({ width: 300, height: 400 });
    expect(rotatedBounds(400, 300, 180)).toEqual({ width: 400, height: 300 });
    expect(rotatedBounds(400, 300, 360)).toEqual({ width: 400, height: 300 });
  });

  it("approximates arbitrary angles", () => {
    expect(rotatedBounds(100, 100, 45)).toEqual({ width: 141, height: 141 });
    expect(rotatedBounds(200, 100, 0)).toEqual({ width: 200, height: 100 });
  });
});

describe("normalizeAngle", () => {
  it("maps angles into [0, 360)", () => {
    expect(normalizeAngle(0)).toBe(0);
    expect(normalizeAngle(90)).toBe(90);
    expect(normalizeAngle(-90)).toBe(270);
    expect(normalizeAngle(450)).toBe(90);
    expect(normalizeAngle(720)).toBe(0);
    expect(normalizeAngle(-360)).toBe(0);
    expect(normalizeAngle(359.5)).toBe(359.5);
  });
});

describe("cropToPixels", () => {
  it("converts a normalised crop to integer pixels", () => {
    expect(cropToPixels(1000, 800, { x: 0.1, y: 0.25, width: 0.5, height: 0.5 })).toEqual({
      x: 100,
      y: 200,
      width: 500,
      height: 400,
    });
  });

  it("clamps out-of-range crops to the image", () => {
    expect(cropToPixels(1000, 800, { x: 0.9, y: 0.9, width: 0.5, height: 0.5 })).toEqual({
      x: 900,
      y: 720,
      width: 100,
      height: 80,
    });
    expect(cropToPixels(1000, 800, { x: -1, y: -1, width: 2, height: 2 })).toEqual({
      x: 0,
      y: 0,
      width: 1000,
      height: 800,
    });
  });

  it("always keeps at least one pixel", () => {
    const result = cropToPixels(100, 100, { x: 0.5, y: 0.5, width: 0, height: 0 });
    expect(result.width).toBeGreaterThanOrEqual(1);
    expect(result.height).toBeGreaterThanOrEqual(1);
  });
});

describe("estimateScaleForTarget", () => {
  it("returns 1 when no reduction is needed", () => {
    expect(estimateScaleForTarget(1000, 1000)).toBe(1);
    expect(estimateScaleForTarget(800, 1000)).toBe(1);
    expect(estimateScaleForTarget(0, 100)).toBe(1);
  });

  it("stays within safe bounds", () => {
    const mild = estimateScaleForTarget(1000, 900);
    expect(mild).toBeGreaterThan(0.9);
    expect(mild).toBeLessThanOrEqual(0.95);
    expect(estimateScaleForTarget(10_000_000, 1)).toBe(0.3);
  });
});

describe("percentToSize", () => {
  it("scales dimensions by a percentage", () => {
    expect(percentToSize(1000, 500, 50)).toEqual({ width: 500, height: 250 });
    expect(percentToSize(1000, 500, 200)).toEqual({ width: 2000, height: 1000 });
  });

  it("clamps the percentage to 1–1000% and never returns zero", () => {
    expect(percentToSize(1000, 500, 0.01)).toEqual({ width: 10, height: 5 });
    expect(percentToSize(1000, 500, 5000)).toEqual({ width: 10000, height: 5000 });
    expect(percentToSize(1, 1, 1)).toEqual({ width: 1, height: 1 });
  });
});
