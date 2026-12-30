import type { Metadata } from "next";
import { CropRotateTool } from "@/components/tool/crop-rotate-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Crop & Rotate Image — Crop, Straighten, Flip and Rotate Online",
  description:
    "Crop a photo with a draggable overlay, rotate it by 90 degrees, straighten it by a few degrees and flip it horizontally or vertically. Free, private, and processed entirely in your browser.",
  path: "/crop-rotate/",
  keywords: ["crop image online", "rotate image", "flip photo", "straighten photo", "image cropper"],
});

const steps = [
  {
    title: "Add your photo",
    body: "Drop a JPG, PNG or WebP image into the box or browse for one. The preview shows the photo straight away using your device's own photo orientation.",
  },
  {
    title: "Rotate, straighten or flip",
    body: "Use the quarter-turn buttons for 90-degree rotations, the Straighten slider for small tilts, and the flip buttons to mirror the image. Every change is shown live on the preview.",
  },
  {
    title: "Crop what you need",
    body: "Turn on the crop box and drag its corners or edges, or move the whole box. The exact pixel size of the crop is shown as you adjust it. Turn the box off again to keep the full image.",
  },
  {
    title: "Choose a format and download",
    body: "Pick JPG, PNG or WebP and set the quality. Press Apply & prepare download, check the result, then save it. Turn the crop back on to keep editing the same photo.",
  },
];

const faqs = [
  {
    question: "How do I straighten a tilted photo?",
    answer:
      "Use the Straighten slider to rotate the image by a small angle — up to 45 degrees either way — until the horizon or text lines look level. Then turn on the crop box to trim the empty corners that straightening leaves behind.",
  },
  {
    question: "Does cropping reduce quality?",
    answer:
      "Cropping itself only removes pixels outside the box; the pixels inside are kept at full resolution. Quality depends on the output format: PNG is lossless, while JPG and WebP use the quality slider you set.",
  },
  {
    question: "Why does the cropped area take its shape from the rotated photo?",
    answer:
      "The crop box is drawn on the photo as it appears after rotation, straightening and flipping, so what you outline is exactly what you get. The crop is applied first in the preview orientation, meaning nothing shifts unexpectedly when you rotate afterwards.",
  },
  {
    question: "What happens to transparent areas when I save as JPG?",
    answer:
      "JPG cannot store transparency, so transparent pixels are filled with white by default. Pick PNG or WebP if you need to keep transparency.",
  },
  {
    question: "Is my photo uploaded?",
    answer:
      "No. Rotating, straightening, flipping and cropping all happen in your browser with canvas and a Web Worker. Your photo stays on your device.",
  },
];

export default function CropRotatePage() {
  return (
    <ToolPage slug="crop-rotate" steps={steps} faqs={faqs} wide>
      <CropRotateTool />
    </ToolPage>
  );
}
