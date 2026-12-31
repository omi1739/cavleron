import { describe, expect, it } from "vitest";
import {
  createShapeElement,
  createTextElement,
  duplicateElement,
  elementAtPoint,
  fitImageBox,
  handlePositions,
  hitTestElement,
  newElementId,
  posterPdfPoints,
  reorderElement,
  resizeRect,
  rotationFromCenter,
  snapMove,
  toLocalDelta,
  type PosterElement,
} from "./model";
import { createPosterFromTemplate, POSTER_TEMPLATES, createEmptyPoster } from "./templates";
import { wrapLines } from "./render";
import { buildQrMatrix, qrToSvg } from "../qr";

const rect = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

describe("PDF export page sizes", () => {
  it("uses exact A4 and A3 points for the paper presets in both orientations", () => {
    expect(posterPdfPoints(794, 1123, "a4-portrait")).toEqual({ width: 595.28, height: 841.89 });
    expect(posterPdfPoints(1123, 794, "a4-landscape")).toEqual({ width: 841.89, height: 595.28 });
    expect(posterPdfPoints(1123, 1587, "a3-portrait")).toEqual({ width: 841.89, height: 1190.55 });
    expect(posterPdfPoints(1587, 1123, "a3-landscape")).toEqual({ width: 1190.55, height: 841.89 });
  });

  it("converts social and custom sizes at 96 DPI", () => {
    expect(posterPdfPoints(1080, 1080, "square")).toEqual({ width: 810, height: 810 });
    expect(posterPdfPoints(1000, 500, "custom")).toEqual({ width: 750, height: 375 });
    expect(posterPdfPoints(1000, 500)).toEqual({ width: 750, height: 375 });
  });
});

describe("element factories and ids", () => {
  it("creates text and shape elements with sane defaults", () => {
    const text = createTextElement({ id: "t1", text: "Hello" });
    expect(text.type).toBe("text");
    expect(text.text).toBe("Hello");
    expect(text.fontWeight).toBe(700);
    expect(text.opacity).toBe(1);
    const shape = createShapeElement({ id: "s1", shape: "ellipse" });
    expect(shape.type).toBe("shape");
    expect(shape.fill).toBeTruthy();
  });

  it("generates unique ids that avoid existing elements", () => {
    const existing: PosterElement[] = [createTextElement({ id: "a" })];
    const id = newElementId(existing);
    expect(id).not.toBe("a");
    expect(new Set(Array.from({ length: 30 }, () => newElementId())).size).toBe(30);
  });

  it("duplicates with a fresh id, shifted position and copy name", () => {
    const original = createTextElement({ id: "orig", x: 100, y: 50, name: "Title" });
    const copy = duplicateElement(original, [original]);
    expect(copy.id).not.toBe(original.id);
    expect(copy.x).toBe(124);
    expect(copy.y).toBe(74);
    expect(copy.name).toBe("Title copy");
    expect(original.x).toBe(100);
  });
});

describe("snapping", () => {
  it("snaps to the canvas edges and centre and reports the guide", () => {
    const result = snapMove(rect(3, 200, 100, 50), [], { width: 800, height: 600 });
    expect(result.x).toBe(0);
    expect(result.guides).toEqual([{ axis: "x", position: 0 }]);
  });

  it("snaps centres to other elements when within the threshold", () => {
    const other = rect(300, 100, 200, 100); // centre x = 400, centre y = 150
    // Moving rect centre is at 402, y top 155 (snaps to top 150)
    const result = snapMove(rect(342, 155, 120, 60), [other], { width: 1000, height: 1000 }, 6);
    expect(result.x).toBe(340); // centre 400
    expect(result.y).toBe(150);
    expect(result.guides).toContainEqual({ axis: "x", position: 400 });
    expect(result.guides).toContainEqual({ axis: "y", position: 150 });
  });

  it("leaves positions untouched when nothing is near", () => {
    const result = snapMove(rect(123, 234, 80, 40), [rect(500, 500, 100, 100)], { width: 1000, height: 1000 }, 5);
    expect(result.x).toBe(123);
    expect(result.y).toBe(234);
    expect(result.guides).toEqual([]);
  });
});

