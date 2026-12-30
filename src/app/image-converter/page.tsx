import type { Metadata } from "next";
import { ImageConverterTool } from "@/components/tool/image-converter-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Image Format Converter — JPG, PNG & WebP Converter",
  description:
    "Convert images between JPG, PNG and WebP in your browser. Control quality, choose the fill colour for transparent areas in JPG, compare before and after, and download without a watermark.",
  path: "/image-converter/",
  keywords: ["jpg to png", "png to jpg", "webp converter", "convert image format", "image converter"],
});

const steps = [
  {
    title: "Add an image",
    body: "Drop a JPG, PNG or WebP file — up to 50 MB — or tap to browse. The file is checked by its actual contents before it is opened.",
  },
  {
    title: "Pick the output format",
    body: "Choose JPG, PNG or WebP. If you choose JPG and the image has transparent areas, pick the colour you want them filled with. Adjust the quality slider for JPG and WebP.",
  },
  {
    title: "Convert",
    body: "Press Convert image. The tool decodes the picture, applies the format and quality settings, and runs the work in a background worker so the page stays responsive.",
  },
  {
    title: "Compare and download",
    body: "Check the before-and-after previews and file sizes, then download the converted file. If you change a setting afterwards, the result card tells you when the download is out of date.",
  },
];

const faqs = [
  {
    question: "How do I convert a PNG to JPG without a black background?",
    answer:
      "Pick JPG as the output format and set the background colour to white (or whichever colour you need). JPG does not support transparency, so the tool fills transparent areas with the colour you choose instead of letting them turn black.",
  },
  {
    question: "Which format is best: JPG, PNG or WebP?",
    answer:
      "JPG makes the smallest files for photographs and is accepted almost everywhere, but it does not keep transparency. PNG is lossless and keeps transparency, which suits logos, screenshots and signatures. WebP is usually smaller than both and keeps transparency, but some older sites and apps do not accept it yet.",
  },
  {
    question: "Does converting a JPG to PNG improve its quality?",
    answer:
      "No. Converting to PNG stops any further loss, but detail that was already discarded when the JPG was made cannot be recovered. Convert to PNG when you need transparency or lossless saving from that point on, not to repair a low-quality photo.",
  },
  {
    question: "Can I convert an iPhone HEIC photo?",
    answer:
      "This converter accepts JPG, PNG and WebP files. HEIC is not supported in most browsers, so first export the photo as JPG from your phone's share or export menu, or change the camera format in Settings to Most Compatible.",
  },
  {
    question: "Is the conversion private?",
    answer:
      "Yes. The whole conversion happens in your browser on your device. Nothing is uploaded, and no watermark or stamp is added to the converted image.",
  },
];

export default function ImageConverterPage() {
  return (
    <ToolPage slug="image-converter" steps={steps} faqs={faqs} wide>
      <ImageConverterTool />
    </ToolPage>
  );
}
