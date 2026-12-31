import { describe, expect, it } from "vitest";
import {
  BLANK_COVERAGE_THRESHOLD,
  computeInkStats,
  formatPageSize,
  hasEncryptMarker,
  isBlankCoverage,
  normalizeRotation,
  pageOrientation,
  paperName,
  pointsToMm,
  readPdfVersion,
} from "./insights";

function solid(width: number, height: number, rgba: [number, number, number, number]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = rgba[0];
    data[i * 4 + 1] = rgba[1];
    data[i * 4 + 2] = rgba[2];
    data[i * 4 + 3] = rgba[3];
  }
  return data;
}

describe("computeInkStats / isBlankCoverage", () => {
  it("treats an all-white page as blank", () => {
    const stats = computeInkStats(solid(40, 30, [255, 255, 255, 255]), 1200);
    expect(stats.coverage).toBe(0);
    expect(stats.inkPixels).toBe(0);
    expect(isBlankCoverage(stats.coverage)).toBe(true);
  });

  it("treats an all-black page as full ink", () => {
    const stats = computeInkStats(solid(20, 20, [0, 0, 0, 255]), 400);
    expect(stats.coverage).toBeCloseTo(1, 5);
    expect(isBlankCoverage(stats.coverage)).toBe(false);
  });

  it("counts a tiny speck as blank but a paragraph block as content", () => {
    const dot = solid(100, 100, [255, 255, 255, 255]);
    dot[0] = 0;
    dot[1] = 0;
    dot[2] = 0;
    const dotStats = computeInkStats(dot, 10_000);
    expect(dotStats.inkPixels).toBe(1);
    expect(dotStats.coverage).toBeCloseTo(0.0001, 6);
    expect(isBlankCoverage(dotStats.coverage)).toBe(true);

    const block = solid(100, 100, [255, 255, 255, 255]);
    // 5% of pixels get dark text.
    for (let i = 0; i < 500; i += 1) {
      block[i * 4] = 20;
      block[i * 4 + 1] = 20;
      block[i * 4 + 2] = 20;
    }
    const blockStats = computeInkStats(block, 10_000);
    expect(blockStats.coverage).toBeCloseTo(0.05, 2);
    expect(isBlankCoverage(blockStats.coverage)).toBe(false);
  });

  it("ignores fully transparent pixels and near-white antialiasing", () => {
    const data = solid(10, 10, [0, 0, 0, 0]);
    for (let i = 0; i < 20; i += 1) {
      data[i * 4] = 250;
      data[i * 4 + 1] = 250;
      data[i * 4 + 2] = 250;
      data[i * 4 + 3] = 255;
    }
    const stats = computeInkStats(data, 100);
    expect(stats.inkPixels).toBe(0);
    expect(stats.coverage).toBe(0);
  });

  it("handles empty data and bad thresholds safely", () => {
    expect(computeInkStats(new Uint8ClampedArray(0), 0).coverage).toBe(0);
    const stats = computeInkStats(solid(5, 5, [0, 0, 0, 255]), 25);
    expect(isBlankCoverage(Number.NaN)).toBe(true);
    expect(isBlankCoverage(0.5, 0.75)).toBe(true);
    expect(isBlankCoverage(0.9, 0.75)).toBe(false);
    expect(BLANK_COVERAGE_THRESHOLD).toBeGreaterThan(0);
    expect(BLANK_COVERAGE_THRESHOLD).toBeLessThan(0.01);
  });
});

describe("page geometry helpers", () => {
  it("normalises rotations to 0/90/180/270", () => {
    expect(normalizeRotation(-90)).toBe(270);
    expect(normalizeRotation(450)).toBe(90);
    expect(normalizeRotation(179)).toBe(180);
    expect(normalizeRotation(Number.NaN)).toBe(0);
  });

  it("classifies orientation", () => {
    expect(pageOrientation(595.28, 841.89)).toBe("portrait");
    expect(pageOrientation(841.89, 595.28)).toBe("landscape");
    expect(pageOrientation(500, 500)).toBe("square");
    expect(pageOrientation(500, 500.4)).toBe("square");
  });

  it("recognises paper presets in either orientation", () => {
    expect(paperName(595.28, 841.89)).toBe("A4");
    expect(paperName(841.89, 595.28)).toBe("A4");
    expect(paperName(841.89, 1190.55)).toBe("A3");
    expect(paperName(612, 792)).toBe("Letter");
    expect(paperName(400, 400)).toBeNull();
    expect(pointsToMm(72)).toBeCloseTo(25.4, 5);
    expect(formatPageSize(595.28, 841.89)).toBe("595.28 × 841.89 pt (210 × 297 mm)");
  });
});

describe("PDF sniffing helpers", () => {
  const ascii = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));

  it("reads the PDF version from the header", () => {
    expect(readPdfVersion(ascii("%PDF-1.7\n%\u00e2\u00e3"))).toBe("1.7");
    expect(readPdfVersion(ascii("%PDF-2.0 body"))).toBe("2.0");
    expect(readPdfVersion(ascii("not a pdf"))).toBeNull();
    expect(readPdfVersion(new Uint8Array(0))).toBeNull();
  });

  it("finds an /Encrypt marker in the trailer region only", () => {
    const plain = ascii("%PDF-1.4\n1 0 obj << /Type /Page >> endobj\ntrailer << /Root 1 0 R >>");
    expect(hasEncryptMarker(plain)).toBe(false);
    const encrypted = ascii("%PDF-1.6\n...\ntrailer << /Root 1 0 R /Encrypt 9 0 R >>\n%%EOF");
    expect(hasEncryptMarker(encrypted)).toBe(true);
    // A mention of "/Encrypt" early in the body (e.g. page text) is not mistaken for encryption.
    const early = new Uint8Array(20_000);
    const word = ascii("/Encrypt");
    early.set(word, 100);
    early.set(ascii("%PDF-1.4 trailer << >>"), 19_000);
    expect(hasEncryptMarker(early)).toBe(false);
  });
});
