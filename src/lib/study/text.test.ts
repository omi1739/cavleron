import { describe, expect, it } from "vitest";
import { countText, convertCase, formatReadingTime } from "./text";

describe("countText", () => {
  it("counts words, sentences, paragraphs and lines", () => {
    const text = "First sentence here. Second sentence! Third?\n\nNew paragraph line.\nAnother line.";
    const stats = countText(text);
    expect(stats.words).toBe(11);
    expect(stats.sentences).toBe(5);
    expect(stats.paragraphs).toBe(2);
    expect(stats.lines).toBe(4);
    expect(stats.characters).toBe(text.length);
    expect(stats.charactersNoSpaces).toBe(text.replace(/\s/g, "").length);
  });

  it("counts Bangla words and sentences", () => {
    const stats = countText("আমি বাংলায় গান গাই। তুমি কি গাইবে?");
    expect(stats.words).toBe(7);
    expect(stats.sentences).toBe(2);
  });

  it("handles empty and whitespace-only text", () => {
    expect(countText("")).toMatchObject({ words: 0, sentences: 0, paragraphs: 0, lines: 0 });
    expect(countText("   \n\n  ")).toMatchObject({ words: 0, sentences: 0, paragraphs: 0 });
  });

  it("estimates reading time at about 200 words per minute", () => {
    const stats = countText(Array.from({ length: 400 }, () => "word").join(" "));
    expect(stats.readingMinutes).toBeCloseTo(2, 6);
  });

  it("treats hyphenated and apostrophised words as one word", () => {
    expect(countText("state-of-the-art student's notes").words).toBe(3);
  });
});

describe("convertCase", () => {
  it("converts to upper and lower case", () => {
    expect(convertCase("Hello World", "upper")).toBe("HELLO WORLD");
    expect(convertCase("Hello World", "lower")).toBe("hello world");
  });

  it("ties break into title case while preserving punctuation", () => {
    expect(convertCase("the quick brown fox jumps over the lazy dog", "title")).toBe(
      "The Quick Brown Fox Jumps Over the Lazy Dog",
    );
    expect(convertCase("", "title")).toBe("");
  });

  it("capitalizes each word", () => {
    expect(convertCase("the rise of AI", "capitalize")).toBe("The Rise Of Ai");
  });

  it("applies sentence case after . ! ? and the Bangla dari", () => {
    expect(convertCase("first LINE. second LINE! third one? done", "sentence")).toBe(
      "First line. Second line! Third one? Done",
    );
    expect(convertCase("বাংলা। ENGLISH line does not split", "sentence")).toBe("বাংলা। English line does not split");
  });

  it("toggles and alternates letters without touching spaces or digits", () => {
    expect(convertCase("Hello 2020", "toggle")).toBe("hELLO 2020");
    expect(convertCase("abcd", "alternating")).toBe("aBcD");
    expect(convertCase("ab cd", "alternating")).toBe("aB cD");
  });
});

describe("formatReadingTime", () => {
  it("formats minutes and seconds", () => {
    expect(formatReadingTime(0)).toBe("0 sec");
    expect(formatReadingTime(0.5)).toBe("30 sec");
    expect(formatReadingTime(2.25)).toBe("2 min 15 sec");
    expect(formatReadingTime(3)).toBe("3 min");
    expect(formatReadingTime(Number.NaN)).toBe("0 sec");
  });
});
