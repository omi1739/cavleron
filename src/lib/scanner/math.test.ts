import { describe, expect, it } from "vitest";
import {
  FULL_QUAD,
  applyHomography,
  insetQuad,
  isConvexQuad,
  isUsableQuad,
  lerpQuad,
  orderQuad,
  outputSizeForQuad,
  pixelsToQuad,
  quadArea,
  quadToPixels,
  rectToSourceHomography,
  setCorner,
  solveHomography,
  suggestRotation,
  type Point,
  type Quad,
} from "./math";

describe("insetQuad", () => {
  it("insets every side by the requested amount", () => {
    const quad = insetQuad(0.1);
    expect(quad.topLeft).toEqual({ x: 0.1, y: 0.1 });
    expect(quad.topRight).toEqual({ x: 0.9, y: 0.1 });
    expect(quad.bottomRight).toEqual({ x: 0.9, y: 0.9 });
    expect(quad.bottomLeft).toEqual({ x: 0.1, y: 0.9 });
  });

  it("clamps silly insets so the quad never inverts", () => {
    const quad = insetQuad(2);
    expect(quad.topLeft).toEqual({ x: 0.45, y: 0.45 });
    expect(isConvexQuad(quad)).toBe(true);
    expect(isConvexQuad(insetQuad(-1))).toBe(true);
  });
});

describe("quadArea", () => {
  it("reports the full image as area 1", () => {
    expect(quadArea(FULL_QUAD)).toBeCloseTo(1, 6);
  });

  it("scales with an inset quad", () => {
    expect(quadArea(insetQuad(0.25))).toBeCloseTo(0.25, 6);
  });

  it("computes the area of a triangle-shaped quad", () => {
    const quad: Quad = {
      topLeft: { x: 0, y: 0 },
      topRight: { x: 1, y: 0 },
      bottomRight: { x: 0, y: 1 },
      bottomLeft: { x: 0, y: 1 },
    };
    expect(quadArea(quad)).toBeCloseTo(0.5, 6);
  });
});

describe("isConvexQuad / isUsableQuad", () => {
  it("accepts a normal page outline", () => {
    const quad: Quad = {
      topLeft: { x: 0.1, y: 0.08 },
      topRight: { x: 0.92, y: 0.12 },
      bottomRight: { x: 0.88, y: 0.94 },
      bottomLeft: { x: 0.08, y: 0.9 },
    };
    expect(isConvexQuad(quad)).toBe(true);
    expect(isUsableQuad(quad)).toBe(true);
  });

  it("rejects a self-intersecting (bow-tie) quad", () => {
    const bowTie: Quad = {
      topLeft: { x: 0.1, y: 0.1 },
      topRight: { x: 0.9, y: 0.9 },
      bottomRight: { x: 0.9, y: 0.1 },
      bottomLeft: { x: 0.1, y: 0.9 },
    };
    expect(isConvexQuad(bowTie)).toBe(false);
    expect(isUsableQuad(bowTie)).toBe(false);
  });

  it("rejects a tiny or collapsed quad", () => {
    expect(isUsableQuad(insetQuad(0.49))).toBe(false);
    const collapsed: Quad = {
      topLeft: { x: 0.1, y: 0.1 },
      topRight: { x: 0.1, y: 0.1 },
      bottomRight: { x: 0.9, y: 0.9 },
      bottomLeft: { x: 0.1, y: 0.9 },
    };
    expect(isUsableQuad(collapsed)).toBe(false);
  });
});

describe("orderQuad", () => {
  it("orders four scrambled points clockwise from the top-left", () => {
    const points: Point[] = [
      { x: 0.9, y: 0.88 },
      { x: 0.15, y: 0.12 },
      { x: 0.88, y: 0.1 },
      { x: 0.1, y: 0.9 },
    ];
    const quad = orderQuad(points);
    expect(quad).not.toBeNull();
    expect(quad?.topLeft).toEqual({ x: 0.15, y: 0.12 });
    expect(quad?.topRight).toEqual({ x: 0.88, y: 0.1 });
    expect(quad?.bottomRight).toEqual({ x: 0.9, y: 0.88 });
    expect(quad?.bottomLeft).toEqual({ x: 0.1, y: 0.9 });
  });

  it("returns null unless there are exactly four points", () => {
    expect(orderQuad([{ x: 0, y: 0 }])).toBeNull();
  });
});

describe("quad ↔ pixels helpers", () => {
  it("round-trips through pixel coordinates", () => {
    const quad = insetQuad(0.2);
    const pixels = quadToPixels(quad, 800, 600);
    expect(pixels[1]).toEqual({ x: 640, y: 120 });
    const back = pixelsToQuad(pixels, 800, 600);
    expect(back).toEqual(quad);
  });

  it("rejects a zero-sized image", () => {
    expect(pixelsToQuad([{ x: 1, y: 1 }], 0, 10)).toBeNull();
  });

  it("sizes the rectified page from the longer sides", () => {
    const corners: Point[] = [
      { x: 100, y: 50 },
      { x: 500, y: 50 },
      { x: 500, y: 790 },
      { x: 100, y: 790 },
    ];
    expect(outputSizeForQuad(corners)).toEqual({ width: 400, height: 740 });
  });
});

