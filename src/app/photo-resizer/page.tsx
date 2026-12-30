import type { Metadata } from "next";
import { PhotoResizerTool } from "@/components/tool/photo-resizer-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Photo Resizer — Resize Images to Exact Pixel Size, Free",
  description:
    "Resize a photo to exact pixel dimensions, a percentage or a common size preset. Keep the aspect ratio or crop to fit, rotate, flip and choose JPG, PNG or WebP — free, private and processed in your browser.",
  path: "/photo-resizer/",
  keywords: ["photo resizer", "resize image online", "resize photo to pixels", "image resizer", "crop to size"],
});

const steps = [
  {
    title: "Add your photo",
    body: "Drop a JPG, PNG or WebP file into the box, or tap to browse. The tool checks the file contents before opening it, so a renamed file will not slip through.",
  },
  {
    title: "Choose the new size",
    body: "Type an exact width and height, switch to percentage mode, or pick a generic preset. Keep the aspect ratio locked to avoid stretching, or unlock it and crop the photo to fit the exact box.",
  },
  {
    title: "Adjust the photo if needed",
    body: "Rotate by 90 degrees, flip, straighten slightly, or drag the crop handles directly on the preview. Pick the output format and quality, and choose what colour fills transparent areas for JPG.",
  },
  {
    title: "Resize and download",
    body: "Press Resize image, watch the progress bar and download the result. Nothing is uploaded, there is no watermark, and you can keep adjusting and resizing again as many times as you need.",
  },
];

const faqs = [
  {
    question: "What photo size should I use for an application?",
    answer:
      "That depends on the form or portal you are applying through — different applications ask for different pixel dimensions, file sizes and formats. Check the official instructions for that specific application and enter the exact numbers here. This tool does not claim any preset is official, and the presets shown are generic helpers only.",
  },
  {
    question: "What happens if I unlock the aspect ratio?",
    answer:
      "The image is stretched or squashed to the exact width and height you enter, which can make faces look wide or narrow. If you need a specific shape without distortion, keep the ratio locked and use the crop overlay to decide what stays in frame.",
  },
  {
    question: "Will resizing make my photo blurry?",
    answer:
      "Making an image larger than its original pixel dimensions always softens detail a little, because extra pixels have to be invented. Making it smaller usually keeps it sharp. The tool uses high-quality stepwise downscaling so small reductions look clean.",
  },
  {
    question: "Which output format should I pick?",
    answer:
      "JPG is the smallest for photos and is what most forms accept, but it fills transparency with the colour you choose. PNG is lossless and keeps transparency. WebP is usually the smallest modern format and keeps transparency too, though some older websites do not accept it.",
  },
  {
    question: "Is my photo uploaded anywhere?",
    answer:
      "No. The photo is decoded and resized in your browser using a Web Worker and the Canvas API. The file never leaves your device, and no copy is stored on our servers.",
  },
];

export default function PhotoResizerPage() {
  return (
    <ToolPage slug="photo-resizer" steps={steps} faqs={faqs} wide>
      <PhotoResizerTool />
    </ToolPage>
  );
}
