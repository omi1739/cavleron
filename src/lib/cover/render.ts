/**
 * Renders a cover page design onto a canvas in A4 proportions.
 *
 * The same renderer feeds the on-screen preview, the PNG export and the PDF
 * export (which embeds the PNG on a single A4 page), so what you see is what
 * you download — including Bangla text, which the browser shapes correctly in
 * canvas using the page's own Noto Sans Bengali font.
 */
import type { CoverDesign, CoverFields, CoverStyle } from "./design";

export const A4_WIDTH_PX = 1240;
const A4_RATIO = 297 / 210;

type Ctx = CanvasRenderingContext2D;

function cssVar(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

export function fontFamilies(choice: CoverStyle["font"]): { display: string; body: string } {
  const serif = `${cssVar("--font-display", "Georgia, serif")}`;
  const sans = `${cssVar("--font-sans", "system-ui, sans-serif")}`;
  const bangla = `${cssVar("--font-bangla", "sans-serif")}`;
  if (choice === "serif") return { display: `${serif}, ${bangla}`, body: `${serif}, ${bangla}` };
  if (choice === "sans") return { display: `${sans}, ${bangla}`, body: `${sans}, ${bangla}` };
  return { display: `${serif}, ${bangla}`, body: `${sans}, ${bangla}` };
}

export async function loadLogoImage(dataUrl: string): Promise<ImageBitmap | HTMLImageElement | null> {
  try {
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    if (!/^image\/(png|jpeg|webp)$/.test(blob.type)) return null;
    return await createImageBitmap(blob);
  } catch {
    return null;
  }
}

interface TextOptions {
  size: number;
  weight?: number | string;
  color?: string;
  /** Concrete canvas font-family string (already resolved from CSS variables). */
  family: string;
  italic?: boolean;
  lineHeight?: number;
  maxLines?: number;
}

function drawWrapped(
  ctx: Ctx,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  align: "left" | "center",
  options: TextOptions,
): number {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return y;
  const { size, weight = 500, color = "#16242d", family, italic = false, lineHeight = 1.28, maxLines = 4 } = options;
  ctx.font = `${italic ? "italic " : ""}${weight} ${size}px ${family}`;
  ctx.fillStyle = color;
  ctx.textBaseline = "top";
  ctx.textAlign = align === "center" ? "center" : "left";

  const words = cleaned.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !line) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);

  const visible = lines.slice(0, maxLines);
  if (lines.length > maxLines) {
    let last = visible[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    visible[maxLines - 1] = `${last.trimEnd()}…`;
  }

  let cursor = y;
  for (const entry of visible) {
    ctx.fillText(entry, x, cursor);
    cursor += size * lineHeight;
  }
  return cursor;
}

