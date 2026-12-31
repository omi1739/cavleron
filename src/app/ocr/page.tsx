import type { Metadata } from "next";
import { OcrTool } from "@/components/tool/ocr-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "OCR — Image & PDF to Text (Bangla & English)",
  description:
    "Extract editable English and Bangla text from images or scanned PDF pages directly in your browser using Tesseract.js. No upload, no API key, no watermark.",
  path: "/ocr/",
  keywords: ["bangla ocr online", "english ocr", "image to text", "pdf text extraction", "tesseract ocr browser"],
});

const steps = [
  {
    title: "Upload an image or scanned PDF",
    body: "Choose a JPG, PNG, WebP photo or a PDF document. Clear, well-lit and straight scans give the best accuracy.",
  },
  {
    title: "Pick English, Bangla or both",
    body: "The OCR engine and language models load from this site only after you press Extract text. For PDFs, pick up to 25 pages at a time.",
  },
  {
    title: "Review, edit and export",
    body: "Proofread the extracted text directly inside the box, then copy it or download a UTF-8 .txt file.",
  },
];

const faqs = [
  {
    question: "Why does the first run take a few seconds to start?",
    answer:
      "The Tesseract.js WebAssembly engine and language models are loaded only when you press Extract text so the rest of the site stays fast. Once fetched, your browser caches them locally for faster repeat runs and offline use.",
  },
  {
    question: "Are my documents uploaded to a server for OCR?",
    answer:
      "No. Everything runs inside your browser with locally hosted Tesseract.js files. No external OCR API is called.",
  },
  {
    question: "How accurate is Bangla OCR?",
    answer:
      "Printed Bangla text in clean scans works well, while handwriting, low-resolution screenshots and tilted photos may introduce errors. Always review and correct the text before submitting or sharing.",
  },
];

export default function OcrPage() {
  return (
    <ToolPage slug="ocr" steps={steps} faqs={faqs}>
      <OcrTool />
    </ToolPage>
  );
}
