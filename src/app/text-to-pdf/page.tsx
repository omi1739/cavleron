import type { Metadata } from "next";
import { TextToPdfTool } from "@/components/tool/text-to-pdf-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Text to PDF — Convert English & Bangla Text to Selectable PDF",
  description:
    "Convert plain text, notes or .txt/.md files into a clean, selectable-text PDF with English and Bangla support (Noto Sans Bengali embedded locally). No upload, no watermark.",
  path: "/text-to-pdf/",
  keywords: ["text to pdf", "bangla text to pdf", "txt to pdf", "notes to pdf"],
});

const steps = [
  {
    title: "Type, paste or import text",
    body: "Enter your notes directly or import a .txt / .md file up to 2 MB. Give the PDF a title if you like.",
  },
  {
    title: "Choose page and typography settings",
    body: "Pick A4, Letter or A3, portrait or landscape, margin, font size, line height, bold weight and optional page numbers.",
  },
  {
    title: "Create and download",
    body: "The PDF is built in a background worker. English text uses Helvetica; Bangla text embeds Noto Sans Bengali locally so text stays sharp and selectable.",
  },
];

const faqs = [
  {
    question: "Does it keep Bangla text selectable in the PDF?",
    answer:
      "Yes. Unlike screenshot-based converters, this tool embeds Noto Sans Bengali via @pdf-lib/fontkit so Bangla and English text remain real selectable text.",
  },
  {
    question: "Why did a character turn into a question mark?",
    answer:
      "Some emojis and scripts outside English/WinAnsi and Bangla are not included in Helvetica or Noto Sans Bengali. The tool warns you and lists every replaced character so nothing is lost silently.",
  },
  {
    question: "Is there a page limit?",
    answer:
      "Yes, up to 400 pages per document so the browser stays responsive on phones and laptops.",
  },
];

export default function TextToPdfPage() {
  return (
    <ToolPage slug="text-to-pdf" steps={steps} faqs={faqs}>
      <TextToPdfTool />
    </ToolPage>
  );
}
