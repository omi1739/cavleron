import type { Metadata } from "next";
import { PdfToImageTool } from "@/components/tool/pdf-to-image-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "PDF to Image — Convert PDF Pages to JPG or PNG in Your Browser",
  description:
    "Convert PDF pages into JPG or PNG images at 72–600 DPI. Choose individual pages, preview every page, download images one by one or as a ZIP. Free, no upload, no watermark.",
  path: "/pdf-to-image/",
  keywords: ["pdf to jpg", "pdf to png", "pdf to image converter", "convert pdf pages to images", "pdf to jpg high resolution"],
});

const steps = [
  {
    title: "Add your PDF",
    body: "Drop a PDF up to 100 MB or tap to choose one. The tool checks its contents and shows thumbnails of the pages so you can confirm you have the right file.",
  },
  {
    title: "Pick JPG or PNG, resolution and pages",
    body: "JPG is smaller and lets you adjust quality (60–100%); PNG is lossless and best for crisp text or diagrams. Pick 72–600 DPI and choose All pages or enter specific pages like 1-3, 5. The page-1 pixel size for your chosen DPI is shown before you convert.",
  },
  {
    title: "Convert and download",
    body: "Pages are rendered one at a time with PDF.js so memory use stays predictable. A single-page selection downloads directly; multiple pages can be saved as a ZIP or downloaded one by one.",
  },
];

const faqs = [
  {
    question: "What resolution should I choose?",
    answer:
      "150 DPI is comfortable for reading on screen. 220–300 DPI is good for printing. 600 DPI is meant for small details but makes very large images; pages that would exceed 12,000 pixels on a side or 40 megapixels are blocked with a clear message before rendering, so try a lower DPI for huge or oversized pages.",
  },
  {
    question: "JPG or PNG?",
    answer:
      "JPG creates much smaller files for scanned or photo-heavy pages, with slight compression loss that you control with the quality slider. PNG is larger but pixel-perfect, which suits documents with fine text, line drawings or transparency-like flat colours. Each page is rendered on a white background.",
  },
  {
    question: "Can I convert only some pages?",
    answer:
      "Yes. Choose Pages and enter numbers or ranges such as 2, 5-7. The preview grid still shows the whole document so you can see which page is which. Files are named with the page number, for example report-page-03.png.",
  },
  {
    question: "Are my PDF pages uploaded?",
    answer:
      "No. Rendering happens in your browser using PDF.js and the Canvas API; the ZIP is assembled locally. No account is needed and no watermark is added.",
  },
  {
    question: "Why won't my PDF open?",
    answer:
      "Password-protected PDFs are refused with an explanation — unlock an authorised copy with PDF Protect first. Damaged or non-PDF files are rejected by their contents. If a page contains a font or feature your browser cannot draw, that page is reported instead of producing a blank image.",
  },
];

export default function PdfToImagePage() {
  return (
    <ToolPage slug="pdf-to-image" steps={steps} faqs={faqs} wide>
      <PdfToImageTool />
    </ToolPage>
  );
}
