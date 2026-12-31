/**
 * Pure page layout for the Text to PDF tool.
 *
 * Takes plain text (English, Bangla, or a mix) and breaks it into lines and
 * pages of font runs. Actual font metrics are supplied by the caller
 * (`measure`) so the same layout code is unit-tested with synthetic widths and
 * used in the worker with real pdf-lib fonts.
 *
 * Characters are split into two scripts:
 * - "bengali": Bengali block (U+0980–U+09FF), the danda marks, and ZWJ/ZWNJ,
 *   drawn with the embedded Noto Sans Bengali font.
 * - "latin": characters representable in WinAnsi, drawn with the PDF standard
 *   Helvetica font (so English text stays light and selectable).
 * Anything else is replaced with "?" and reported, so users are warned instead
 * of silently losing text.
 */

export type TextScript = "latin" | "bengali";

export interface TextRun {
  text: string;
  script: TextScript;
}

export type TextPdfPageSize = "a4" | "letter" | "a3";
export type TextPdfOrientation = "portrait" | "landscape";

export interface TextToPdfOptions {
  pageSize: TextPdfPageSize;
  orientation: TextPdfOrientation;
  /** Margin on all sides, in millimetres. */
  marginMm: number;
  /** Font size in points. */
  fontSize: number;
  /** Line height as a multiple of the font size. */
  lineHeight: number;
  pageNumbers: boolean;
  bold: boolean;
}

export interface TextLayoutResult {
  /** pages → lines → runs (top to bottom). An empty line has no runs. */
  pages: TextRun[][][];
  replacedCharacters: string[];
  lineCount: number;
  pageCount: number;
  linesPerPage: number;
  pageWidthPt: number;
  pageHeightPt: number;
  marginPt: number;
  fontSize: number;
  lineHeightPt: number;
}

export type MeasureText = (text: string, script: TextScript, fontSize: number) => number;

export const MAX_TEXT_PDF_PAGES = 400;

export const PDF_PAGE_SIZES_PT: Record<TextPdfPageSize, { width: number; height: number }> = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
  a3: { width: 841.89, height: 1190.55 },
};

export const TEXT_PDF_LIMITS = {
  minMarginMm: 8,
  maxMarginMm: 40,
  minFontSize: 7,
  maxFontSize: 36,
  minLineHeight: 1.05,
  maxLineHeight: 2.4,
};

export function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function pageSizePoints(pageSize: TextPdfPageSize, orientation: TextPdfOrientation): { width: number; height: number } {
  const base = PDF_PAGE_SIZES_PT[pageSize] ?? PDF_PAGE_SIZES_PT.a4;
  return orientation === "landscape" ? { width: base.height, height: base.width } : { width: base.width, height: base.height };
}

/** Windows-1252 characters in 0x80–0x9F, in byte order. */
const WIN_ANSI_SPECIALS = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

function isWinAnsi(codePoint: number): boolean {
  if (codePoint >= 0x20 && codePoint <= 0x7e) return true;
  if (codePoint >= 0xa0 && codePoint <= 0xff) return true;
  if (codePoint >= 0x80 && codePoint <= 0x9f) {
    return WIN_ANSI_SPECIALS.includes(String.fromCharCode(codePoint));
  }
  return false;
}

export function isBengaliCodePoint(codePoint: number): boolean {
  return (
    (codePoint >= 0x0980 && codePoint <= 0x09ff) ||
    codePoint === 0x0964 || // danda used in Bangla
    codePoint === 0x0965 || // double danda
    codePoint === 0x200c || // ZWNJ (joiner control in Bangla conjuncts)
    codePoint === 0x200d // ZWJ
  );
}

export interface SanitizedText {
  text: string;
  replacedCharacters: string[];
}

/** Common typographic characters that have a close WinAnsi equivalent. */
const TRANSLITERATIONS: Record<string, string> = {
  "\u2014": "\u2013", // em dash → en dash (WinAnsi has en dash, not em dash)
  "\u2011": "-", // non-breaking hyphen
  "\u2212": "-", // minus sign
  "\u200b": "", // zero-width space
  "\u2032": "'", // prime
  "\u2033": '"', // double prime
};

/** Normalise newlines/tabs and replace characters that no available font can draw. */
export function sanitizeText(input: string): SanitizedText {
  const normalised = String(input ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "    ")
    .replace(/[\u00a0\u2000-\u200a\u202f\u205f]/g, " ")
    .replace(/\u2028|\u2029/g, "\n");
  const replaced = new Set<string>();
  let output = "";
  for (const character of Array.from(normalised)) {
    if (character === "\n") {
      output += character;
      continue;
    }
    const codePoint = character.codePointAt(0) ?? 0;
    if (codePoint < 0x20 || codePoint === 0x7f) {
      // Drop other control characters.
      continue;
    }
    if (isWinAnsi(codePoint) || isBengaliCodePoint(codePoint)) {
      output += character;
    } else if (TRANSLITERATIONS[character] !== undefined) {
      output += TRANSLITERATIONS[character];
    } else {
      replaced.add(character);
      output += "?";
    }
  }
  return { text: output, replacedCharacters: Array.from(replaced) };
}

interface StyledChar {
  ch: string;
  script: TextScript;
}

