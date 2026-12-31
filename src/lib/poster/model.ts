/**
 * Poster Designer data model.
 *
 * A poster is a plain JSON document: a canvas size, a background colour and a
 * stack of elements (bottom to top). Everything here is pure so the editor,
 * templates and unit tests share the same rules.
 */

export type PosterFont = "sans" | "serif" | "bangla";
export type PosterAlign = "left" | "center" | "right";
export type PosterElementType = "text" | "shape" | "image" | "qr";

export interface PosterElementBase {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Clockwise rotation in degrees around the element's centre. */
  rotation: number;
  /** 0.05 – 1 */
  opacity: number;
  visible?: boolean;
}

export interface PosterTextElement extends PosterElementBase {
  type: "text";
  text: string;
  fontSize: number;
  fontFamily: PosterFont;
  fontWeight: 400 | 700;
  color: string;
  align: PosterAlign;
  lineHeight: number;
}

export type PosterShapeKind = "rect" | "ellipse" | "line";

export interface PosterShapeElement extends PosterElementBase {
  type: "shape";
  shape: PosterShapeKind;
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  radius: number;
}

export interface PosterImageElement extends PosterElementBase {
  type: "image";
  /** Data URL of the user's own image. */
  src: string;
  fit: "cover" | "contain";
  radius: number;
}

export interface PosterQrElement extends PosterElementBase {
  type: "qr";
  value: string;
  color: string;
  background: string;
  /** Quiet zone as a share of the element size (0 – 0.2). */
  margin: number;
}

export type PosterElement =
  | PosterTextElement
  | PosterShapeElement
  | PosterImageElement
  | PosterQrElement;

export interface PosterDoc {
  width: number;
  height: number;
  background: string;
  elements: PosterElement[];
}

export interface PosterSizePreset {
  id: string;
  label: string;
  width: number;
  height: number;
  /** Physical print size in millimetres, when the preset is a paper size. */
  paper?: string;
}

/** Canvas sizes in CSS pixels at 96 DPI (1 px = 0.75 pt in the PDF export). */
export const POSTER_SIZES: PosterSizePreset[] = [
  { id: "a4-portrait", label: "A4 portrait", width: 794, height: 1123, paper: "210 × 297 mm" },
  { id: "a4-landscape", label: "A4 landscape", width: 1123, height: 794, paper: "297 × 210 mm" },
  { id: "a3-portrait", label: "A3 portrait", width: 1123, height: 1587, paper: "297 × 420 mm" },
  { id: "a3-landscape", label: "A3 landscape", width: 1587, height: 1123, paper: "420 × 297 mm" },
  { id: "square", label: "Social square", width: 1080, height: 1080 },
  { id: "story", label: "Social story", width: 1080, height: 1920 },
];

/** Exact PDF page size (points) for the paper presets, or 96 DPI conversion for custom/social sizes. */
export function posterPdfPoints(widthPx: number, heightPx: number, presetId?: string): { width: number; height: number } {
  const portrait = widthPx <= heightPx;
  if (presetId?.startsWith("a4-")) {
    return portrait ? { width: 595.28, height: 841.89 } : { width: 841.89, height: 595.28 };
  }
  if (presetId?.startsWith("a3-")) {
    return portrait ? { width: 841.89, height: 1190.55 } : { width: 1190.55, height: 841.89 };
  }
  return { width: (widthPx * 72) / 96, height: (heightPx * 72) / 96 };
}

export const POSTER_LIMITS = {
  MIN_SIZE: 200,
  MAX_SIZE: 4000,
  MAX_ELEMENTS: 150,
  MAX_IMAGE_BYTES: 20 * 1024 * 1024,
} as const;

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR.test(value);
}

