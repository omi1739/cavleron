import type { Metadata } from "next";
import { PdfCompressTool } from "@/components/tool/pdf-compress-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "PDF Compression — Reduce PDF Size to a Target, Keep Text When Possible",
  description:
    "Compress PDFs in your browser. Rebuild losslessly to keep selectable text, or rasterize pages at a chosen DPI and JPEG quality to reach a target size. Clear warnings before text is flattened.",
  path: "/pdf-compress/",
  keywords: ["compress pdf", "reduce pdf size", "pdf compressor", "compress pdf to 200kb", "compress scanned pdf"],
});

const steps = [
  {
    title: "Add the PDF you want to shrink",
    body: "Drop a PDF (up to 100 MB) into the box. Its page count, current size and first-page preview are shown. The file never leaves your device.",
  },
  {
    title: "Pick a compression method",
    body: "Keep text selectable rebuilds the file structure losslessly — it never touches page content, so savings depend on how the PDF was made. Rasterize pages draws each page as a JPEG at 72–300 DPI so scanned or image-heavy PDFs get much smaller. You must confirm the warning before rasterizing.",
  },
  {
    title: "Optional target size and quality",
    body: "In rasterize mode, leave the target box empty to use the JPEG quality slider, or enter a target size in KB. The tool fits each page's JPEG quality (20–95%) within an equal share of the target. Choose a lower DPI first if the target is hard to reach.",
  },
  {
    title: "Check the result and download",
    body: "The final size, the method used and whether a target was met are shown clearly. If the new file is not smaller, keep your original — a download button for the original copy is offered too.",
  },
];

const faqs = [
  {
    question: "Will compression keep my text selectable?",
    answer:
      "The lossless method always keeps text selectable and searchable. Rasterizing replaces each page with an image, so text is no longer selectable and links and forms are flattened. The tool warns you about this and requires a confirmation tick before rasterizing.",
  },
  {
    question: "Why did the lossless method save only a little (or nothing)?",
    answer:
      "It rebuilds the document with a compact cross-reference structure and drops unused objects without re-encoding anything. If the PDF was already optimised, or is mostly scanned images, there is little redundant data to remove. That is why the result is reported honestly and the original download is offered when the rebuild is not smaller.",
  },
  {
    question: "Can it hit an exact KB target?",
    answer:
      "The target is fitted by lowering the JPEG quality per page at your chosen DPI, with a small allowance for PDF overhead. If even 20% quality is too large, the tool says the target was not reached and suggests a lower DPI or a larger target. It does not downsample pixels silently beyond the DPI you choose.",
  },
  {
    question: "Is rasterizing safe for printed documents?",
    answer:
      "At 150 DPI a page looks fine on screen and is readable when printed. Use 220–300 DPI for crisp print, accepting a larger file. Rasterizing is best for scans, image-heavy handouts or files that only need to be read; avoid it for documents you will edit or where text search matters.",
  },
  {
    question: "Does it work on password-protected PDFs?",
    answer:
      "No. Encrypted PDFs cannot be opened here. Use PDF Protect with the password you know to make an unlocked copy if you are authorised, then compress that copy.",
  },
];

export default function PdfCompressPage() {
  return (
    <ToolPage slug="pdf-compress" steps={steps} faqs={faqs}>
      <PdfCompressTool />
    </ToolPage>
  );
}
