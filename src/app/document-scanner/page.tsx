import type { Metadata } from "next";
import { DocumentScannerTool } from "@/components/tool/document-scanner-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Document Scanner — Scan to PDF Free, No Watermark",
  description:
    "Scan documents with your phone camera or a gallery photo, detect the page edges, fix the perspective, clean up shadows and export a tidy multi-page PDF. Free, private and processed in your browser.",
  path: "/document-scanner/",
  keywords: [
    "document scanner online",
    "scan to pdf",
    "free document scanner",
    "camscanner alternative",
    "photo to pdf scanner",
    "scan documents with phone",
  ],
});

const steps = [
  {
    title: "Add a page — camera or gallery",
    body: "Choose Document, Book page, Receipt or ID/card so edge detection knows what to look for. Take a photo with the camera, or drop one or more photos from your gallery. The camera only turns on when you press Start camera.",
  },
  {
    title: "Check the cleaned-up page",
    body: "The scanner finds the page, straightens the perspective and flattens shadows automatically — there are no corners to drag. You see the corrected preview before anything is added; if a photo has no clear edge, the whole frame is kept so nothing is lost.",
  },
  {
    title: "Pick a filter and adjust",
    body: "Auto-enhance, Grayscale, Black & white, High contrast or Document cleanup remove shadows and greying paper. Fine-tune shadow cleanup, brightness, contrast and sharpening while the corrected preview updates.",
  },
  {
    title: "Add pages and export",
    body: "Press Add page and repeat for more pages. Rotate, reorder or delete pages, then choose a page size, orientation, margin and image quality and create one PDF — or download the pages as JPG or PNG.",
  },
];

const faqs = [
  {
    question: "How does the scanner find the page?",
    answer:
      "It loads OpenCV.js on demand and looks for the page with several complementary passes — contrast-normalised edges, a bright-paper region mask and a local-brightness mask — then turns the strongest four-sided shape into a straightened page. If no reliable page shape is found it keeps the whole photo instead of guessing a crop, so nothing is lost. You always see the corrected preview before a page is added.",
  },
  {
    question: "Why does the first scan take a little longer?",
    answer:
      "Edge detection uses OpenCV.js, a WebAssembly library of about 13 MB. It is downloaded only when you actually start scanning and is cached by the browser and the service worker afterwards, so later scans start much faster.",
  },
  {
    question: "Is my document uploaded anywhere?",
    answer:
      "No. The photo is read into memory in your browser, straightening and filters run in a Web Worker on your device, and the PDF is assembled there too. Nothing is sent to our servers, and no copy is kept after you close the page.",
  },
  {
    question: "Which filter should I use for text?",
    answer:
      "Auto-enhance is a good default. Use Document cleanup for pages with shadows, Black & white for simple printed text (sharpest, smallest files), and Grayscale or Colour when the page contains photos, stamps or coloured handwriting. Always check the preview before adding the page.",
  },
  {
    question: "What happens with book pages and receipts?",
    answer:
      "Book pages and receipts are often long and narrow or curve into a spine. Choose Book page or Receipt before you add the photo: the scanner then accepts smaller outlines and a narrower shape, and starts with a stronger cleanup filter. It still straightens and cleans the page automatically.",
  },
  {
    question: "Can I scan more than one page?",
    answer:
      "Yes — one session holds up to 30 pages. Add them one at a time, then rotate, reorder or delete pages in the page list and export a single multi-page PDF, or download the pages as separate JPG or PNG images.",
  },
];

export default function DocumentScannerPage() {
  return (
    <ToolPage slug="document-scanner" steps={steps} faqs={faqs} wide>
      <DocumentScannerTool />
    </ToolPage>
  );
}
