import type { Metadata } from "next";
import { PdfAnnotateTool } from "@/components/tool/pdf-annotate-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "PDF Annotate & Watermark — Add Text, Page Numbers, Highlights & Signatures",
  description:
    "Add text watermarks, page numbers, text notes, outlined boxes, highlight strips and image signatures to a PDF in your browser. Text stays selectable, no upload, no watermark on your file.",
  path: "/pdf-annotate/",
  keywords: ["watermark pdf", "add page numbers to pdf", "annotate pdf", "add signature to pdf", "highlight pdf", "stamp pdf"],
});

const steps = [
  {
    title: "Add the PDF you want to annotate",
    body: "Drop a PDF up to 100 MB. Thumbnails of the original pages help you pick page numbers. Everything runs on your device.",
  },
  {
    title: "Choose what to add",
    body: "Watermark: diagonal or tiled text with size, colour, opacity and page range. Page numbers: a format such as “Page {n} of {total}”, position, margin, start number and page range. Text: a short note at X/Y percentage coordinates. Shapes: an outlined box, a translucent highlight strip or a filled box. Image: a PNG or JPG signature or logo placed at percentages of the page.",
  },
  {
    title: "Review pending changes and apply",
    body: "The right side lists everything that will be added and any individual annotations with a Remove button. Pending changes apply only when you press Apply annotations — nothing is written until then.",
  },
  {
    title: "Download the annotated PDF",
    body: "Annotations are drawn into the PDF as page content, so viewers that ignore comment layers still show them. The original file on your device is unchanged; the download is a new copy.",
  },
];

const faqs = [
  {
    question: "Can I add Bangla text to annotations?",
    answer:
      "Not directly. Annotations use the PDF built-in Helvetica font, which covers English and Latin characters only — the tool checks your text and explains which characters are unsupported before applying. For Bangla, create a PDF from your text with Text to PDF (which embeds Noto Sans Bengali) or add the Bangla text as a PNG image signature.",
  },
  {
    question: "Are these real annotations or just text drawn on the page?",
    answer:
      "They are drawn into the page content as real PDF text, vectors and images rather than removable comment sticky notes. This means they print the same in every viewer and cannot be toggled off by accident; the trade-off is that you cannot un-highlight a shape later without editing the PDF again. Text drawn into the page stays selectable.",
  },
  {
    question: "How do highlights work?",
    answer:
      "A highlight is a translucent filled rectangle (38% opacity) placed at the page position you choose. It sits on top of the page content like a marker pen, so set Y and height to cover the line of text. It does not attach to specific words, because the page's existing text is not parsed or reflowed.",
  },
  {
    question: "What image formats can I use for a signature?",
    answer:
      "PNG (transparent backgrounds supported) and JPG, up to 5 MB each. WebP and other formats are rejected with a clear message because PDF embedding needs PNG or JPG. Use the Signature Resizer tool first if your signature is a photo with a paper background.",
  },
  {
    question: "Where are the pages and images uploaded?",
    answer:
      "Nowhere. Annotation is carried out with pdf-lib in a Web Worker on your device. There is no account and no extra watermark — only the watermark you choose to add.",
  },
];

export default function PdfAnnotatePage() {
  return (
    <ToolPage slug="pdf-annotate" steps={steps} faqs={faqs} wide>
      <PdfAnnotateTool />
    </ToolPage>
  );
}
