import type { Metadata } from "next";
import { PdfMergeTool } from "@/components/tool/pdf-merge-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "PDF Merge — Combine PDF Files Online with Page Previews",
  description:
    "Merge up to 20 PDFs into one file. Preview every page, change the order, rotate or remove pages and delete whole files before exporting. Free, private, processed in your browser.",
  path: "/pdf-merge/",
  keywords: ["merge pdf", "combine pdf files", "join pdf online", "pdf merger free", "reorder pdf pages"],
});

const steps = [
  {
    title: "Add your PDF files",
    body: "Drop up to 20 PDFs into the box or browse for them, up to 100 MB each and 1,500 pages in total. Every file is checked to confirm it is a real PDF and opened here to count its pages.",
  },
  {
    title: "Review the pages",
    body: "Each page of every file appears as a card with a preview rendered as you scroll. Remove a whole file from the source list on the left, or remove individual pages with the bin button on a card.",
  },
  {
    title: "Arrange and rotate pages",
    body: "Use the up and down arrows to change the order pages will appear in the merged file, and the circular arrows to rotate a page by 90 degrees if it was scanned sideways.",
  },
  {
    title: "Merge and download",
    body: "Press Merge pages. The browser assembles the new PDF with the pages in your chosen order and rotation. Check the page count and file size, then download the combined file.",
  },
];

const faqs = [
  {
    question: "Can I merge PDFs that are password-protected?",
    answer:
      "No. Password-protected or encrypted PDFs cannot be opened by the merge tool, and it will tell you clearly when one is added. Remove the password in a PDF app you trust, then add the unlocked copy. This keeps the merge reliable and avoids asking you to type passwords into a web page.",
  },
  {
    question: "How is the page order decided?",
    answer:
      "Pages appear in the order shown in the page grid, reading left to right and top to bottom. New files are added at the end, and the arrows on any page card move that page one place earlier or later. The number badge on each card is its final position in the merged PDF.",
  },
  {
    question: "Does merging reduce the quality of my PDFs?",
    answer:
      "No. Pages are copied from the source PDFs into the new document as they are, so text stays selectable and images keep their original quality. The only change you make is ordering, removing pages and rotation.",
  },
  {
    question: "What happens if a PDF has a page that is already rotated?",
    answer:
      "PDF pages can carry their own rotation. The preview and the final PDF both respect the page's existing rotation, and the rotate buttons add to it in 90-degree steps, so the downloaded page looks exactly like the preview.",
  },
  {
    question: "Are my PDFs uploaded to a server?",
    answer:
      "No. The files are read, previewed and merged in your browser. Previews are drawn with PDF.js on your device and the merged document is built with a JavaScript PDF library in a Web Worker. Nothing is uploaded and no watermark is added.",
  },
];

export default function PdfMergePage() {
  return (
    <ToolPage slug="pdf-merge" steps={steps} faqs={faqs} wide>
      <PdfMergeTool />
    </ToolPage>
  );
}
