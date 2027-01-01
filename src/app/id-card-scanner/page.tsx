import type { Metadata } from "next";
import { IdCardScannerTool } from "@/components/tool/id-card-scanner-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "ID Card Scanner — ID Card to PDF, Front and Back on One Page",
  description:
    "Photograph the front and back of an ID card, straighten and clean both sides, then save them on one PDF page or on separate pages. Free, no watermark, and everything runs in your browser.",
  path: "/id-card-scanner/",
  keywords: [
    "id card to pdf",
    "id card scanner",
    "nid card to pdf",
    "student id card scan",
    "aadhaar card pdf",
    "front back id card pdf",
  ],
});

const steps = [
  {
    title: "Photograph the front of the card",
    body: "Put the card on a plain, flat surface in good light. Add a photo from your gallery or press Use the camera. The scanner finds the card outline and straightens it automatically.",
  },
  {
    title: "Photograph the back as well",
    body: "Add the back the same way — this step is optional if your document only needs one side. Each side is corrected and cleaned on its own.",
  },
  {
    title: "Check the cleaned-up card and filter",
    body: "The card is straightened and cleaned automatically — there are no corners to drag. Pick a filter for each side; Auto-enhance and Document cleanup remove shadows and even out the card background.",
  },
  {
    title: "Choose the layout and create the PDF",
    body: "One page puts the front and back on a single sheet; Two pages gives each side its own page. Pick A4, US Letter or A3, portrait or landscape, the margin and the image quality, then create and download the PDF.",
  },
];

const faqs = [
  {
    question: "Can I put the front and back of an ID card on one page?",
    answer:
      "Yes. Choose One page and the front is placed on the top half of the sheet with the back below it, both scaled to fit without stretching. Choose Two pages if the office asked for one side per page.",
  },
  {
    question: "Does this work with a photo taken on my phone?",
    answer:
      "That is exactly what it is for. Take the photo in good light with the card flat and filling most of the frame, then add it here. The card is found, straightened and cleaned automatically; if its edge is hard to see, the whole photo is cleaned instead of guessing a bad crop.",
  },
  {
    question: "Are my ID documents uploaded or stored?",
    answer:
      "No. Your photos are read into memory in your browser, corrected by a Web Worker on your device, and the PDF is built locally. Nothing is uploaded to our servers and nothing is saved after you close the page.",
  },
  {
    question: "What happens if the card edge is hard to see?",
    answer:
      "Edge detection works best when the card contrasts with the surface behind it. If the scanner cannot find a reliable card outline — a patterned or very dark background, or a card mostly hidden by a shadow — it keeps the whole photo and cleans it up instead, so you still get a usable scan rather than a bad crop.",
  },
  {
    question: "Which page size should I choose for an official form?",
    answer:
      "Most applications ask for A4 or US Letter, and many ask for a specific layout in their own instructions. Check the form's official guidance and pick the matching size, orientation and margin here — the presets are general page sizes, not official requirements of any particular office.",
  },
];

export default function IdCardScannerPage() {
  return (
    <ToolPage slug="id-card-scanner" steps={steps} faqs={faqs} wide>
      <IdCardScannerTool />
    </ToolPage>
  );
}