describe("hit testing and geometry", () => {
  it("finds the topmost visible element and skips hidden ones", () => {
    const bottom = createTextElement({ id: "bottom", x: 10, y: 10, width: 200, height: 100 });
    const top = createTextElement({ id: "top", x: 50, y: 20, width: 100, height: 60 });
    const hidden = createTextElement({ id: "hidden", x: 0, y: 0, width: 400, height: 400, visible: false });
    expect(elementAtPoint([bottom, top, hidden], 70, 40)?.id).toBe("top");
    expect(elementAtPoint([bottom, top], 20, 90)?.id).toBe("bottom");
    expect(elementAtPoint([bottom, top], 500, 500)).toBeNull();
  });

  it("accounts for rotation when hit testing", () => {
    const element = createTextElement({ id: "r", x: 100, y: 100, width: 200, height: 20, rotation: 90 });
    expect(hitTestElement(element, 210, 110)).toBe(true); // on the rotated long axis
    expect(hitTestElement(element, 200, 200)).toBe(true); // near the bottom of the rotated box
    expect(hitTestElement(element, 110, 210)).toBe(false); // diagonal outside the rotated box
    expect(hitTestElement(element, 300, 110)).toBe(false);
  });

  it("resizes from each corner while keeping the opposite corner fixed", () => {
    expect(resizeRect(rect(100, 100, 200, 100), "se", 50, 30)).toEqual(rect(100, 100, 250, 130));
    expect(resizeRect(rect(100, 100, 200, 100), "nw", -20, -10)).toEqual(rect(80, 90, 220, 110));
    expect(resizeRect(rect(100, 100, 200, 100), "ne", 30, -20)).toEqual(rect(100, 80, 230, 120));
    expect(resizeRect(rect(100, 100, 200, 100), "sw", -40, 25)).toEqual(rect(60, 100, 240, 125));
    // Cannot shrink below the minimum size.
    expect(resizeRect(rect(100, 100, 50, 50), "se", -200, -200, 16)).toEqual(rect(100, 100, 16, 16));
  });

  it("computes rotation from the element centre with snapping", () => {
    // Pointer directly above the centre = 0 degrees.
    expect(rotationFromCenter(100, 100, 100, 0)).toBe(0);
    expect(rotationFromCenter(100, 100, 200, 100)).toBe(90);
    expect(rotationFromCenter(100, 100, 0, 100)).toBe(270);
    expect(rotationFromCenter(100, 100, 100, 200)).toBe(180);
  });

  it("rotates deltas into local axes", () => {
    const element = createTextElement({ id: "e", rotation: 90 });
    const local = toLocalDelta(element, 10, 0);
    expect(Math.round(local.dx)).toBe(0);
    expect(Math.round(local.dy)).toBe(-10);
  });

  it("places selection handles around the element, rotated with it", () => {
    const element = createTextElement({ id: "h", x: 100, y: 100, width: 200, height: 100, rotation: 0 });
    const handles = handlePositions(element, 20);
    expect(handles.nw).toEqual({ x: 100, y: 100 });
    expect(handles.se).toEqual({ x: 300, y: 200 });
    expect(handles.rotate).toEqual({ x: 200, y: 80 });

    const rotated = handlePositions({ ...element, rotation: 180 }, 20);
    expect(Math.round(rotated.nw.x)).toBe(300);
    expect(Math.round(rotated.nw.y)).toBe(200);
    expect(Math.round(rotated.rotate.y)).toBe(220);
  });

  it("fits new image boxes inside the canvas while keeping the aspect ratio", () => {
    expect(fitImageBox(1600, 800, 800, 1000)).toEqual({ width: 480, height: 240 });
    expect(fitImageBox(400, 1200, 800, 1000)).toEqual({ width: 167, height: 500 });
    expect(fitImageBox(0, 0, 800, 1000)).toEqual({ width: 480, height: 480 });
  });
});

describe("layer ordering", () => {
  const elements = ["a", "b", "c"].map((id) => createTextElement({ id }));
  const ids = (list: PosterElement[]) => list.map((item) => item.id).join("");

  it("moves elements up, down, to the top and to the bottom", () => {
    expect(ids(reorderElement(elements, "a", "up"))).toBe("bac");
    expect(ids(reorderElement(elements, "c", "down"))).toBe("acb");
    expect(ids(reorderElement(elements, "a", "top"))).toBe("bca");
    expect(ids(reorderElement(elements, "c", "bottom"))).toBe("cab");
  });

  it("returns the same array for no-op or unknown ids", () => {
    expect(reorderElement(elements, "c", "up")).toBe(elements);
    expect(reorderElement(elements, "a", "down")).toBe(elements);
    expect(reorderElement(elements, "missing", "top")).toBe(elements);
  });
});

