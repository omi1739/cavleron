/**
 * Writing utility helpers: word/character/sentence/paragraph counts and text
 * case conversion. Word detection understands Latin and Bangla letters.
 */

export interface TextStats {
  characters: number;
  charactersNoSpaces: number;
  words: number;
  sentences: number;
  paragraphs: number;
  lines: number;
  /** Approximate silent reading time in minutes (≈ 200 words per minute). */
  readingMinutes: number;
}

const WORD_PATTERN = /[\p{L}\p{N}\p{M}]+(?:['’\-][\p{L}\p{N}\p{M}]+)*/gu;
const SENTENCE_SPLIT = /[.!?…।]+(?:\s|$)+/u;

export function countText(text: string): TextStats {
  // Count code points, not UTF-16 units, so an emoji or other astral
  // character counts as one character (the way editors count them).
  const characters = Array.from(text).length;
  const charactersNoSpaces = Array.from(text.replace(/\s/g, "")).length;
  const words = (text.match(WORD_PATTERN) ?? []).length;

  const sentences = text
    .split(SENTENCE_SPLIT)
    .map((part) => part.trim())
    .filter((part) => part.length > 0).length;

  const paragraphs = text
    .split(/\n\s*\n+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0).length;

  const lines = text.length === 0 ? 0 : text.split(/\r?\n/).length;
  const readingMinutes = words / 200;

  return {
    characters,
    charactersNoSpaces,
    words,
    sentences: text.trim().length === 0 ? 0 : sentences,
    paragraphs,
    lines,
    readingMinutes,
  };
}

export type CaseStyle = "upper" | "lower" | "title" | "sentence" | "capitalize" | "toggle" | "alternating";

export const CASE_OPTIONS: Array<{ id: CaseStyle; label: string; hint: string }> = [
  { id: "upper", label: "UPPERCASE", hint: "Every letter in capitals." },
  { id: "lower", label: "lowercase", hint: "Every letter in small letters." },
  { id: "title", label: "Title Case", hint: "Capitalises each word, keeping smaller words short." },
  { id: "sentence", label: "Sentence case", hint: "Capitalises the first letter of each sentence." },
  { id: "capitalize", label: "Capitalize Each Word", hint: "Capitalises every word, including “of”, “and” and “the”." },
  { id: "toggle", label: "tOGGLE cASE", hint: "Swaps the case of every letter." },
  { id: "alternating", label: "aLtErNaTiNg", hint: "Alternates upper and lower case letters." },
];

const SMALL_TITLE_WORDS = new Set([
  "a", "an", "and", "as", "at", "but", "by", "for", "in", "nor", "of", "on", "or", "per", "the", "to", "v", "via", "vs",
]);

function splitTokens(text: string): string[] {
  // Keep whitespace and punctuation attached so the surrounding text is untouched.
  return text.split(/(\s+)/);
}

function upperFirstLetter(word: string): string {
  const lower = word.toLocaleLowerCase("en");
  const characters = Array.from(lower);
  for (let index = 0; index < characters.length; index += 1) {
    if (/\p{L}/u.test(characters[index])) {
      characters[index] = characters[index].toLocaleUpperCase("en");
      break;
    }
  }
  return characters.join("");
}

function isSmallTitleWord(word: string): boolean {
  const letters = word.toLocaleLowerCase("en").replace(/[^\p{L}]/gu, "");
  return SMALL_TITLE_WORDS.has(letters);
}

/**
 * Case conversion that never changes the number of characters.
 *
 * A fixed English locale keeps the result identical on Turkish/Azerbaijani
 * system locales (where "I" uppercases to "İ"), and mappings that would grow
 * the text (ß → SS) are skipped so toggling twice returns the original.
 */
function swapCase(character: string): string {
  const upper = character.toLocaleUpperCase("en");
  const lower = character.toLocaleLowerCase("en");
  if (upper.length !== character.length || lower.length !== character.length) return character;
  return character === upper ? lower : upper;
}

export function convertCase(text: string, style: CaseStyle): string {
  if (!text) return text;
  switch (style) {
    case "upper":
      return text.toLocaleUpperCase("en");
    case "lower":
      return text.toLocaleLowerCase("en");
    case "toggle":
      return Array.from(text, swapCase).join("");
    case "alternating": {
      let letterIndex = 0;
      return Array.from(text, (character) => {
        if (!/\p{L}/u.test(character)) return character;
        const result = letterIndex % 2 === 0 ? character.toLocaleLowerCase("en") : character.toLocaleUpperCase("en");
        letterIndex += 1;
        return result.length === character.length ? result : character;
      }).join("");
    }
    case "capitalize":
      return splitTokens(text)
        .map((token) => (/\s+/.test(token) ? token : upperFirstLetter(token)))
        .join("");
    case "title": {
      let firstWordSeen = false;
      return splitTokens(text)
        .map((token) => {
          if (/\s+/.test(token)) return token;
          const hasLetters = /\p{L}/u.test(token);
          const keepSmall = firstWordSeen && isSmallTitleWord(token);
          if (hasLetters) firstWordSeen = true;
          return keepSmall ? token.toLocaleLowerCase("en") : upperFirstLetter(token);
        })
        .join("");
    }
    case "sentence": {
      let startOfSentence = true;
      return splitTokens(text)
        .map((token) => {
          if (/\s+/.test(token)) return token;
          const startsSentence = startOfSentence;
          if (startsSentence && /\p{L}/u.test(token)) startOfSentence = false;
          const endsSentence = /[.!?…।]["'”’)\]]*$/.test(token);
          if (endsSentence) startOfSentence = true;
          return startsSentence ? upperFirstLetter(token) : token.toLocaleLowerCase("en");
        })
        .join("");
    }
    default:
      return text;
  }
}

/** Estimate reading time in a short human phrase, e.g. "2 min 15 sec". */
export function formatReadingTime(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0 sec";
  const totalSeconds = Math.round(minutes * 60);
  if (totalSeconds < 60) return `${totalSeconds} sec`;
  const wholeMinutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds === 0 ? `${wholeMinutes} min` : `${wholeMinutes} min ${seconds} sec`;
}
