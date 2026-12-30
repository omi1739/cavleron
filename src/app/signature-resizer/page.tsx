import type { Metadata } from "next";
import { SignatureResizerTool } from "@/components/tool/signature-resizer-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Signature Resizer & Cleaner — Transparent Signature in Seconds",
  description:
    "Clean a handwritten signature, remove grey paper background to pure white or transparent, auto-crop it and resize it to the exact box a form asks for. Free, no watermark, processed in your browser.",
  path: "/signature-resizer/",
  keywords: [
    "signature resizer",
    "signature background remover",
    "transparent signature",
    "signature cleaner",
    "resize signature for form",
  ],
});

const steps = [
  {
    title: "Add a signature photo or scan",
    body: "Take a clear, well-lit photo of your signature on plain light paper, or scan it. Drop the JPG or PNG here — the tool checks the file before opening it.",
  },
  {
    title: "Tune the cleanup",
    body: "Choose a white or transparent background and adjust the cleanup strength until the paper disappears without thinning your pen strokes. Turn auto-crop on to trim empty paper, and fine-tune brightness or contrast if needed.",
  },
  {
    title: "Set the output box and format",
    body: "The width and height are filled from the cleaned signature automatically. Type the box size your form asks for, or pick a generic preset, and choose PNG for transparency, or JPG/WebP if the form requires it.",
  },
  {
    title: "Clean and download",
    body: "Press Clean & prepare download, check the finished preview and file size, then save the file. If a form has a size limit, turn on the target size option and the tool will fit the signature within it.",
  },
];

const faqs = [
  {
    question: "How do I get a signature with a transparent background?",
    answer:
      "Choose the Transparent background option before you clean the signature, keep PNG or WebP as the output format, and download the result. JPG cannot store transparency, so if you select JPG the transparent areas are filled with the colour you pick.",
  },
  {
    question: "What size should a signature be for an online form?",
    answer:
      "Every form sets its own rules — some ask for a specific pixel box, others for a maximum file size in KB and a format such as JPG. Check that form's official instructions and enter its numbers here. The boxes in the preset menu are generic helpers and are not official requirements of any particular application.",
  },
  {
    question: "My signature came out too thin or too faint. What should I do?",
    answer:
      "Lower the cleanup strength a little, raise the contrast slightly, or turn brightness down. If the paper still looks grey, increase the strength step by step while watching the live preview. A darker, even-lit photo of the signature also cleans up much better than a shadowy one.",
  },
  {
    question: "Why is my cleaned PNG larger than the original photo?",
    answer:
      "PNG is a lossless format, so it can be bigger than a compressed JPG of the same picture. If a form has a size limit, switch on the target file size option or choose JPG or WebP with a quality setting the form accepts.",
  },
  {
    question: "Is my signature safe here?",
    answer:
      "Yes. Your signature image is processed entirely in your browser with a Web Worker and is never uploaded to our servers. No copy is kept after you close or refresh the page.",
  },
];

export default function SignatureResizerPage() {
  return (
    <ToolPage slug="signature-resizer" steps={steps} faqs={faqs} wide>
      <SignatureResizerTool />
    </ToolPage>
  );
}
