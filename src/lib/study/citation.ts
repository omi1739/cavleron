/**
 * Citation and reference formatters.
 *
 * Supports the styles listed in `CITATION_STYLES` and produces plain text the
 * user can review and edit before copying. Authors are entered as
 * "Family, Given" pairs separated by semicolons.
 */

export type CitationStyle = "apa" | "mla" | "ieee" | "harvard" | "chicago";
export type CitationSourceType = "book" | "journal" | "website";

export const CITATION_STYLES: Array<{ id: CitationStyle; label: string; note: string }> = [
  { id: "apa", label: "APA 7", note: "Author, A. A. (Year). Title. Publisher." },
  { id: "mla", label: "MLA 9", note: "Author. Title. Publisher, Year." },
  { id: "ieee", label: "IEEE", note: "A. A. Author, Title. Publisher, Year." },
  { id: "harvard", label: "Harvard", note: "Author (Year) Title. Publisher." },
  { id: "chicago", label: "Chicago (author-date)", note: "Author. Year. Title. Publisher." },
];

export interface CitationInput {
  authors: string;
  title: string;
  year: string;
  sourceType: CitationSourceType;
  /** Journal name for articles or website name for web pages. */
  container?: string;
  publisher?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  url?: string;
  /** Date the page was last accessed, e.g. "30 December 2026". */
  accessed?: string;
}

export interface ParsedAuthor {
  family: string;
  given: string;
}

