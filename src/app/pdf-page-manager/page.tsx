import type { Metadata } from "next";
import { PdfPageManagerTool } from "@/components/tool/pdf-page-manager-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "PDF Page Manager — Reorder, Rotate, Delete, Duplicate & Add Blank Pages",
  description:
    "Organise a PDF visually: reorder pages, rotate or change orientation, duplicate, delete, add blank pages and extract selected pages into a new PDF. Text stays selectable and files never leave your browser.",
  path: "/pdf-page-manager/",
  keywords: ["reorder pdf pages", "rotate pdf pages", "delete pdf pages", "add blank page to pdf", "duplicate pdf page", "organise pdf"],
});

const steps = [
  {
    title: "Add your PDF and review the pages",
    body: "Drop a PDF up to 100 MB (1,500 pages maximum). Each page appears as a card with its real size and page number. The file is processed on your device.",
  },
  {
    title: "Rearrange, rotate and edit the page list",
    body: "Use the arrows on a card to move a page earlier or later, the circular arrows to rotate it by 90° (this is also how you switch a page between portrait and landscape), the copy button to duplicate it, and the bin to delete it. Add blank page inserts a page in the size of the first page. Rotate all left/right turns every page. Reset pages restores the original order.",
  },
  {
    title: "Save the edited PDF or extract a selection",
    body: "Save PDF rebuilds the file from the pages in your new order — text stays selectable. Alternatively, tick pages and press Extract selected pages to download just those pages as a separate PDF (without the rotations shown here).",
  },
];

const faqs = [
  {
    question: "Does saving keep text selectable?",
    answer:
      "Yes. Pages are copied from the source PDF into a new document with their content untouched; only their order, rotation and presence change. Added blank pages are real, empty PDF pages. Quality is not reduced because nothing is rasterized.",
  },
  {
    question: "How do I change a page's orientation?",
    answer:
      "Use the rotate buttons on the page card. Rotating by 90° or 270° swaps the visual width and height, which is exactly what changing orientation means for a PDF page. Rotating by 180° turns it upside down. You can rotate a single page, several pages, or all pages with the Rotate all buttons.",
  },
  {
    question: "What is the difference between Save PDF and Extract selected pages?",
    answer:
      "Save PDF applies everything on screen — order, duplicates, deletions, rotations and blank pages — to the whole document. Extract selected pages makes a separate PDF containing only the ticked source pages in the order they appear now, without any rotation adjustments and without blank pages. It is handy for pulling out a few pages without changing the original.",
  },
  {
    question: "Can I edit a password-protected PDF here?",
    answer:
      "No. Encrypted PDFs cannot be opened by this tool. If you are authorised, use PDF Protect with the current password to make an unlocked copy, then edit that copy. This tool never bypasses passwords.",
  },
  {
    question: "Is there a page limit?",
    answer:
      "The tool supports up to 1,500 pages and 100 MB per PDF, matching the other PDF tools. Thumbnails render only as you scroll to keep memory use low, and the before/after sizes are shown before you download.",
  },
];

export default function PdfPageManagerPage() {
  return (
    <ToolPage slug="pdf-page-manager" steps={steps} faqs={faqs} wide>
      <PdfPageManagerTool />
    </ToolPage>
  );
}