describe("homography", () => {
  it("maps the unit square onto itself with the identity matrix", () => {
    const square: Point[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    const matrix = solveHomography(square, square);
    expect(matrix).not.toBeNull();
    const moved = applyHomography(matrix as number[], { x: 0.25, y: 0.75 });
    expect(moved?.x).toBeCloseTo(0.25, 6);
    expect(moved?.y).toBeCloseTo(0.75, 6);
  });

  it("maps every corner of the source exactly onto the target", () => {
    const from: Point[] = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 500 },
      { x: 0, y: 500 },
    ];
    const to: Point[] = [
      { x: 120, y: 80 },
      { x: 890, y: 40 },
      { x: 940, y: 470 },
      { x: 60, y: 500 },
    ];
    const matrix = solveHomography(from, to) as number[];
    for (let index = 0; index < 4; index += 1) {
      const mapped = applyHomography(matrix, from[index]);
      expect(mapped?.x).toBeCloseTo(to[index].x, 6);
      expect(mapped?.y).toBeCloseTo(to[index].y, 6);
    }
  });

  it("builds a rect→source transform that hits the quad corners", () => {
    const quad: Quad = {
      topLeft: { x: 120, y: 80 },
      topRight: { x: 890, y: 40 },
      bottomRight: { x: 940, y: 470 },
      bottomLeft: { x: 60, y: 500 },
    };
    const corners = quadToPixels(quad, 1000, 520);
    const width = 400;
    const height = 300;
    const matrix = rectToSourceHomography(corners, width, height) as number[];
    const targets: Point[] = [
      { x: 0, y: 0 },
      { x: width, y: 0 },
      { x: width, y: height },
      { x: 0, y: height },
    ];
    targets.forEach((point, index) => {
      const mapped = applyHomography(matrix, point);
      expect(mapped?.x).toBeCloseTo(corners[index].x, 6);
      expect(mapped?.y).toBeCloseTo(corners[index].y, 6);
    });
  });

  it("returns null for degenerate input", () => {
    expect(solveHomography([], [])).toBeNull();
    expect(rectToSourceHomography([], 100, 100)).toBeNull();
    expect(applyHomography([0, 0, 0, 0, 0, 0, 1, 1, 0], { x: 0, y: 0 })).toBeNull();
  });
});

describe("setCorner", () => {
  it("moves one corner and keeps the others", () => {
    const next = setCorner(insetQuad(0.1), "topLeft", { x: -2, y: 0.3 });
    expect(next.topLeft).toEqual({ x: 0, y: 0.3 });
    expect(next.topRight).toEqual({ x: 0.9, y: 0.1 });
  });
});

describe("suggestRotation", () => {
  it("leaves an already upright page alone", () => {
    // Portrait photo, inset page: 800 × 1280 px.
    expect(suggestRotation(insetQuad(0.1), 1000, 1600)).toBe(0);
  });

  it("turns a landscape shot of a portrait page upright", () => {
    // Same page shot with the phone held sideways: 1280 × 800 px.
    expect(suggestRotation(insetQuad(0.1), 1600, 1000)).toBe(90);
  });

  it("leaves borderline shapes alone", () => {
    // 800 × 727 px — only 10% wider than tall, under the 15% threshold.
    expect(suggestRotation(insetQuad(0.1), 1000, 909)).toBe(0);
  });

  it("ignores unknown source sizes", () => {
    expect(suggestRotation(insetQuad(0.1), 0, 0)).toBe(0);
  });
});

describe("lerpQuad", () => {
  it("returns the starting outline at 0 and the target at 1", () => {
    const from = insetQuad(0.1);
    const to = insetQuad(0.3);
    expect(lerpQuad(from, to, 0)).toEqual(from);
    expect(lerpQuad(from, to, 1)).toEqual(to);
  });

  it("blends halfway between the two outlines", () => {
    const mid = lerpQuad(insetQuad(0), insetQuad(0.2), 0.5);
    expect(mid.topLeft).toEqual({ x: 0.1, y: 0.1 });
    expect(mid.bottomRight).toEqual({ x: 0.9, y: 0.9 });
  });

  it("clamps amounts outside 0–1", () => {
    const from = insetQuad(0.1);
    const to = insetQuad(0.3);
    expect(lerpQuad(from, to, -5)).toEqual(from);
    expect(lerpQuad(from, to, 5)).toEqual(to);
  });
});

