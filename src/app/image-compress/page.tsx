import type { Metadata } from "next";
import { ImageCompressTool } from "@/components/tool/image-compress-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Image Compression — Compress JPG, PNG & WebP to a Target Size",
  description:
    "Compress up to 20 JPG, PNG or WebP images at once by quality or toward a target KB/MB size. See before-and-after previews, sizes and savings for every file — free, private, no upload.",
  path: "/image-compress/",
  keywords: [
    "compress image",
    "image compressor",
    "compress jpg to 100kb",
    "reduce image size",
    "compress png",
    "compress webp",
  ],
});

const steps = [
  {
    title: "Add up to 20 images",
    body: "Drop your JPG, PNG or WebP files into the box or browse for them. Each file is checked by its contents first, and anything that is not a supported image is skipped with a clear note.",
  },
  {
    title: "Choose how to compress",
    body: "Keep each file's own format or convert everything to JPG, WebP or PNG. Then slide Quality for a simple trade-off, or switch to Target size and enter the KB or MB limit you need to stay under.",
  },
  {
    title: "Compress the list",
    body: "Press Compress and the images are processed one at a time with progress shown for each file. You can cancel at any point without losing the images that have already finished.",
  },
  {
    title: "Review and download",
    body: "Every card shows the original and compressed preview side by side, the new file size and how much was saved. Download files one by one, or use Download all to save every result together.",
  },
];

const faqs = [
  {
    question: "How do I compress an image to exactly 100 KB (or another limit)?",
    answer:
      "Open the Target size method and enter 100 KB. For JPG and WebP the tool searches for the highest quality that fits under the target and only reduces the pixel dimensions if it has to. PNG has no quality setting, so the tool reduces its dimensions instead. The result card tells you whether the target was met — if it shows Target not met, the image could not be shrunk enough without becoming unusable.",
  },
  {
    question: "Why is my PNG still large after compression?",
    answer:
      "PNG is a lossless format, so the quality slider does not change it. To make a PNG much smaller, convert it to WebP or JPG (transparent areas are filled with the colour you choose), or use Target size so the tool can reduce its dimensions.",
  },
  {
    question: "Does compressing reduce the image dimensions?",
    answer:
      "With the Quality method the pixel dimensions stay the same. With Target size, JPG and WebP results keep their original dimensions whenever the target can be reached by quality alone, and are scaled down only when needed. PNG results are scaled down because PNG cannot trade quality for size.",
  },
  {
    question: "Will I lose image quality?",
    answer:
      "Any lossy compression (JPG, WebP) discards some detail to save space. The previews let you compare before and after, and the card warns you when the quality chosen is low. If a result looks too soft, raise the quality or make the target size a little larger.",
  },
  {
    question: "Are my images uploaded to compress them?",
    answer:
      "No. Compression happens in your browser with a Web Worker and the Canvas API. The images are never sent to our servers, and the list is cleared when you close or refresh the page.",
  },
];

export default function ImageCompressPage() {
  return (
    <ToolPage slug="image-compress" steps={steps} faqs={faqs} wide>
      <ImageCompressTool />
    </ToolPage>
  );
}
