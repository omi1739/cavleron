import type { Metadata } from "next";
import { ImageMetadataTool } from "@/components/tool/image-metadata-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Image Metadata & Resolution Checker — EXIF, DPI & Dimensions",
  description:
    "Check an image's exact pixel dimensions, megapixels, aspect ratio, print size at any DPI, colour mode and embedded EXIF/GPS metadata. Free and read locally in your browser.",
  path: "/image-metadata/",
  keywords: ["image metadata viewer", "exif viewer online", "image resolution checker", "check image dpi", "photo dimensions"],
});

const steps = [
  {
    title: "Select a JPG, PNG or WebP image",
    body: "Drop an image or pick one from your device. The tool reads the raw file headers in memory — nothing is uploaded.",
  },
  {
    title: "Inspect dimensions, DPI and print size",
    body: "Review pixel size, megapixels, aspect ratio, colour mode, bit depth, EXIF orientation and embedded DPI. Adjust the DPI calculator to see physical print size.",
  },
  {
    title: "Review embedded metadata or export JSON",
    body: "Check camera details, capture dates, PNG text chunks and GPS coordinates if present. You can copy or download the full report as JSON.",
  },
];

const faqs = [
  {
    question: "How do I remove GPS location or EXIF metadata before sharing?",
    answer:
      "Re-save the photo through our Image Format Converter or Image Compression tool. Re-encoding creates a fresh copy without the original EXIF and GPS blocks.",
  },
  {
    question: "Why is Embedded DPI missing on some photos?",
    answer:
      "Many phones and messaging apps do not write a print DPI value because digital screens only care about pixel dimensions. Use the print-size calculator to estimate size at 150 or 300 DPI.",
  },
  {
    question: "Does this support HEIC images?",
    answer:
      "Not yet. Export HEIC photos to JPG or PNG on your device first, then drop the converted file here.",
  },
];

export default function ImageMetadataPage() {
  return (
    <ToolPage slug="image-metadata" steps={steps} faqs={faqs}>
      <ImageMetadataTool />
    </ToolPage>
  );
}
