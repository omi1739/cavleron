import type { Metadata } from "next";
import { CitationFormatterTool } from "@/components/tool/citation-formatter-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Citation Formatter — APA, MLA, IEEE, Harvard & Chicago References",
  description:
    "Format book, journal and website references in APA 7, MLA 9, IEEE, Harvard and Chicago styles, then review and copy the result. Free and private in your browser.",
  path: "/citation-formatter/",
  keywords: ["citation formatter", "apa reference generator", "mla citation", "ieee reference", "harvard citation"],
});

const steps = [
  {
    title: "Choose the source type",
    body: "Pick Book, Journal article or Website — the form shows only the fields that type needs.",
  },
  {
    title: "Fill in the details",
    body: "Enter authors as “Family, Given” pairs separated by semicolons, the title, year, publisher or journal details, and the URL and access date for web pages.",
  },
  {
    title: "Pick a style and review",
    body: "Choose APA, MLA, IEEE, Harvard or Chicago and check the generated reference. Copy it, and edit it against your department's style guide before you submit.",
  },
];

const faqs = [
  {
    question: "Which citation styles are supported?",
    answer:
      "Five common styles: APA 7, MLA 9, IEEE, Harvard and Chicago (author-date). These cover most university assignments, but every department edits them slightly — always compare with its official guide.",
  },
  {
    question: "How should I write multiple authors?",
    answer:
      "One author per entry in the form “Family, Given” and separate them with a semicolon, for example: Kamal, A. B.; Rahman, S. The formatter then applies each style's own rules for the author list.",
  },
  {
    question: "Is the reference guaranteed to be correct?",
    answer:
      "No formatting tool can guarantee that. The result is a helpful starting point based on the details you entered — check punctuation, italics, capitalisation and page numbers before submitting.",
  },
];

export default function CitationFormatterPage() {
  return (
    <ToolPage slug="citation-formatter" steps={steps} faqs={faqs} wide>
      <CitationFormatterTool />
    </ToolPage>
  );
}