describe("poster templates", () => {
  it("offers all nine campus templates with distinct looks", () => {
    expect(POSTER_TEMPLATES.map((t) => t.id)).toEqual([
      "event",
      "seminar",
      "club",
      "workshop",
      "coding",
      "hackathon",
      "academic",
      "cultural",
      "social",
    ]);
    expect(new Set(POSTER_TEMPLATES.map((t) => t.background)).size).toBe(POSTER_TEMPLATES.length);
  });

  it("builds every template at multiple canvas sizes with visible, in-bounds elements", () => {
    for (const template of POSTER_TEMPLATES) {
      for (const [width, height] of [
        [794, 1123],
        [1080, 1080],
      ]) {
        const doc = createPosterFromTemplate(template.id, width, height);
        expect(doc.elements.length).toBeGreaterThan(3);
        expect(doc.width).toBe(width);
        expect(doc.height).toBe(height);
        const ids = new Set(doc.elements.map((item) => item.id));
        expect(ids.size).toBe(doc.elements.length);
        for (const element of doc.elements) {
          expect(element.visible).not.toBe(false);
          expect(element.width).toBeGreaterThan(0);
          expect(element.height).toBeGreaterThan(0);
          // Every element starts inside the canvas (some decorative circles intentionally bleed off, so allow shapes).
          if (element.type === "text" || element.type === "qr") {
            expect(element.x).toBeGreaterThanOrEqual(0);
            expect(element.y).toBeGreaterThanOrEqual(0);
            expect(element.x + element.width).toBeLessThanOrEqual(width + 1);
            expect(element.y + element.height).toBeLessThanOrEqual(height + 1);
          }
          if (element.type === "text") expect(element.text.trim().length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("creates an empty poster with the requested size", () => {
    expect(createEmptyPoster(500, 700)).toEqual({ width: 500, height: 700, background: "#fffdf9", elements: [] });
  });
});

describe("text wrapping", () => {
  const measure = (value: string) => value.length * 10;

  it("wraps words at the width and keeps explicit newlines", () => {
    expect(wrapLines("hello world again", 110, measure)).toEqual(["hello world", "again"]);
    expect(wrapLines("one\n\ntwo", 500, measure)).toEqual(["one", "", "two"]);
  });

  it("breaks a single oversized word by characters", () => {
    expect(wrapLines("abcdefghij", 40, measure)).toEqual(["abcd", "efgh", "ij"]);
  });
});

describe("QR generation", () => {
  it("builds a square module matrix with finder patterns in three corners", () => {
    const matrix = buildQrMatrix("https://student-toolkit.pages.dev/", "M");
    expect(matrix.size).toBeGreaterThanOrEqual(21);
    expect(matrix.modules.length).toBe(matrix.size);
    // Finder patterns: 7 dark modules in the first row at the left and right corners,
    // and 7 dark modules down the first column at the top and bottom corners.
    for (let i = 0; i < 7; i += 1) {
      expect(matrix.modules[0][i]).toBe(true);
      expect(matrix.modules[0][matrix.size - 1 - i]).toBe(true);
      expect(matrix.modules[i][0]).toBe(true);
      expect(matrix.modules[matrix.size - 1 - i][0]).toBe(true);
      expect(matrix.modules[i][matrix.size - 1]).toBe(true);
    }
    expect(matrix.modules[0][7]).toBe(false); // separator after the finder
    // Top-left, top-right and bottom-left finder centres are dark.
    expect(matrix.modules[3][3]).toBe(true);
    expect(matrix.modules[3][matrix.size - 4]).toBe(true);
    expect(matrix.modules[matrix.size - 4][3]).toBe(true);
  });

  it("supports UTF-8 Bangla text", () => {
    const matrix = buildQrMatrix("বাংলা QR কোড", "Q");
    expect(matrix.size).toBeGreaterThanOrEqual(21);
  });

  it("rejects empty or overly long input with friendly errors", () => {
    expect(() => buildQrMatrix("")).toThrow(/Enter some text/);
    expect(() => buildQrMatrix("x".repeat(4100))).toThrow(/too long/);
    expect(() => buildQrMatrix("x".repeat(1350), "H")).toThrow(/too long/);
  });

  it("renders an SVG with background, path and no external references", () => {
    const matrix = buildQrMatrix("hello", "M");
    const svg = qrToSvg(matrix, { pixelSize: 256, color: "#000000", background: "#ffffff", margin: 0.08 });
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('width="256"');
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain("<path");
    expect(svg).not.toContain("<image");
    expect(svg).not.toContain("href=");
    const transparent = qrToSvg(matrix, { pixelSize: 128, color: "#112233", background: null, margin: 0 });
    expect(transparent).not.toContain("<rect");
    expect(transparent).toContain('viewBox="0 0 128 128"');
  });
});
