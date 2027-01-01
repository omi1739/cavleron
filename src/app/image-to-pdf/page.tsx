import type { Metadata } from "next";
import { ImagesToPdfTool } from "@/components/tool/images-to-pdf-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Images to PDF — Combine JPG, PNG & WebP into One PDF",
  description:
    "Scan paper documents with your camera — one page at a time, in a batch, or hands-free with Auto capture — or add photos, scans and screenshots, then combine them into a single PDF. Reorder and rotate pages, pick A4, US Letter, A3 or image-sized pages, set margins and choose image quality — free, no watermark, in your browser.",
  path: "/image-to-pdf/",
  keywords: [
    "image to pdf",
    "jpg to pdf",
    "png to pdf",
    "multiple images to pdf",
    "photos to pdf",
    "scans to pdf",
    "scan to pdf",
    "camera to pdf",
  ],
});

const steps = [
  {
    title: "Scan with the camera, or add images",
    body: "Press Scan with camera to open the full-screen viewfinder. The page outline is detected live and drawn over the video as you point the camera. Single mode opens the crop screen after every shot, Batch mode keeps shooting while each photo is cropped and cleaned up in the background, and Auto mode fires the shutter by itself once the page holds still. You can also pick photos from your gallery, or drop up to 50 JPG, PNG or WebP images into the box.",
  },
  {
    title: "Adjust each page, and read its text",
    body: "Every photo opens already straightened, with the page found automatically — no corner dragging. Pick a filter and fine-tune brightness, contrast and sharpness while the corrected preview updates. You can stamp a text watermark across the page, sign it on a drawing pad and drag the signature into place, and Recognize text reads the printed words — English, Bangla or both — into an editable box you can copy or download as a .txt file.",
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
    body: "Press Download as PDF and wait for the progress bar. The PDF is saved automatically and you will see the page count and file size. You can also press Download as JPG or Download as PNG to save the pages as images (several pages are bundled into one ZIP).",
  },
];

const faqs = [
  {
    question: "Can I scan a paper document straight into the PDF?",
    answer:
      "Yes. Tap Scan with camera to open the full-screen viewfinder — the page outline is found live and drawn over the video, so you can see what the camera is locking on to. Single mode reviews one photo at a time: the page is already straightened and cleaned up, so you just pick a filter and save it. Batch mode lets you shoot page after page while each photo is straightened and enhanced in the background; tap any thumbnail to review it, change its filter or read its text. Auto mode goes further and fires the shutter by itself once the outline has held still, which is the fastest way to walk through a stack of pages. The top bar also holds toggles for the shutter sound, the flash (Auto reads the brightness of the scene), and turning landscape shots upright. The microphone is never requested, the camera switches off as soon as you leave, and every photo stays on your device.",
  },
  {
    question: "Can it read the text on my scans?",
    answer:
      "Yes. Open any captured page and press Recognize text: the corrected, perspective-fixed image is read by Tesseract.js in a worker on your device, in English, Bangla or both. The result is an editable text box with a word count and an estimated confidence score, plus Copy and Download .txt buttons. Like any automatic reading it can misread handwriting, blur and decorative fonts, so proofread before using it. For images or PDFs you already have, the dedicated OCR tool does the same job on files of any size.",
  },
  {
    question: "Can I watermark or sign the pages?",
    answer:
      "Yes. In the page editor, type a watermark and it is repeated diagonally across the page, faintly enough that the text underneath stays readable. For a signature, draw it once in the pad, press Use signature, then drag it on the preview or use the corner buttons and the size slider to place it. Both are drawn into the page image itself, so they are part of every copy of the PDF and cannot be peeled off — and like everything else here, it all happens on your device.",
  },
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
