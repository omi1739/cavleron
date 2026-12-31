/**
 * QR code helpers built on qrcode-generator (MIT).
 *
 * Everything runs locally: text is encoded to a module matrix in memory and
 * drawn either onto a canvas or into a hand-built SVG. Nothing is sent to any
 * QR service.
 */
import qrcode from "qrcode-generator";

export type QrEcc = "L" | "M" | "Q" | "H";

export interface QrMatrix {
  /** Number of modules per side (excluding the quiet zone). */
  size: number;
  modules: boolean[][];
}

export interface QrStyle {
  color: string;
  /** null keeps the background transparent in PNG/SVG output. */
  background: string | null;
  /** Quiet zone as a share of the total image size (0 – 0.25). */
  margin: number;
}

let utf8Installed = false;
function ensureUtf8(): void {
  if (utf8Installed) return;
  const factory = qrcode as unknown as {
    stringToBytes: (text: string) => number[];
    stringToBytesFuncs?: Record<string, (text: string) => number[]>;
  };
  // The ESM build we import has no `stringToBytesFuncs` map, and its built-in
  // encoder keeps only the low byte of every UTF-16 code unit — which corrupts
  // Bangla (and any other non-Latin-1 text). Byte mode reads this hook while
  // encoding, so install a real UTF-8 encoder before building a matrix.
  const utf8 = factory.stringToBytesFuncs?.["UTF-8"];
  factory.stringToBytes = utf8 ?? ((text) => Array.from(new TextEncoder().encode(text)));
  utf8Installed = true;
}

/** Encode text into a QR module matrix. Throws a friendly Error when too long. */
export function buildQrMatrix(value: string, ecc: QrEcc = "M"): QrMatrix {
  if (!value) throw new Error("Enter some text or a link to encode.");
  if (value.length > 4000) throw new Error("This text is too long for a QR code. Shorten it and try again.");
  ensureUtf8();
  try {
    const qr = qrcode(0, ecc);
    qr.addData(value, "Byte");
    qr.make();
    const count = qr.getModuleCount();
    const modules: boolean[][] = [];
    for (let row = 0; row < count; row += 1) {
      const line: boolean[] = [];
      for (let col = 0; col < count; col += 1) line.push(qr.isDark(row, col));
      modules.push(line);
    }
    return { size: count, modules };
  } catch {
    throw new Error("This text is too long for a QR code at the chosen error-correction level. Shorten it or lower the correction level.");
  }
}

function clampMargin(margin: number): number {
  if (!Number.isFinite(margin)) return 0.08;
  return Math.max(0, Math.min(0.25, margin));
}

/** Draw a QR matrix into a square rectangle on a 2D canvas context. */
export function drawQrMatrix(
  ctx: CanvasRenderingContext2D,
  matrix: QrMatrix,
  x: number,
  y: number,
  size: number,
  style: QrStyle,
): void {
  const margin = clampMargin(style.margin);
  if (style.background) {
    ctx.save();
    ctx.fillStyle = style.background;
    ctx.fillRect(x, y, size, size);
    ctx.restore();
  }
  const quiet = size * margin;
  const inner = size - quiet * 2;
  if (inner <= 0) return;
  const cell = inner / matrix.size;
  ctx.save();
  ctx.fillStyle = style.color;
  for (let row = 0; row < matrix.size; row += 1) {
    const line = matrix.modules[row];
    for (let col = 0; col < matrix.size; col += 1) {
      if (line[col]) {
        // Slight overlap hides sub-pixel seams on fractional cell sizes.
        ctx.fillRect(x + quiet + col * cell, y + quiet + row * cell, cell + 0.35, cell + 0.35);
      }
    }
  }
  ctx.restore();
}

export interface QrSvgOptions extends QrStyle {
  /** Output pixel size (the SVG scales cleanly to any size). */
  pixelSize: number;
  /** Accessible label for the SVG. */
  title?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Build a crisp, dependency-free SVG for a QR matrix using one path. */
export function qrToSvg(matrix: QrMatrix, options: QrSvgOptions): string {
  const size = Math.max(32, Math.round(options.pixelSize));
  const margin = clampMargin(options.margin);
  const quiet = size * margin;
  const inner = size - quiet * 2;
  const cell = inner / matrix.size;
  const segments: string[] = [];
  for (let row = 0; row < matrix.size; row += 1) {
    const line = matrix.modules[row];
    let col = 0;
    while (col < matrix.size) {
      if (!line[col]) {
        col += 1;
        continue;
      }
      const start = col;
      while (col < matrix.size && line[col]) col += 1;
      const width = (col - start) * cell;
      const px = (quiet + start * cell).toFixed(2);
      const py = (quiet + row * cell).toFixed(2);
      segments.push(`M${px} ${py}h${width.toFixed(2)}v${cell.toFixed(2)}h-${width.toFixed(2)}z`);
    }
  }
  const background = options.background
    ? `<rect width="${size}" height="${size}" fill="${escapeXml(options.background)}"/>`
    : "";
  const title = options.title ? `<title>${escapeXml(options.title)}</title>` : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="QR code">` +
    `${title}${background}<path fill="${escapeXml(options.color)}" d="${segments.join("")}"/></svg>`
  );
}
