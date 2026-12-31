import type { Metadata } from "next";
import { PosterDesignerTool } from "@/components/tool/poster-designer-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Poster Designer — Free Event, Club & Seminar Poster Maker",
  description:
    "Design event, seminar, club, workshop, programming contest, hackathon, academic, cultural and social posters in your browser. Edit text, shapes, images and QR codes with layers, snapping, alignment guides and undo/redo, then export PNG, JPG or PDF with no watermark.",
  path: "/poster-designer/",
  keywords: [
    "poster maker",
    "free poster designer",
    "event poster maker",
    "club poster design",
    "seminar poster template",
    "hackathon poster",
  ],
});

const steps = [
  {
    title: "Start from a template or a blank canvas",
    body: "Pick one of nine campus templates — event, seminar, club recruitment, workshop, programming contest, hackathon, academic competition, cultural program or social awareness — or choose a canvas size (A4, A3, social square, story or custom) and build from scratch. Applying a template replaces the layout and can be undone.",
  },
  {
    title: "Add and edit text, shapes, images and QR codes",
    body: "Add headings, paragraphs, rectangles, circles, lines, your own logo or photos, and QR codes that point to a registration link. Click any element on the canvas to change its text, font, size, weight, alignment, colours, opacity, position, size and rotation.",
  },
  {
    title: "Arrange with layers, snapping and guides",
    body: "Drag elements to move them — they snap to the canvas edges, centre lines and other elements with visible alignment guides. Drag the corner handles to resize, the round handle to rotate, use the layer list to hide or reorder elements, and undo or redo anything. Arrow keys nudge the selected element.",
  },
  {
    title: "Export PNG, JPG or PDF",
    body: "Download the finished poster as a PNG or JPG at 1×, 2× or 3× resolution, or as a PDF page sized for A4, A3, social media or your custom dimensions. Everything is rendered in your browser with no watermark and no upload.",
  },
];

const faqs = [
  {
    question: "Is the poster really free and watermark-free?",
    answer:
      "Yes. There is no account, no sign-up, no upload and no watermark. The designer, templates, fonts and QR encoder all run inside your browser, and the exports are generated on your device.",
  },
  {
    question: "Will the PDF have selectable text?",
    answer:
      "No. The PDF export places a high-resolution image of your poster on a correctly sized PDF page, so text, Bangla shaping, colours and shapes look exactly like the canvas preview. If you need editable text in a PDF, create it with the Text to PDF tool instead.",
  },
  {
    question: "Which fonts and images can I use?",
    answer:
      "Text uses the site's self-hosted Manrope, Newsreader and Noto Sans Bengali fonts, which cover Bangla and English. You can upload your own PNG, JPG or WebP logos and photos (up to 20 MB each) — only use images you have permission to reproduce. No university, club or brand logos are bundled.",
  },
  {
    question: "Are my posters saved anywhere?",
    answer:
      "No — the design lives in this browser tab until you close it, so download your poster before leaving. Nothing is uploaded to a server. If you apply a template over existing work, use Undo or keep a downloaded copy first.",
  },
  {
    question: "What do QR codes on a poster do?",
    answer:
      "They encode whatever text or link you type (for example a registration form). The tool previews the encoded content and generates the code locally; always test the printed QR code with a phone before mass-printing.",
  },
];

export default function PosterDesignerPage() {
  return (
    <ToolPage slug="poster-designer" steps={steps} faqs={faqs} wide>
      <PosterDesignerTool />
    </ToolPage>
  );
}
