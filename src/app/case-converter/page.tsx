import type { Metadata } from "next";
import { CaseConverterTool } from "@/components/tool/case-converter-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Text Case Converter — UPPERCASE, lowercase, Title Case & More",
  description:
    "Switch text between UPPERCASE, lowercase, Title Case, Sentence case, Capitalize Each Word, tOGGLE cASE and alternating case. Free and processed in your browser.",
  path: "/case-converter/",
  keywords: ["case converter", "uppercase to lowercase", "title case converter", "sentence case tool"],
});

const steps = [
  {
    title: "Choose a style",
    body: "Pick one of the seven styles — the hint under the buttons explains what each one does.",
  },
  {
    title: "Paste your text",
    body: "Type or paste into the Original text box. The converted text appears next to it as you type, keeping your punctuation and line breaks.",
  },
  {
    title: "Copy the result",
    body: "Press Copy converted text to use it anywhere. Everything happens in your browser — nothing is uploaded.",
  },
];

const faqs = [
  {
    question: "What is the difference between Title Case and Capitalize Each Word?",
    answer:
      "Title Case keeps small words such as “of”, “and” and “the” lowercase unless they start the title, which is the usual heading style. Capitalize Each Word capitalises every single word.",
  },
  {
    question: "Does Sentence case handle Bangla?",
    answer:
      "Yes — a sentence ends after . ! ? … or the Bangla dari (।), and the first letter after it is capitalised. Bangla has no letter case, so those words are left as they are.",
  },
  {
    question: "Is the text saved or sent anywhere?",
    answer: "No. The conversion happens in your browser, and the text is not saved or uploaded.",
  },
];

export default function CaseConverterPage() {
  return (
    <ToolPage slug="case-converter" steps={steps} faqs={faqs} wide>
      <CaseConverterTool />
    </ToolPage>
  );
}
