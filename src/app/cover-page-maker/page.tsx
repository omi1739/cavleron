import type { Metadata } from "next";
import { CoverPageTool } from "@/components/tool/cover-page-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Cover Page Maker — Assignment, Lab Report & Project Cover Pages",
  description:
    "Make a clean assignment, lab report or project cover page with your university, course, student and teacher details, your own logo and Bangla or English text. Download as an A4 PDF or PNG — free and no watermark.",
  path: "/cover-page-maker/",
  keywords: ["assignment cover page", "lab report cover page", "cover page maker", "project cover page", "university cover page"],
});

const steps = [
  {
    title: "Pick the document type",
    body: "Choose Assignment, Lab report, Project report or Custom. The main title is filled in for you and you can overwrite it. Fill in the university, department, course, student, teacher and date fields — leave any field empty and it is simply left off the page.",
  },
  {
    title: "Add your logo and choose the look",
    body: "Upload your own university or club logo (PNG, JPG or WebP), size it and align it. Pick a template, accent and text colour, a serif, sans or mixed font, the alignment and a border. Bangla and English text render in the page's own fonts.",
  },
  {
    title: "Download the PDF or PNG",
    body: "Check the live A4 preview, then download a one-page A4 PDF or a PNG image at full resolution — both are made in your browser with no watermark. The PDF prints exactly as the preview looks.",
  },
  {
    title: "Save or back up your design",
    body: "Save designs in this browser to reopen and edit later, export a design as a .json backup file, and import it on another device. Imported files are strictly checked before they are opened.",
  },
];

const faqs = [
  {
    question: "Can I write the cover page in Bangla?",
    answer:
      "Yes. Type Bangla into any field — the renderer uses the site's Noto Sans Bengali font, which shapes Bangla correctly, and the PDF embeds the drawn page so the Bangla looks the same in the downloaded file.",
  },
  {
    question: "Is the cover page PDF editable text?",
    answer:
      "No — the cover is drawn on a canvas first (so Bangla, colours and the layout are exact) and saved as a crisp image on an A4 page. Everything you need to change lives in the form, so edit there and download again.",
  },
  {
    question: "Where are my saved designs stored?",
    answer:
      "Only in this browser, using IndexedDB. Nothing is uploaded. Browser storage is not encrypted, so avoid saving sensitive personal details on a shared or public device; use Export backup to keep a copy you control.",
  },
  {
    question: "Can I use my university's logo?",
    answer:
      "Only if you are allowed to. Uploading your own file stays in your browser, but reproducing an official logo may need permission — this tool does not bundle any university logos.",
  },
];

export default function CoverPageMakerPage() {
  return (
    <ToolPage slug="cover-page-maker" steps={steps} faqs={faqs} wide>
      <CoverPageTool />
    </ToolPage>
  );
}
