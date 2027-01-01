import { describe, expect, it } from "vitest";
import { applyScanFilter, applyShadowRemoval, otsuThreshold, percentileValue } from "./enhance";
import { FULL_QUAD, quadToPixels, type Quad } from "./math";
import { createImage, resizeImage, scaleToMaxEdge, warpToRect, type RgbaImage } from "./warp";

function paint(
  width: number,
  height: number,
  colourAt: (x: number, y: number) => [number, number, number],
): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [red, green, blue] = colourAt(x, y);
      const index = (y * width + x) * 4;
      data[index] = red;
      data[index + 1] = green;
      data[index + 2] = blue;
      data[index + 3] = 255;
    }
  }
  return { data, width, height };
}

function pixel(image: RgbaImage, x: number, y: number): [number, number, number] {
  const index = (y * image.width + x) * 4;
  return [image.data[index], image.data[index + 1], image.data[index + 2]];
}

const pagePhoto = () =>
  paint(100, 100, (x, y) => (x >= 30 && x < 70 && y >= 30 && y < 70 ? [0, 0, 0] : [255, 255, 255]));

describe("createImage / resizeImage / scaleToMaxEdge", () => {
  it("creates an opaque image filled with the requested colour", () => {
    const image = createImage(4, 3, [10, 20, 30]);
    expect(image.width).toBe(4);
    expect(image.height).toBe(3);
    expect(pixel(image, 3, 2)).toEqual([10, 20, 30]);
    expect(image.data[3]).toBe(255);
  });

  it("resizes while keeping the picture", () => {
    const source = createImage(10, 10, [200, 100, 50]);
    const smaller = resizeImage(source, 5, 5);
    expect(smaller.width).toBe(5);
    expect(pixel(smaller, 4, 4)).toEqual([200, 100, 50]);
  });

  it("averages pixels when shrinking so sharp edges do not alias", () => {
    const striped = paint(64, 64, (x) => (x % 2 === 0 ? [0, 0, 0] : [255, 255, 255]));
    const small = resizeImage(striped, 8, 8);
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        expect(pixel(small, x, y)[0]).toBeGreaterThanOrEqual(120);
        expect(pixel(small, x, y)[0]).toBeLessThanOrEqual(135);
      }
    }
  });

  it("never enlarges when scaling to a max edge", () => {
    const source = createImage(200, 100);
    expect(scaleToMaxEdge(source, 400)).toBe(source);
    const limited = scaleToMaxEdge(source, 100);
    expect(limited.width).toBe(100);
    expect(limited.height).toBe(50);
    expect(scaleToMaxEdge(source, null)).toBe(source);
  });
});

describe("warpToRect", () => {
  it("leaves a full-frame quad unchanged", () => {
    const source = pagePhoto();
    const result = warpToRect(source, quadToPixels(FULL_QUAD, 100, 100));
    expect(result.width).toBe(100);
    expect(result.height).toBe(100);
    expect(pixel(result, 50, 50)).toEqual([0, 0, 0]);
    expect(pixel(result, 5, 5)).toEqual([255, 255, 255]);
  });

  it("crops to the chosen quad and sizes the page from its longer sides", () => {
    const source = pagePhoto();
    const quad: Quad = {
      topLeft: { x: 0.25, y: 0.25 },
      topRight: { x: 0.75, y: 0.25 },
      bottomRight: { x: 0.75, y: 0.75 },
      bottomLeft: { x: 0.25, y: 0.75 },
    };
    const result = warpToRect(source, quadToPixels(quad, 100, 100));
    expect(result.width).toBe(50);
    expect(result.height).toBe(50);
    expect(pixel(result, 25, 25)).toEqual([0, 0, 0]);
  });

  it("caps the output with maxEdge without changing the aspect ratio", () => {
    const source = pagePhoto();
    const result = warpToRect(source, quadToPixels(FULL_QUAD, 100, 100), { maxEdge: 25 });
    expect(result.width).toBe(25);
    expect(result.height).toBe(25);
    expect(pixel(result, 12, 12)).toEqual([0, 0, 0]);
  });

  it("fills pixels that fall outside the source image", () => {
    const source = createImage(10, 10, [0, 0, 0]);
    const corners = quadToPixels(
      {
        topLeft: { x: 0.5, y: 0.5 },
        topRight: { x: 0.5, y: 0.5 },
        bottomRight: { x: 0.5, y: 0.5 },
        bottomLeft: { x: 0.5, y: 0.5 },
      },
      10,
      10,
    );
    const result = warpToRect(source, corners);
    expect(result.width).toBe(1);
    expect(pixel(result, 0, 0)).toEqual([255, 255, 255]);
  });
});

describe("enhancement filters", () => {
  it("finds percentiles and an Otsu threshold from a histogram", () => {
    const histogram = new Float64Array(256);
    histogram[10] = 50;
    histogram[200] = 50;
    expect(percentileValue(histogram, 100, 0.25)).toBe(10);
    expect(percentileValue(histogram, 100, 0.75)).toBe(200);
    const threshold = otsuThreshold(histogram, 100);
    expect(threshold).toBeGreaterThanOrEqual(10);
    expect(threshold).toBeLessThan(200);
  });

  it("brightens a shaded side of a page", () => {
    const image = paint(64, 64, (x) => (x < 32 ? [120, 120, 120] : [235, 235, 235]));
    applyShadowRemoval(image, 100);
    expect(pixel(image, 4, 8)[0]).toBeGreaterThan(230);
    expect(pixel(image, 58, 8)[0]).toBeGreaterThan(230);
  });

  it("converts to even grey channels for the grayscale filter", () => {
    const image = paint(8, 8, () => [200, 80, 40]);
    applyScanFilter(image, "grayscale");
    for (let i = 0; i < image.data.length; i += 4) {
      expect(image.data[i]).toBe(image.data[i + 1]);
      expect(image.data[i + 1]).toBe(image.data[i + 2]);
    }
  });

  it("produces pure black and white for the black & white filter", () => {
    const image = paint(24, 24, (x, y) => ((x + y) % 2 === 0 ? [30, 30, 30] : [240, 240, 240]));
    applyScanFilter(image, "bw");
    for (let i = 0; i < image.data.length; i += 4) {
      expect([0, 255]).toContain(image.data[i]);
      expect(image.data[i]).toBe(image.data[i + 1]);
    }
  });

  it("applies brightness, contrast and sharpening adjustments", () => {
    const image = paint(12, 12, () => [100, 100, 100]);
    applyScanFilter(image, "original", { brightness: 20, contrast: 10, sharpen: 30, shadow: 0 });
    expect(pixel(image, 6, 6)[0]).toBeGreaterThan(100);
  });

  it("keeps the original filter untouched", () => {
    const image = paint(6, 6, () => [123, 45, 67]);
    applyScanFilter(image, "original");
    expect(pixel(image, 2, 2)).toEqual([123, 45, 67]);
  });
});