export function parseAuthors(authors: string): ParsedAuthor[] {
  return authors
    .split(/[;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((entry) => {
      const comma = entry.indexOf(",");
      if (comma === -1) return { family: entry, given: "" };
      return { family: entry.slice(0, comma).trim(), given: entry.slice(comma + 1).trim() };
    });
}

function initialsOf(given: string): string {
  return given
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.replace(/[^\p{L}]/gu, ""))
    .filter(Boolean)
    .map((part) => `${Array.from(part)[0].toLocaleUpperCase()}.`)
    .join(" ");
}

/** "Kamal, A. B." style with initials (APA / Harvard). */
function apaAuthor(author: ParsedAuthor): string {
  const initials = initialsOf(author.given);
  return initials ? `${author.family}, ${initials}` : author.family;
}

/** "A. B. Kamal" style (IEEE). */
function ieeeAuthor(author: ParsedAuthor): string {
  const initials = initialsOf(author.given);
  return initials ? `${initials} ${author.family}` : author.family;
}

/** First author in "Kamal, A. B." style, rest as initials (MLA / Chicago). */
function fullFirstAuthor(author: ParsedAuthor): string {
  return author.given ? `${author.family}, ${author.given}` : author.family;
}

function joinApa(authors: ParsedAuthor[]): string {
  if (authors.length === 0) return "";
  if (authors.length === 1) return apaAuthor(authors[0]);
  if (authors.length === 2) return `${apaAuthor(authors[0])}, & ${apaAuthor(authors[1])}`;
  return `${authors.slice(0, -1).map(apaAuthor).join(", ")}, & ${apaAuthor(authors[authors.length - 1])}`;
}

function joinIeee(authors: ParsedAuthor[]): string {
  if (authors.length === 0) return "";
  if (authors.length === 1) return ieeeAuthor(authors[0]);
  if (authors.length === 2) return `${ieeeAuthor(authors[0])} and ${ieeeAuthor(authors[1])}`;
  return `${authors.slice(0, -1).map(ieeeAuthor).join(", ")}, and ${ieeeAuthor(authors[authors.length - 1])}`;
}

function joinMla(authors: ParsedAuthor[]): string {
  if (authors.length === 0) return "";
  if (authors.length === 1) return fullFirstAuthor(authors[0]);
  if (authors.length === 2) return `${fullFirstAuthor(authors[0])}, and ${ieeeAuthor(authors[1])}`;
  return `${fullFirstAuthor(authors[0])}, et al.`;
}

function joinChicago(authors: ParsedAuthor[]): string {
  if (authors.length === 0) return "";
  if (authors.length === 1) return fullFirstAuthor(authors[0]);
  const rest = authors.slice(1).map((author) => `${author.given} ${author.family}`.trim());
  return `${fullFirstAuthor(authors[0])}, and ${rest.join(", ")}`;
}

function ensurePeriod(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function journalDetail(prefix: string, input: CitationInput, style: "apa" | "mla" | "ieee"): string {
  const journal = (input.container ?? "").trim();
  const volume = (input.volume ?? "").trim();
  const issue = (input.issue ?? "").trim();
  const pages = (input.pages ?? "").trim();
  const year = (input.year ?? "").trim();

  if (style === "apa") {
    const volumePart = volume ? `${volume}${issue ? `(${issue})` : ""}` : issue ? `(${issue})` : "";
    const body = [journal, volumePart, pages].filter(Boolean).join(", ");
    const line = [prefix, body].filter(Boolean).join(", ");
    // Nothing was filled in yet — never emit a lone "."
    return line ? `${line}.` : "";
  }
  if (style === "mla") {
    // MLA 9: "Journal Name, vol. 12, no. 3, 2023, pp. 45-58."
    const segments = [
      journal,
      volume && `vol. ${volume}`,
      issue && `no. ${issue}`,
      year,
      pages && `pp. ${pages}`,
    ].filter(Boolean) as string[];
    const body = segments.join(", ");
    const line = [prefix, body].filter(Boolean).join(" ");
    return line ? `${line}.` : "";
  }
  // IEEE: "Journal, vol. 12, no. 3, pp. 45-58, 2023"
  const segments = [
    journal && `${journal},`,
    volume && `vol. ${volume},`,
    issue && `no. ${issue},`,
    pages && `pp. ${pages},`,
    year,
  ].filter(Boolean) as string[];
  const line = [prefix, ...segments].filter(Boolean).join(" ");
  return line.replace(/,\s*$/, "");
}

/** Format one reference in the chosen style. Always returns a single plain-text line. */
export function formatCitation(input: CitationInput, style: CitationStyle): string {
  const authors = parseAuthors(input.authors);
  const year = input.year.trim();
  const title = ensurePeriod(input.title);
  const container = (input.container ?? "").trim();
  const publisher = ((input.publisher ?? "").trim() || (input.sourceType === "book" ? container : "")).trim();
  const url = (input.url ?? "").trim();
  const accessed = (input.accessed ?? "").trim();

  const clean = (text: string) => text.replace(/\s+/g, " ").replace(/\s+([.,;])/g, "$1").trim();

  if (style === "apa") {
    const lead = `${joinApa(authors)}${authors.length ? " " : ""}(${year || "n.d."}).`;
    if (input.sourceType === "journal") {
      const detail = journalDetail("", input, "apa");
      return clean([lead, title, detail, url].filter(Boolean).join(" "));
    }
    const source = input.sourceType === "website" ? (container ? `${ensurePeriod(container)}` : "") : publisher ? ensurePeriod(publisher) : "";
    const link = accessed ? `Retrieved ${accessed}, from ${url || "the web"}.` : url ? url : "";
    return clean([lead, title, source, link].filter(Boolean).join(" "));
  }

  if (style === "mla") {
    const mlaAuthors = joinMla(authors);
    const authorPart = mlaAuthors ? (mlaAuthors.endsWith(".") ? mlaAuthors : `${mlaAuthors}.`) : "";
    if (input.sourceType === "journal") {
      return clean([authorPart, title, journalDetail("", input, "mla"), url].filter(Boolean).join(" "));
    }
    const source = input.sourceType === "website" ? container : publisher;
    const parts = [authorPart, title, source ? ensurePeriod(source) : "", year ? `${year}.` : ""];
    let result = clean(parts.filter(Boolean).join(" "));
    if (url) result = `${result} ${url}.`;
    if (accessed) result = `${result} Accessed ${accessed}.`;
    return clean(result);
  }

  if (style === "ieee") {
    const authorPart = joinIeee(authors) ? `${joinIeee(authors)}, ` : "";
    if (input.sourceType === "journal") {
      return clean(
        `${authorPart}"${ensurePeriod(input.title).replace(/\.$/, "")}," ${journalDetail("", input, "ieee")}.${url ? ` doi: ${url}` : ""}`,
      );
    }
    const source = input.sourceType === "website" ? container : publisher;
    const tail = [source, year].filter(Boolean).join(", ");
    const result = `${authorPart}${title.replace(/\.$/, "")}${tail ? `, ${tail}` : ""}.`;
    return clean(url ? `${result} [Online]. Available: ${url}${accessed ? ` (Accessed ${accessed})` : ""}` : result);
  }

  if (style === "harvard") {
    const authorPart = joinApa(authors) ? `${joinApa(authors)} ` : "";
    const yearPart = year ? `(${year}) ` : "";
    // For a journal the container is already inside journalDetail, so it must
    // not be printed a second time as the "source".
    const source = input.sourceType === "journal" ? "" : publisher;
    const parts = [`${authorPart}${yearPart}${title}`, source ? ensurePeriod(source) : ""];
    if (input.sourceType === "journal") parts.push(journalDetail("", input, "apa"));
    if (url) parts.push(`Available at: ${url}${accessed ? ` (Accessed ${accessed})` : ""}.`);
    return clean(parts.filter(Boolean).join(" "));
  }

  // Chicago (author-date)
  const chicagoAuthors = joinChicago(authors);
  // Initials already end in a period ("Kamal, A. B."), so never double it.
  const authorPart = chicagoAuthors ? `${ensurePeriod(chicagoAuthors)} ` : "";
  const yearPart = year ? `${year}. ` : "";
  const source = input.sourceType === "journal" ? "" : publisher;
  const parts = [`${authorPart}${yearPart}${title}`, source ? ensurePeriod(source) : ""];
  if (input.sourceType === "journal") parts.push(journalDetail("", input, "apa"));
  if (url) parts.push(url + (accessed ? ` (accessed ${accessed}).` : "."));
  return clean(parts.filter(Boolean).join(" "));
}
