import { describe, expect, it } from "vitest";
import { CITATION_STYLES, formatCitation, parseAuthors, type CitationInput } from "./citation";

const book: CitationInput = {
  authors: "Kamal, A. B.; Rahman, S.",
  title: "Physics Laboratory Manual",
  year: "2024",
  sourceType: "book",
  publisher: "Dhaka University Press",
};

const journal: CitationInput = {
  authors: "Uddin, M. K.",
  title: "Solar drying of rice",
  year: "2023",
  sourceType: "journal",
  container: "Bangladesh Journal of Engineering",
  volume: "12",
  issue: "3",
  pages: "45-58",
};

const website: CitationInput = {
  authors: "Hossain, T.",
  title: "How to write a lab report",
  year: "2025",
  sourceType: "website",
  container: "Study Skills Blog",
  url: "https://example.com/lab-report",
  accessed: "30 December 2026",
};

describe("parseAuthors", () => {
  it("splits authors on semicolons and newlines", () => {
    expect(parseAuthors("Kamal, A. B.; Rahman, S.")).toEqual([
      { family: "Kamal", given: "A. B." },
      { family: "Rahman", given: "S." },
    ]);
    expect(parseAuthors("Plato")).toEqual([{ family: "Plato", given: "" }]);
    expect(parseAuthors("  ")).toEqual([]);
  });
});

describe("formatCitation", () => {
  it("formats a book in APA 7", () => {
    expect(formatCitation(book, "apa")).toBe(
      "Kamal, A. B., & Rahman, S. (2024). Physics Laboratory Manual. Dhaka University Press.",
    );
  });

  it("formats a book in MLA, IEEE, Harvard and Chicago", () => {
    expect(formatCitation(book, "mla")).toBe(
      "Kamal, A. B., and S. Rahman. Physics Laboratory Manual. Dhaka University Press. 2024.",
    );
    expect(formatCitation(book, "ieee")).toBe("A. B. Kamal and S. Rahman, Physics Laboratory Manual, Dhaka University Press, 2024.");
    expect(formatCitation(book, "harvard")).toBe(
      "Kamal, A. B., & Rahman, S. (2024) Physics Laboratory Manual. Dhaka University Press.",
    );
    expect(formatCitation(book, "chicago")).toBe(
      "Kamal, A. B., and S. Rahman. 2024. Physics Laboratory Manual. Dhaka University Press.",
    );
  });

  it("formats a journal article in APA and IEEE", () => {
    expect(formatCitation(journal, "apa")).toBe(
      "Uddin, M. K. (2023). Solar drying of rice. Bangladesh Journal of Engineering, 12(3), 45-58.",
    );
    expect(formatCitation(journal, "ieee")).toBe(
      "M. K. Uddin, \"Solar drying of rice,\" Bangladesh Journal of Engineering, vol. 12, no. 3, pp. 45-58, 2023.",
    );
  });

  it("formats a website with a URL and access date in APA", () => {
    expect(formatCitation(website, "apa")).toBe(
      "Hossain, T. (2025). How to write a lab report. Study Skills Blog. Retrieved 30 December 2026, from https://example.com/lab-report.",
    );
    expect(formatCitation(website, "mla")).toBe(
      "Hossain, T. How to write a lab report. Study Skills Blog. 2025. https://example.com/lab-report. Accessed 30 December 2026.",
    );
  });

  it("falls back gracefully when parts are missing", () => {
    expect(formatCitation({ authors: "", title: "Anonymous notes", year: "", sourceType: "book" }, "apa")).toBe(
      "(n.d.). Anonymous notes.",
    );
  });

  it("lists the five supported styles", () => {
    expect(CITATION_STYLES.map((style) => style.id)).toEqual(["apa", "mla", "ieee", "harvard", "chicago"]);
  });
});