/** Small, collision-resistant id for elements (works without crypto.randomUUID). */
export function newElementId(existing: PosterElement[] = []): string {
  const used = new Set(existing.map((item) => item.id));
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const id = `el-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    if (!used.has(id)) return id;
  }
  return `el-${existing.length + 1}-${Math.random().toString(36).slice(2, 8)}`;
}

export function snapValue(value: number, step: number): number {
  return Math.round(value / step) * step;
}

export function clampElementToCanvas(element: PosterElement, width: number, height: number): PosterElement {
  const w = Math.max(8, Math.min(width, element.width));
  const h = Math.max(8, Math.min(height, element.height));
  return {
    ...element,
    width: w,
    height: h,
    x: Math.min(Math.max(0, element.x), Math.max(0, width - w)),
    y: Math.min(Math.max(0, element.y), Math.max(0, height - h)),
  };
}

/* ───────────────────────────── Element factories ───────────────────────────── */

export function createTextElement(partial: Partial<PosterTextElement> & { id: string }): PosterTextElement {
  return {
    type: "text",
    name: "Text",
    x: 60,
    y: 60,
    width: 420,
    height: 90,
    rotation: 0,
    opacity: 1,
    visible: true,
    text: "Your text here",
    fontSize: 44,
    fontFamily: "sans",
    fontWeight: 700,
    color: "#16242d",
    align: "left",
    lineHeight: 1.15,
    ...partial,
  };
}

export function createShapeElement(
  partial: Partial<PosterShapeElement> & { id: string },
): PosterShapeElement {
  return {
    type: "shape",
    name: "Rectangle",
    x: 80,
    y: 120,
    width: 300,
    height: 180,
    rotation: 0,
    opacity: 1,
    visible: true,
    shape: "rect",
    fill: "#0c6b52",
    stroke: null,
    strokeWidth: 0,
    radius: 18,
    ...partial,
  };
}

export function createQrElement(partial: Partial<PosterQrElement> & { id: string }): PosterQrElement {
  return {
    type: "qr",
    name: "QR code",
    x: 80,
    y: 80,
    width: 180,
    height: 180,
    rotation: 0,
    opacity: 1,
    visible: true,
    value: "https://student-toolkit.pages.dev/",
    color: "#16242d",
    background: "#ffffff",
    margin: 0.08,
    ...partial,
  };
}

export function createImageElement(
  partial: Partial<PosterImageElement> & { id: string; src: string },
): PosterImageElement {
  return {
    type: "image",
    name: "Image",
    x: 80,
    y: 80,
    width: 300,
    height: 200,
    rotation: 0,
    opacity: 1,
    visible: true,
    fit: "cover",
    radius: 0,
    ...partial,
  };
}

/** Duplicate an element with a fresh id, nudged slightly so it is visible. */
export function duplicateElement(element: PosterElement, existing: PosterElement[]): PosterElement {
  return {
    ...element,
    id: newElementId(existing),
    name: `${element.name} copy`,
    x: element.x + 24,
    y: element.y + 24,
  };
}

/* ───────────────────────────── Geometry & snapping ───────────────────────────── */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapGuide {
  axis: "x" | "y";
  /** Document coordinate of the guide line. */
  position: number;
}

export interface SnapResult {
  x: number;
  y: number;
  guides: SnapGuide[];
}

/**
 * Snap a rectangle while dragging against other elements' edges/centres and
 * the canvas edges/centre. Returns the adjusted top-left position and the
 * guide lines to draw. Threshold is in document pixels.
 */
export function snapMove(
  moving: Rect,
  others: Rect[],
  canvas: { width: number; height: number },
  threshold = 7,
): SnapResult {
  const movingX = [
    { value: moving.x, offset: 0 },
    { value: moving.x + moving.width / 2, offset: moving.width / 2 },
    { value: moving.x + moving.width, offset: moving.width },
  ];
  const movingY = [
    { value: moving.y, offset: 0 },
    { value: moving.y + moving.height / 2, offset: moving.height / 2 },
    { value: moving.y + moving.height, offset: moving.height },
  ];

  const targetsX: number[] = [0, canvas.width / 2, canvas.width];
  const targetsY: number[] = [0, canvas.height / 2, canvas.height];
  for (const other of others) {
    targetsX.push(other.x, other.x + other.width / 2, other.x + other.width);
    targetsY.push(other.y, other.y + other.height / 2, other.y + other.height);
  }

  let bestX: { delta: number; guide: number } | null = null;
  for (const edge of movingX) {
    for (const target of targetsX) {
      const delta = target - edge.value;
      if (Math.abs(delta) <= threshold && (!bestX || Math.abs(delta) < Math.abs(bestX.delta))) {
        bestX = { delta, guide: target };
      }
    }
  }
  let bestY: { delta: number; guide: number } | null = null;
  for (const edge of movingY) {
    for (const target of targetsY) {
      const delta = target - edge.value;
      if (Math.abs(delta) <= threshold && (!bestY || Math.abs(delta) < Math.abs(bestY.delta))) {
        bestY = { delta, guide: target };
      }
    }
  }

  const guides: SnapGuide[] = [];
  if (bestX) guides.push({ axis: "x", position: bestX.guide });
  if (bestY) guides.push({ axis: "y", position: bestY.guide });
  return {
    x: moving.x + (bestX?.delta ?? 0),
    y: moving.y + (bestY?.delta ?? 0),
    guides,
  };
}

/** Point-in-element test in document coordinates, accounting for rotation. */
export function hitTestElement(element: PosterElement, pointX: number, pointY: number): boolean {
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const radians = (-element.rotation * Math.PI) / 180;
  const dx = pointX - cx;
  const dy = pointY - cy;
  const localX = dx * Math.cos(radians) - dy * Math.sin(radians);
  const localY = dx * Math.sin(radians) + dy * Math.cos(radians);
  return (
    Math.abs(localX) <= element.width / 2 + 2 &&
    Math.abs(localY) <= element.height / 2 + 2
  );
}

/** Topmost visible element under a point, or null. */
export function elementAtPoint(elements: PosterElement[], x: number, y: number): PosterElement | null {
  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements[index];
    if (element.visible === false) continue;
    if (hitTestElement(element, x, y)) return element;
  }
  return null;
}

export type ResizeCorner = "nw" | "ne" | "se" | "sw";

/**
 * Resize a rectangle from one corner while the opposite corner stays put.
 * Rotation is ignored here (the editor only offers upright resize handles).
 */
export function resizeRect(
  start: Rect,
  corner: ResizeCorner,
  dx: number,
  dy: number,
  minSize = 16,
): Rect {
  let left = start.x;
  let top = start.y;
  let right = start.x + start.width;
  let bottom = start.y + start.height;

  if (corner === "nw" || corner === "sw") left = Math.min(start.x + dx, right - minSize);
  if (corner === "ne" || corner === "se") right = Math.max(start.x + start.width + dx, left + minSize);
  if (corner === "nw" || corner === "ne") top = Math.min(start.y + dy, bottom - minSize);
  if (corner === "sw" || corner === "se") bottom = Math.max(start.y + start.height + dy, top + minSize);

  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function rotationFromCenter(
  centerX: number,
  centerY: number,
  pointerX: number,
  pointerY: number,
  snapDegrees = 15,
): number {
  let angle = (Math.atan2(pointerY - centerY, pointerX - centerX) * 180) / Math.PI + 90;
  angle = ((angle % 360) + 360) % 360;
  const snapped = Math.round(angle / snapDegrees) * snapDegrees;
  if (Math.abs(angle - snapped) <= 4) angle = snapped;
  return Math.round(angle) % 360;
}

export type PosterHandle = ResizeCorner | "rotate";

/** World positions of the selection handles for an element (in document pixels). */
export function handlePositions(
  element: PosterElement,
  rotateGap = 28,
): Record<PosterHandle, { x: number; y: number }> {
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  const radians = (element.rotation * Math.PI) / 180;
  const rotate = (lx: number, ly: number) => ({
    x: cx + lx * Math.cos(radians) - ly * Math.sin(radians),
    y: cy + lx * Math.sin(radians) + ly * Math.cos(radians),
  });
  const hw = element.width / 2;
  const hh = element.height / 2;
  return {
    nw: rotate(-hw, -hh),
    ne: rotate(hw, -hh),
    se: rotate(hw, hh),
    sw: rotate(-hw, hh),
    rotate: rotate(0, -hh - rotateGap),
  };
}

/** Rotate a world-space delta into the element's local (unrotated) axes. */
export function toLocalDelta(element: PosterElement, dx: number, dy: number): { dx: number; dy: number } {
  const radians = (-element.rotation * Math.PI) / 180;
  return {
    dx: dx * Math.cos(radians) - dy * Math.sin(radians),
    dy: dx * Math.sin(radians) + dy * Math.cos(radians),
  };
}

/** Move an element in the layer stack. Returns the same array when nothing changes. */
export function reorderElement(
  elements: PosterElement[],
  id: string,
  action: "up" | "down" | "top" | "bottom",
): PosterElement[] {
  const index = elements.findIndex((item) => item.id === id);
  if (index < 0) return elements;
  let target = index;
  if (action === "up") target = index + 1;
  if (action === "down") target = index - 1;
  if (action === "top") target = elements.length - 1;
  if (action === "bottom") target = 0;
  if (target === index || target < 0 || target >= elements.length) return elements;
  const next = elements.slice();
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

/** Natural element size for a new image while keeping the aspect ratio. */
export function fitImageBox(
  imageWidth: number,
  imageHeight: number,
  canvasWidth: number,
  canvasHeight: number,
): { width: number; height: number } {
  const maxWidth = canvasWidth * 0.6;
  const maxHeight = canvasHeight * 0.5;
  const ratio = imageWidth > 0 && imageHeight > 0 ? imageWidth / imageHeight : 1;
  let width = maxWidth;
  let height = width / ratio;
  if (height > maxHeight) {
    height = maxHeight;
    width = height * ratio;
  }
  return { width: Math.max(40, Math.round(width)), height: Math.max(40, Math.round(height)) };
}
