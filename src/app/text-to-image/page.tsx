import type { Metadata } from "next";
import { TextToImageTool } from "@/components/tool/text-to-image-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Text to Image — Create Quote & Notice Images (English & Bangla)",
  description:
    "Turn short notes, quotes and announcements into clean downloadable PNG, JPG or WebP images with English and Bangla fonts, presets and colour themes.",
  path: "/text-to-image/",
  keywords: ["text to image", "quote image maker", "bangla text to image", "notice image generator"],
});

const steps = [
  {
    title: "Write your text and optional footer",
    body: "Type or paste English, Bangla or mixed text. Add a short footer caption for attribution or an event name if needed.",
  },
  {
    title: "Pick a size, font and theme",
    body: "Choose Square, Story, Wide, A4 or custom dimensions. Adjust font style, size, line height, alignment, padding and colours with the live preview.",
  },
  {
    title: "Download PNG, JPG or WebP",
    body: "Export directly from the browser canvas with no watermark and no upload.",
  },
];

const faqs = [
  {
    question: "Does it support Bangla text properly?",
    answer:
      "Yes. It uses the locally hosted Noto Sans Bengali font so Bangla text renders cleanly in the preview and in the exported image.",
  },
  {
    question: "Which format should I choose?",
    answer:
      "PNG gives the sharpest text edges. JPG or WebP creates smaller files if you are sharing over chat or slow mobile data.",
  },
];

export default function TextToImagePage() {
  return (
    <ToolPage slug="text-to-image" steps={steps} faqs={faqs}>
      <TextToImageTool />
    </ToolPage>
  );
}