function fitSize(ctx: Ctx, text: string, maxWidth: number, start: number, min: number, weight: number, family: string): number {
  let size = start;
  while (size > min) {
    ctx.font = `${weight} ${size}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  }
  return size;
}

function hexToRgba(hex: string, alpha: number): string {
  const value = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!value) return `rgba(255,255,255,${alpha})`;
  const numeric = parseInt(value[1], 16);
  return `rgba(${(numeric >> 16) & 255}, ${(numeric >> 8) & 255}, ${numeric & 255}, ${alpha})`;
}

/** Draw the whole cover page into an area of the given size. */
export function drawCover(
  ctx: Ctx,
  design: CoverDesign,
  width: number,
  height: number,
  logo: ImageBitmap | HTMLImageElement | null,
): void {
  const fields: CoverFields = design.fields;
  const style: CoverStyle = design.style;
  const families = fontFamilies(style.font);
  const centered = style.align === "center";

  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  const unit = width / 100; // 1 unit = 1% of page width
  const marginX = unit * 9;
  const contentWidth = width - marginX * 2;
  const textX = centered ? width / 2 : marginX;
  const align = centered ? "center" : "left";

  /* Template decoration */
  if (style.template === "modern") {
    ctx.fillStyle = style.accent;
    ctx.fillRect(0, 0, width, unit * 3.2);
  }
  if (style.template === "band") {
    ctx.fillStyle = hexToRgba(style.accent, 0.14);
    ctx.fillRect(0, height * 0.3, width, height * 0.22);
    ctx.fillStyle = style.accent;
    ctx.fillRect(0, height * 0.3, width, unit * 0.8);
    ctx.fillRect(0, height * 0.52 - unit * 0.8, width, unit * 0.8);
  }

  /* Border */
  const borderInset = unit * 3.4;
  if (style.border !== "none") {
    ctx.strokeStyle = style.border === "frame" ? style.accent : style.ink;
    ctx.lineWidth = unit * 0.26;
    ctx.strokeRect(borderInset, borderInset, width - borderInset * 2, height - borderInset * 2);
    if (style.border === "double") {
      const inner = unit * 4.4;
      ctx.lineWidth = unit * 0.12;
      ctx.strokeRect(inner, inner, width - inner * 2, height - inner * 2);
    }
  }

  /* Layout cursor */
  let y = height * (style.template === "modern" ? 0.105 : 0.1);

  /* Logo */
  if (logo && design.logo) {
    const targetH = (design.logo.heightPct / 100) * height;
    const ratio = logo.width / logo.height || 1;
    let targetW = targetH * ratio;
    if (targetW > contentWidth * 0.55) targetW = contentWidth * 0.55;
    const finalH = targetW / ratio;
    const lx =
      design.logo.align === "left"
        ? marginX
        : design.logo.align === "right"
          ? width - marginX - targetW
          : (width - targetW) / 2;
    ctx.drawImage(logo, lx, y, targetW, finalH);
    y += finalH + height * 0.03;
  }

  /* University + department */
  if (fields.university) {
    const size = fitSize(ctx, fields.university, contentWidth, width * 0.043, width * 0.024, 700, families.display);
    y = drawWrapped(ctx, fields.university, textX, y, contentWidth, align, {
      size,
      weight: 700,
      color: style.ink,
      family: families.display,
      lineHeight: 1.18,
      maxLines: 2,
    });
    y += height * 0.008;
  }
  if (fields.department) {
    y = drawWrapped(ctx, fields.department, textX, y, contentWidth, align, {
      size: width * 0.024,
      weight: 600,
      color: style.accent,
      family: families.body,
      maxLines: 2,
    });
  }

  /* Accent rule */
  if (fields.university || fields.department) {
    const ruleWidth = contentWidth * (centered ? 0.42 : 0.3);
    const ruleX = centered ? (width - ruleWidth) / 2 : marginX;
    y += height * 0.014;
    ctx.fillStyle = style.accent;
    ctx.fillRect(ruleX, y, ruleWidth, Math.max(2, unit * 0.36));
    y += unit * 0.36 + height * 0.035;
  }

  /* Main title + subtitle */
  if (fields.title) {
    const size = fitSize(ctx, fields.title, contentWidth * 0.94, width * 0.078, width * 0.042, 700, families.display);
    y = drawWrapped(ctx, fields.title, textX, y, contentWidth * 0.94, align, {
      size,
      weight: 700,
      color: style.ink,
      family: families.display,
      lineHeight: 1.12,
      maxLines: 2,
    });
    y += height * 0.008;
  }
  if (fields.subtitle) {
    y = drawWrapped(ctx, fields.subtitle, textX, y, contentWidth * 0.86, align, {
      size: width * 0.028,
      weight: 500,
      color: "#4b5b66",
      family: families.body,
      italic: style.font !== "sans",
      maxLines: 3,
    });
    y += height * 0.012;
  }

  /* Course line */
  const courseParts = [fields.courseCode, fields.courseTitle].filter(Boolean);
  if (courseParts.length > 0) {
    y += height * 0.012;
    y = drawWrapped(ctx, courseParts.join(" — "), textX, y, contentWidth * 0.9, align, {
      size: width * 0.0265,
      weight: 600,
      color: style.ink,
      family: families.body,
      maxLines: 2,
    });
    y += height * 0.02;
  }

  /* Submitted to / submitted by blocks */
  const blockWidth = contentWidth * 0.46;
  const gap = contentWidth * 0.08;
  const blocksY = y;
  const bodySmall = width * 0.021;
  const bodyMedium = width * 0.0245;

  const taggedRows = (rows: Array<[string, string]>, isTeacher: boolean) =>
    rows.filter(([, value]) => Boolean(value)).map(([label, value]) => ({ label: isTeacher && label === "Department" ? "" : label, value }));

  const teacherRows: Array<[string, string]> = [
    ["Name", fields.teacher],
    ["Designation", fields.teacherDesignation],
    ["Department", fields.department && !fields.teacherDesignation ? "" : fields.department],
  ];
  const studentRows: Array<[string, string]> = [
    ["Name", fields.studentName],
    ["Student ID", fields.studentId],
    ["Section", fields.section],
  ];
  const teacherContent = taggedRows(teacherRows, true);
  const studentContent = taggedRows(studentRows, false);

  const drawColumnBlock = (bx: number, heading: string, rows: Array<{ label: string; value: string }>) => {
    let by = blocksY;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = style.accent;
    ctx.font = `700 ${width * 0.0235}px ${families.body}`;
    ctx.fillText(heading, bx, by);
    by += width * 0.033;
    for (const row of rows) {
      ctx.fillStyle = "#4b5b66";
      ctx.font = `600 ${bodySmall}px ${families.body}`;
      if (row.label) ctx.fillText(row.label, bx, by);
      ctx.fillStyle = style.ink;
      ctx.font = `500 ${bodyMedium}px ${families.body}`;
      ctx.fillText(row.value, bx + (row.label ? width * 0.1 : 0), by - width * 0.0018);
      by += width * 0.037;
    }
    return by;
  };

  if (!centered && (teacherContent.length || studentContent.length)) {
    if (teacherContent.length) drawColumnBlock(marginX, "SUBMITTED TO", teacherContent);
    if (studentContent.length) drawColumnBlock(marginX + blockWidth + gap, "SUBMITTED BY", studentContent);
  } else {
    let by = blocksY;
    const centredRows = (heading: string, rows: Array<{ label: string; value: string }>) => {
      if (rows.length === 0) return by;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = style.accent;
      ctx.font = `700 ${width * 0.0235}px ${families.body}`;
      ctx.fillText(heading, width / 2, by);
      by += width * 0.033;
      for (const row of rows) {
        ctx.fillStyle = style.ink;
        ctx.font = `500 ${bodyMedium}px ${families.body}`;
        ctx.fillText(row.label ? `${row.label}: ${row.value}` : row.value, width / 2, by);
        by += width * 0.034;
      }
      return by + width * 0.008;
    };
    by = centredRows("SUBMITTED TO", teacherContent);
    by = centredRows("SUBMITTED BY", studentContent);
    y = by;
  }

  /* Footer: date + note */
  const footerY = height * 0.855;
  if (fields.submissionDate) {
    ctx.textAlign = centered ? "center" : "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = style.ink;
    ctx.font = `600 ${width * 0.026}px ${families.body}`;
    ctx.fillText(`Date of submission: ${fields.submissionDate}`, centered ? width / 2 : marginX, footerY);
  }
  if (fields.note) {
    drawWrapped(ctx, fields.note, centered ? width / 2 : marginX, footerY + width * 0.05, contentWidth, align, {
      size: width * 0.0205,
      weight: 500,
      color: "#6e7b84",
      family: families.body,
      italic: true,
      maxLines: 3,
    });
  }

  ctx.restore();
}

/** Render the design into a canvas. Awaits page fonts and the logo image. */
export async function renderCoverCanvas(design: CoverDesign, pixelWidth = A4_WIDTH_PX): Promise<HTMLCanvasElement> {
  const width = Math.round(pixelWidth);
  const height = Math.round(width * A4_RATIO);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser does not support the canvas features needed to draw the cover page.");
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      /* fonts fall back to system faces */
    }
  }
  const logo = design.logo ? await loadLogoImage(design.logo.dataUrl) : null;
  try {
    drawCover(ctx, design, width, height, logo);
  } finally {
    if (logo && "close" in logo && typeof logo.close === "function") logo.close();
  }
  return canvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("The cover page image could not be created. Please try again."));
    }, "image/png");
  });
}

