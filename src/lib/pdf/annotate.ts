/**
 * Pure helpers for PDF annotations (watermarks, page numbers and stamps).
 *
 * Annotation text is drawn with the PDF built-in Helvetica font, which covers
 * English / Latin characters but not Bangla. These helpers detect unsupported
 * characters before anything is sent to the worker so users get a clear message
 * instead of a generic encoding failure.
 */
import { parsePageRanges } from "./pages";

/** Extra glyphs from the standard WinAnsi encoding used by PDF Helvetica. */
const WIN_ANSI_EXTRAS = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

export function isStandardFontSafe(text: string): boolean {
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 0x09 || code === 0x0a || code === 0x0d) continue;
    if (code >= 0x20 && code <= 0x7e) continue;
    if (code >= 0xa0 && code <= 0xff) continue;
    if (WIN_ANSI_EXTRAS.has(char)) continue;
    return false;
  }
  return true;
}

/** Unique characters in `text` that the built-in PDF font cannot draw. */
export function findUnsupportedCharacters(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 0x09 || code === 0x0a || code === 0x0d) continue;
    if (code >= 0x20 && code <= 0x7e) continue;
    if (code >= 0xa0 && code <= 0xff) continue;
    if (WIN_ANSI_EXTRAS.has(char)) continue;
    if (!seen.has(char)) {
      seen.add(char);
      found.push(char);
    }
  }
  return found;
}

export interface AnnotationPageSelection {
  /** "all" or 1-based page numbers. */
  pages: "all" | number[];
  error: string | null;
}

/** Parse "all" (or empty) / "1-3, 5" for watermarks and page numbers. */
export function parseAnnotationPages(input: string, pageCount: number): AnnotationPageSelection {
  const text = input.trim();
  if (!text || /^all$/i.test(text)) return { pages: "all", error: null };
  const parsed = parsePageRanges(text, pageCount);
  if (parsed.error) return { pages: [], error: parsed.error };
  return { pages: parsed.pages, error: null };
}

/** Sanitise a single-line annotation label (collapse whitespace, trim, limit length). */
export function cleanAnnotationText(text: string, maxLength = 200): string {
  return text.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export const ANNOTATION_LIMITS = {
  MAX_TEXT_LENGTH: 200,
  MAX_STAMP_TEXT_LENGTH: 500,
  MAX_STAMPS: 60,
  MAX_IMAGE_BYTES: 5 * 1024 * 1024,
  MIN_FONT_SIZE: 6,
  MAX_FONT_SIZE: 360,
} as const;
