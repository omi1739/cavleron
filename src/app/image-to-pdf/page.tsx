import type { Metadata } from "next";
import { ImagesToPdfTool } from "@/components/tool/images-to-pdf-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Images to PDF — Combine JPG, PNG & WebP into One PDF",
  description:
    "Turn photos, scans and screenshots into a single PDF. Reorder and rotate pages, pick A4, US Letter, A3 or image-sized pages, set margins and choose image quality — free, no watermark, in your browser.",
  path: "/image-to-pdf/",
  keywords: [
    "image to pdf",
    "jpg to pdf",
    "png to pdf",
    "multiple images to pdf",
    "photos to pdf",
    "scans to pdf",
  ],
});

const steps = [
  {
    title: "Add your images",
    body: "Drop up to 50 JPG, PNG or WebP images into the box, or browse for them. Each file is checked by its content and appears as one page, in the order you added it.",
  },
  {
    title: "Order and rotate the pages",
    body: "Use the arrows on any card to move it earlier or later, the circular arrows to rotate it in 90-degree steps, and the bin to remove it. The number on each card is its final page number.",
  },
  {
    title: "Choose page size and quality",
    body: "Pick A4, US Letter, A3 or Original to match each image's pixel size. Set portrait, landscape or automatic orientation, choose a margin size, and decide how much the images should be compressed.",
  },
  {
    title: "Create and download the PDF",
    body: "Press Create PDF and wait for the progress bar. When it finishes you will see the page count and file size. If you change anything afterwards, the tool reminds you to create the PDF again before downloading.",
  },
];

const faqs = [
  {
    question: "Does adding images to a PDF reduce their quality?",
    answer:
      "You decide. With Image quality set to Original, JPG and PNG images are embedded without re-compressing them, and WebP images are converted losslessly. High, Medium and Low re-save images as JPG at progressively smaller sizes to keep the PDF light. The quality panel explains what each choice does before you export.",
  },
  {
    question: "What is the best page size for scanned documents or assignments?",
    answer:
      "A4 is the standard paper size in Bangladesh and most of the world, and it is the safest choice for forms, assignments and printing. Original makes each page match the image's own proportions at 96 DPI, which is handy for screenshots or notes that are not meant for paper.",
  },
  {
    question: "Why do my images have white space around them?",
    answer:
      "Images keep their proportions and are centred inside the page margins rather than being stretched or cropped. Choose the smallest margin (None) or Original page size if you want the images to fill more of the page.",
  },
  {
    question: "Can I rotate a photo that was taken sideways?",
    answer:
      "Yes. Use the rotate buttons on the page card before creating the PDF. Rotated images are re-saved so the page is drawn the right way up, and the rotated shape is used when fitting the page.",
  },
  {
    question: "Are my images uploaded to make the PDF?",
    answer:
      "No. The PDF is assembled in your browser using a Web Worker and a JavaScript PDF library. Your images never leave your device, and no watermark is added.",
  },
];

export default function ImageToPdfPage() {
  return (
    <ToolPage slug="image-to-pdf" steps={steps} faqs={faqs} wide>
      <ImagesToPdfTool />
    </ToolPage>
  );
}
