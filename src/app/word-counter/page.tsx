import type { Metadata } from "next";
import { WordCounterTool } from "@/components/tool/word-counter-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Word Counter — Count Words, Characters, Sentences & Paragraphs",
  description:
    "Count words, characters (with and without spaces), sentences, paragraphs and reading time as you type — in English and Bangla. Free and completely private.",
  path: "/word-counter/",
  keywords: ["word counter", "character counter", "word count online", "bangla word counter"],
});

const steps = [
  {
    title: "Type or paste your text",
    body: "The counts update instantly. Bangla words are counted with their matras, and the Bangla dari (।) ends a sentence just like a full stop.",
  },
  {
    title: "Read the statistics",
    body: "Words, characters, characters without spaces, sentences, paragraphs, lines and an estimated reading time are shown side by side.",
  },
  {
    title: "Copy or clear",
    body: "Use Copy text to put the same text on your clipboard, or Clear to start again. Nothing is saved or uploaded.",
  },
];

const faqs = [
  {
    question: "How are words counted?",
    answer:
      "A word is a run of letters and numbers, so “state-of-the-art” and “student's” each count once. Bangla vowel signs stay part of the word, so “বাংলায়” is one word.",
  },
  {
    question: "How is reading time estimated?",
    answer: "Words divided by 200 words per minute — a common average for silent reading. Your own speed may differ.",
  },
  {
    question: "Do word limits include spaces?",
    answer:
      "Some forms count characters with spaces and some without, so the counter shows both numbers together with the word count.",
  },
];

export default function WordCounterPage() {
  return (
    <ToolPage slug="word-counter" steps={steps} faqs={faqs} wide>
      <WordCounterTool />
    </ToolPage>
  );
}
