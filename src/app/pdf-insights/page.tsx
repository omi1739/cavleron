import type { Metadata } from "next";
import { PdfInsightsTool } from "@/components/tool/pdf-insights-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "PDF Inspector — Metadata Viewer, Page Size Checker & Blank Page Detector",
  description:
    "Inspect a PDF's metadata, page count, PDF version and the exact size, orientation and paper type of every page. Scan for likely blank pages using ink coverage. Free and processed in your browser.",
  path: "/pdf-insights/",
  keywords: ["pdf metadata viewer", "pdf page size checker", "blank page detector pdf", "inspect pdf", "pdf properties"],
});

const steps = [
  {
    title: "Add the PDF you want to inspect",
    body: "Drop a PDF up to 100 MB. The tool reads its version, metadata and every page's dimensions locally with PDF.js — the file is never uploaded.",
  },
  {
    title: "Read the metadata and page-size report",
    body: "See Title, Author, Subject, Keywords, Creator, Producer and dates when the PDF stores them, plus the PDF version and an encryption hint. The page table lists each page's size in points and millimetres, whether it matches a standard paper size (A4, A3, A5, Letter, Legal), its orientation and any stored rotation. Mixed page sizes are summarised at the top.",
  },
  {
    title: "Scan for blank pages",
    body: "Press Scan for blank pages. Each page is rendered at low resolution and the share of non-white pixels is measured. Pages with at most 0.2% ink coverage are flagged as likely blank, with their measured coverage listed. You can cancel at any time.",
  },
];

const faqs = [
  {
    question: "How accurate is the blank page detector?",
    answer:
      "It is a helpful estimate based on non-white pixel coverage at low resolution. Truly empty pages measure 0%. A page with a title, page number, faint pencil marks, a coloured background or a scan of grey paper may look non-blank or be flagged wrongly, and a decorative border with an almost white tint might be missed. Always open a page before deleting it — the detector gives page numbers, and you can remove pages in the PDF Page Manager.",
  },
  {
    question: "Why are some metadata fields empty?",
    answer:
      "PDF metadata is optional. Scanners, printer drivers and many web tools write nothing or only a Producer field, and some apps strip metadata for privacy. Empty Title or Author fields do not mean the PDF is broken. The tool shows exactly what is stored — it does not guess.",
  },
  {
    question: "What does the page size include?",
    answer:
      "The dimensions come from PDF.js's rotation-aware viewport, so a portrait A4 page with a stored 90° rotation is shown as landscape A4, matching how it displays and prints. The standard paper label is matched within 2 points.",
  },
  {
    question: "Can I inspect a password-protected PDF?",
    answer:
      "Encrypted PDFs must be opened with their password first, and this inspector does not ask for passwords. If you are authorised, use PDF Protect to create an unlocked copy and inspect that copy instead.",
  },
];

export default function PdfInsightsPage() {
  return (
    <ToolPage slug="pdf-insights" steps={steps} faqs={faqs}>
      <PdfInsightsTool />
    </ToolPage>
  );
}