function charScript(character: string): TextScript {
  const codePoint = character.codePointAt(0) ?? 0;
  return isBengaliCodePoint(codePoint) ? "bengali" : "latin";
}

function mergeChars(chars: StyledChar[]): TextRun[] {
  const runs: TextRun[] = [];
  for (const item of chars) {
    const last = runs[runs.length - 1];
    if (last && last.script === item.script) last.text += item.ch;
    else runs.push({ text: item.ch, script: item.script });
  }
  return runs;
}

function measureRuns(runs: TextRun[], fontSize: number, measure: MeasureText): number {
  let width = 0;
  for (const run of runs) width += measure(run.text, run.script, fontSize);
  return width;
}

/** Split text into lines that fit maxWidth. Pure except for the supplied measure function. */
export function wrapTextLines(
  sanitizedText: string,
  maxWidth: number,
  fontSize: number,
  measure: MeasureText,
): TextRun[][] {
  const lines: TextRun[][] = [];
  const spaceWidth = measure(" ", "latin", fontSize);

  for (const paragraph of sanitizedText.split("\n")) {
    if (paragraph.trim() === "") {
      lines.push([]);
      continue;
    }
    // Keep the paragraph's own leading indentation (lists, poems, drafts);
    // trim() would otherwise throw it away completely.
    const indentWidth = Math.min(24, paragraph.length - paragraph.trimStart().length);
    const words = paragraph.trim().split(/\s+/);
    let lineChars: StyledChar[] = [];
    let lineWidth = 0;
    let hasWord = false;

    const flush = () => {
      lines.push(mergeChars(lineChars));
      lineChars = [];
      lineWidth = 0;
      hasWord = false;
    };

    if (indentWidth > 0) {
      for (let index = 0; index < indentWidth; index += 1) lineChars.push({ ch: " ", script: "latin" });
      lineWidth = indentWidth * spaceWidth;
    }

    for (const word of words) {
      const wordChars: StyledChar[] = Array.from(word).map((ch) => ({ ch, script: charScript(ch) }));
      if (wordChars.length === 0) continue;
      const wordRuns = mergeChars(wordChars);
      const wordWidth = measureRuns(wordRuns, fontSize, measure);

      if (hasWord) {
        if (lineWidth + spaceWidth + wordWidth <= maxWidth) {
          lineChars.push({ ch: " ", script: "latin" });
          lineChars.push(...wordChars);
          lineWidth += spaceWidth + wordWidth;
          continue;
        }
        flush();
      }

      if (wordWidth <= maxWidth) {
        lineChars.push(...wordChars);
        lineWidth = wordWidth;
        hasWord = true;
        continue;
      }

      // Word is wider than the line: break it by character.
      for (const item of wordChars) {
        const charWidth = measure(item.ch, item.script, fontSize);
        if (lineChars.length > 0 && lineWidth + charWidth > maxWidth) flush();
        lineChars.push(item);
        lineWidth += charWidth;
        hasWord = true;
      }
    }
    if (lineChars.length > 0) flush();
  }

  return lines.length > 0 ? lines : [[]];
}

/** Lay out text into pages for the PDF worker. */
export function layoutTextToPages(text: string, rawOptions: TextToPdfOptions, measure: MeasureText): TextLayoutResult {
  const { text: sanitized, replacedCharacters } = sanitizeText(text);
  const pageSize: TextPdfPageSize =
    rawOptions.pageSize === "letter" || rawOptions.pageSize === "a3" ? rawOptions.pageSize : "a4";
  const orientation: TextPdfOrientation = rawOptions.orientation === "landscape" ? "landscape" : "portrait";
  const marginMm = clampNumber(rawOptions.marginMm, TEXT_PDF_LIMITS.minMarginMm, TEXT_PDF_LIMITS.maxMarginMm, 18);
  const fontSize = clampNumber(rawOptions.fontSize, TEXT_PDF_LIMITS.minFontSize, TEXT_PDF_LIMITS.maxFontSize, 11);
  const lineHeight = clampNumber(rawOptions.lineHeight, TEXT_PDF_LIMITS.minLineHeight, TEXT_PDF_LIMITS.maxLineHeight, 1.5);
  const dimensions = pageSizePoints(pageSize, orientation);
  const marginPt = marginMm * (72 / 25.4);
  const lineHeightPt = fontSize * lineHeight;
  const footerReservePt = rawOptions.pageNumbers ? Math.max(16, fontSize * 1.3) : 0;
  const usableHeight = Math.max(lineHeightPt, dimensions.height - marginPt * 2 - footerReservePt);
  const linesPerPage = Math.max(1, Math.floor(usableHeight / lineHeightPt));
  const maxWidth = Math.max(48, dimensions.width - marginPt * 2);

  const lines = wrapTextLines(sanitized, maxWidth, fontSize, measure);
  const pages: TextRun[][][] = [];
  for (let index = 0; index < lines.length; index += linesPerPage) {
    pages.push(lines.slice(index, index + linesPerPage));
  }

  return {
    pages,
    replacedCharacters,
    lineCount: lines.length,
    pageCount: pages.length,
    linesPerPage,
    pageWidthPt: dimensions.width,
    pageHeightPt: dimensions.height,
    marginPt,
    fontSize,
    lineHeightPt,
  };
}
