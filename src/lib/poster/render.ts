/**
 * Canvas renderer for the Poster Designer. The editor preview, PNG/JPG
 * downloads and the PDF export all draw through this single function, so what
 * you see on screen is exactly what gets exported.
 */
import { buildQrMatrix, drawQrMatrix, type QrMatrix } from "../qr";
import {
  handlePositions,
  type PosterDoc,
  type PosterElement,
  type PosterFont,
  type PosterImageElement,
  type PosterTextElement,
  type SnapGuide,
} from "./model";

export interface PosterRenderOptions {
  /** Backing-store pixels per document pixel. */
  scale?: number;
  /** On-screen CSS pixels per document pixel (used to size selection handles & guides). */
  uiScale?: number;
  /** Loaded images keyed by element id. */
  images?: Map<string, CanvasImageSource>;
  selectedId?: string | null;
  showSelection?: boolean;
  guides?: SnapGuide[];
}

let fontStacks: Record<PosterFont, string> | null = null;

/** Resolve the site's self-hosted font names for canvas drawing. */
export function posterFontStack(family: PosterFont): string {
  if (!fontStacks) {
    let manrope = "Manrope, sans-serif";
    let newsreader = "Georgia, serif";
    let bengali = "sans-serif";
    if (typeof window !== "undefined") {
      const styles = getComputedStyle(document.documentElement);
      const read = (name: string, fallback: string) => {
        const value = styles.getPropertyValue(name).trim();
        return value ? value : fallback;
      };
      manrope = `${read("--font-manrope", "Manrope")}, "Noto Sans Bengali Print", sans-serif`;
      newsreader = `${read("--font-newsreader", "Georgia")}, Georgia, "Noto Sans Bengali Print", serif`;
      bengali = `"Noto Sans Bengali Print", ${read("--font-bengali", "sans-serif")}, sans-serif`;
    }
    fontStacks = { sans: manrope, serif: newsreader, bangla: bengali };
  }
  return fontStacks[family];
}

/** Break text into lines that fit `maxWidth`. Newlines are always kept. */
export function wrapLines(text: string, maxWidth: number, measure: (value: string) => number): string[] {
  const output: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    if (paragraph === "") {
      output.push("");
      continue;
    }
    const words = paragraph.split(/\s+/).filter(Boolean);
    let line = "";
    const pushLine = () => {
      if (line) output.push(line);
      line = "";
    };
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate) <= maxWidth || !line) {
        if (measure(candidate) > maxWidth && !line && measure(word) > maxWidth) {
          // A single word wider than the box: break it by characters.
          let chunk = "";
          for (const char of Array.from(word)) {
            if (chunk && measure(chunk + char) > maxWidth) {
              output.push(chunk);
              chunk = char;
            } else {
              chunk += char;
            }
          }
          line = chunk;
        } else {
          line = candidate;
        }
      } else {
        pushLine();
        line = word;
      }
    }
    pushLine();
  }
  return output.length > 0 ? output : [""];
}

const qrCache = new Map<string, QrMatrix | null>();

function getQrMatrix(value: string): QrMatrix | null {
  const cache = qrCache;
  if (cache.has(value)) return cache.get(value) ?? null;
  let matrix: QrMatrix | null = null;
  try {
    matrix = buildQrMatrix(value, "M");
  } catch {
    matrix = null;
  }
  if (cache.size > 60) cache.clear();
  cache.set(value, matrix);
  return matrix;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  if (r <= 0) {
    ctx.rect(x, y, width, height);
  } else {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  width: number,
  height: number,
  fit: "cover" | "contain",
): void {
  const sourceWidth = Number((image as HTMLImageElement).naturalWidth ?? (image as ImageBitmap).width ?? width);
  const sourceHeight = Number((image as HTMLImageElement).naturalHeight ?? (image as ImageBitmap).height ?? height);
  if (!sourceWidth || !sourceHeight) return;
  const sourceRatio = sourceWidth / sourceHeight;
  const boxRatio = width / height;
  let drawWidth = width;
  let drawHeight = height;
  if (fit === "cover" ? sourceRatio > boxRatio : sourceRatio < boxRatio) {
    drawHeight = height;
    drawWidth = height * sourceRatio;
  } else {
    drawWidth = width;
    drawHeight = width / sourceRatio;
  }
  ctx.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
}

function drawTextElement(ctx: CanvasRenderingContext2D, element: PosterTextElement, scale: number): void {
  const family = posterFontStack(element.fontFamily);
  const size = Math.max(6, element.fontSize);
  ctx.font = `${element.fontWeight} ${size}px ${family}`;
  ctx.fillStyle = element.color;
  ctx.textBaseline = "top";
  ctx.textAlign = element.align === "center" ? "center" : element.align === "right" ? "right" : "left";
  const lines = wrapLines(element.text, Math.max(10, element.width), (value) => ctx.measureText(value).width);
  const lineHeight = size * element.lineHeight;
  const anchorX = element.align === "center" ? element.x + element.width / 2 : element.align === "right" ? element.x + element.width : element.x;
  // Scale down slightly if the text would overflow the box height? Keep as-is:
  // text boxes grow visually so users see every line they typed.
  lines.forEach((line, index) => {
    ctx.fillText(line, anchorX, element.y + index * lineHeight + (lineHeight - size) * 0.18);
  });
  void scale;
}

function drawElement(
  ctx: CanvasRenderingContext2D,
  element: PosterElement,
  options: Required<Pick<PosterRenderOptions, "scale">> & PosterRenderOptions,
): void {
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(1, element.opacity));
  ctx.translate(cx, cy);
  ctx.rotate((element.rotation * Math.PI) / 180);
  ctx.translate(-cx, -cy);

  if (element.type === "shape") {
    const { x, y, width, height } = element;
    if (element.shape === "line") {
      ctx.strokeStyle = element.stroke ?? element.fill ?? "#16242d";
      ctx.lineWidth = Math.max(1, element.strokeWidth);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, y + height / 2);
      ctx.lineTo(x + width, y + height / 2);
      ctx.stroke();
    } else {
      const trace = () => {
        if (element.shape === "ellipse") {
          ctx.beginPath();
          ctx.ellipse(x + width / 2, y + height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
        } else {
          roundRectPath(ctx, x, y, width, height, element.radius);
        }
      };
      if (element.fill) {
        ctx.fillStyle = element.fill;
        trace();
        ctx.fill();
      }
      if (element.stroke && element.strokeWidth > 0) {
        ctx.strokeStyle = element.stroke;
        ctx.lineWidth = element.strokeWidth;
        trace();
        ctx.stroke();
      }
    }
  } else if (element.type === "text") {
    drawTextElement(ctx, element, options.scale);
  } else if (element.type === "image") {
    const image = options.images?.get(element.id);
    if (!image) {
      ctx.fillStyle = "#e8e2d6";
      roundRectPath(ctx, element.x, element.y, element.width, element.height, element.radius);
      ctx.fill();
      ctx.fillStyle = "#6e7b84";
      ctx.font = `600 ${Math.max(12, Math.min(22, element.width / 10))}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Image", element.x + element.width / 2, element.y + element.height / 2);
    } else {
      ctx.save();
      roundRectPath(ctx, element.x, element.y, element.width, element.height, element.radius);
      ctx.clip();
      ctx.translate(element.x, element.y);
      drawImageCover(ctx, image, element.width, element.height, (element as PosterImageElement).fit);
      ctx.restore();
    }
  } else {
    const matrix = element.value.trim() ? getQrMatrix(element.value.trim()) : null;
    ctx.fillStyle = element.background;
    ctx.fillRect(element.x, element.y, element.width, element.height);
    if (matrix) {
      drawQrMatrix(ctx, matrix, element.x, element.y, Math.min(element.width, element.height), {
        color: element.color,
        background: null,
        margin: element.margin,
      });
    } else {
      ctx.fillStyle = element.color;
      ctx.font = `600 ${Math.max(11, Math.min(20, element.width / 8))}px sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("QR", element.x + element.width / 2, element.y + element.height / 2);
    }
  }

  ctx.restore();
}

