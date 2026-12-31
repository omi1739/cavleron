/**
 * Page-range helpers shared by PDF split, PDF to image, PDF page manager and
 * annotation tools. Everything is pure so it can be unit-tested.
 */

export interface ParsedRanges {
  /** 1-based page numbers in the order they were written, duplicates removed. */
  pages: number[];
  error: string | null;
}

/**
 * Parse text such as "1-3, 5, 8-10" into 1-based page numbers.
 * Accepts commas, semicolons, spaces, en/em dashes and open ranges ("3-" means
 * page 3 to the last page; "-4" means 1 to 4).
 */
export function parsePageRanges(input: string, pageCount: number): ParsedRanges {
  const text = input.trim();
  if (!text) return { pages: [], error: "Enter page numbers or ranges, for example 1-3, 5." };
  if (pageCount < 1) return { pages: [], error: "This document has no pages." };

  const seen = new Set<number>();
  const pages: number[] = [];
  const tokens = text
    .replace(/[\u2013\u2014]/g, "-")
    .split(/[\s,;]+/)
    .filter(Boolean);

  for (const token of tokens) {
    const match = /^(\d*)(?:-(\d*))?$/.exec(token);
    if (!match || (!match[1] && !match[2])) {
      return { pages: [], error: `“${token}” is not a page number or range. Use numbers like 1-3, 5.` };
    }
    const hasRange = token.includes("-");
    if (!hasRange && !match[1]) {
      return { pages: [], error: `“${token}” is not a page number or range.` };
    }
    if (hasRange && !match[1] && !match[2]) {
      return { pages: [], error: `“${token}” is missing both page numbers.` };
    }

    let start: number;
    let end: number;
    if (!hasRange) {
      start = Number(match[1]);
      end = start;
    } else {
      start = match[1] ? Number(match[1]) : 1;
      end = match[2] ? Number(match[2]) : pageCount;
    }

    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end > pageCount) {
      return {
        pages: [],
        error: `Pages must be between 1 and ${pageCount}. Check “${token}”.`,
      };
    }
    if (start > end) {
      return { pages: [], error: `“${token}” counts backwards. Write the smaller page first, like ${end}-${start}.` };
    }
    for (let page = start; page <= end; page += 1) {
      if (!seen.has(page)) {
        seen.add(page);
        pages.push(page);
      }
    }
  }

  if (pages.length === 0) return { pages: [], error: "Enter at least one page number." };
  return { pages, error: null };
}

/** Compact "1-3, 5" style summary of a list of 1-based pages (sorted copy, duplicates removed). */
export function formatPageRanges(pages: number[]): string {
  const sorted = Array.from(new Set(pages)).sort((a, b) => a - b);
  if (sorted.length === 0) return "";
  const parts: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i <= sorted.length; i += 1) {
    const current = sorted[i];
    if (current === prev + 1) {
      prev = current;
      continue;
    }
    parts.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = current;
    prev = current;
  }
  return parts.join(", ");
}

/**
 * Split pages into consecutive chunks of `size` (for "every N pages" and
 * "one file per page" exports). Returns 1-based page groups.
 */
export function chunkPages(pages: number[], size: number): number[][] {
  const step = Math.max(1, Math.floor(size));
  const groups: number[][] = [];
  for (let i = 0; i < pages.length; i += step) {
    groups.push(pages.slice(i, i + step));
  }
  return groups;
}

/** Turn "1-3, 5-7" into separate ranges (not expanded), preserving order. */
export function parseRangeGroups(input: string, pageCount: number): { groups: number[][]; error: string | null } {
  const text = input.trim();
  if (!text) return { groups: [], error: "Enter page ranges, for example 1-3, 4-6." };
  const groups: number[][] = [];
  const tokens = text
    .replace(/[\u2013\u2014]/g, "-")
    .split(/[\s,;]+/)
    .filter(Boolean);
  for (const token of tokens) {
    const parsed = parsePageRanges(token, pageCount);
    if (parsed.error) return { groups: [], error: parsed.error };
    groups.push(parsed.pages);
  }
  if (groups.length === 0) return { groups: [], error: "Enter at least one range." };
  return { groups, error: null };
}