function drawSelection(
  ctx: CanvasRenderingContext2D,
  element: PosterElement,
  uiScale: number,
): void {
  const accent = "#1f6feb";
  const lineWidth = 1.5 / uiScale;
  const radius = 7 / uiScale;
  const handles = handlePositions(element, 28 / uiScale);
  const drawLine = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  ctx.save();
  ctx.strokeStyle = accent;
  ctx.lineWidth = lineWidth;
  ctx.setLineDash([]);
  // Outline corners (already rotated in world coordinates).
  const cornerPoints = [handles.nw, handles.ne, handles.se, handles.sw];
  ctx.beginPath();
  cornerPoints.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.closePath();
  ctx.stroke();

  const centerTop = {
    x: (handles.nw.x + handles.ne.x) / 2,
    y: (handles.nw.y + handles.ne.y) / 2,
  };
  drawLine(centerTop, handles.rotate);

  const drawHandle = (point: { x: number; y: number }) => {
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  };
  for (const corner of ["nw", "ne", "se", "sw"] as const) drawHandle(handles[corner]);
  ctx.beginPath();
  ctx.arc(handles.rotate.x, handles.rotate.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.restore();
}

function drawGuides(ctx: CanvasRenderingContext2D, doc: PosterDoc, guides: SnapGuide[], uiScale: number): void {
  if (guides.length === 0) return;
  ctx.save();
  ctx.strokeStyle = "#e0249a";
  ctx.lineWidth = 1.2 / uiScale;
  ctx.setLineDash([6 / uiScale, 4 / uiScale]);
  for (const guide of guides) {
    ctx.beginPath();
    if (guide.axis === "x") {
      ctx.moveTo(guide.position, 0);
      ctx.lineTo(guide.position, doc.height);
    } else {
      ctx.moveTo(0, guide.position);
      ctx.lineTo(doc.width, guide.position);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/** Render the whole poster document onto a 2D canvas context. */
export function renderPoster(
  ctx: CanvasRenderingContext2D,
  doc: PosterDoc,
  options: PosterRenderOptions = {},
): void {
  const scale = options.scale ?? 1;
  const uiScale = options.uiScale ?? scale;
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = doc.background;
  ctx.fillRect(0, 0, doc.width, doc.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  for (const element of doc.elements) {
    if (element.visible === false) continue;
    drawElement(ctx, element, { ...options, scale });
  }

  if (options.guides && options.guides.length > 0) drawGuides(ctx, doc, options.guides, uiScale);

  if (options.showSelection && options.selectedId) {
    const selected = doc.elements.find((item) => item.id === options.selectedId);
    if (selected && selected.visible !== false) drawSelection(ctx, selected, uiScale);
  }
  ctx.restore();
}

/** Render to a fresh offscreen canvas at the requested pixel scale. */
export function renderPosterToCanvas(
  doc: PosterDoc,
  images: Map<string, CanvasImageSource>,
  scale: number,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(doc.width * scale));
  canvas.height = Math.max(1, Math.round(doc.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser could not prepare a canvas for exporting.");
  renderPoster(ctx, doc, { scale, images });
  return canvas;
}
