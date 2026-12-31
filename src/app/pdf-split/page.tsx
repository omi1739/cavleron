import type { Metadata } from "next";
import { PdfSplitTool } from "@/components/tool/pdf-split-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "PDF Split — Extract Pages, Split by Ranges or One File per Page",
  description:
    "Split a PDF into separate files: extract selected pages, split by page ranges or save pages individually. Pages keep their quality and text stays selectable. Free, private, in your browser.",
  path: "/pdf-split/",
  keywords: ["split pdf", "extract pages from pdf", "pdf splitter", "split pdf by range", "separate pdf pages"],
});

const steps = [
  {
    title: "Add the PDF you want to split",
    body: "Drop a PDF into the box or tap to choose one (up to 100 MB). The file is checked by its contents, opened locally and its pages are previewed as cards. Nothing is uploaded.",
  },
  {
    title: "Choose how to split it",
    body: "Pick Selected pages and tick the pages you want in one new PDF. Or use Ranges and write groups like 1-3, 4-6 to make several PDFs at once. Or use Every N pages to cut the file into equal parts — choose 1 for one PDF per page.",
  },
  {
    title: "Split and download",
    body: "Press Split PDF. Each output file is listed with its page count and size. Download files one at a time or download everything as a ZIP archive.",
  },
];

const faqs = [
  {
    question: "Does splitting reduce PDF quality?",
    answer:
      "No. Pages are copied from the original document into the new files without re-encoding images or text. Text stays selectable and searchable, vectors stay sharp, and bookmarks or links within copied pages are kept by the PDF library. Document-level attachments and form data may not carry over.",
  },
  {
    question: "How do page ranges work?",
    answer:
      "Write ranges separated by commas, for example 1-3, 5, 8-10. Each comma-separated group becomes its own PDF containing those pages in the order written. Open ranges like 3- (page 3 to the end) and -4 (the start to page 4) are also accepted.",
  },
  {
    question: "Can I split a password-protected PDF?",
    answer:
      "Not directly. Encrypted PDFs must be unlocked first — use the PDF Protect tool with the password you are authorised to use to create an unlocked copy, then split that copy. This tool does not ask for or bypass passwords.",
  },
  {
    question: "Are my files sent to a server?",
    answer:
      "No. The PDF is parsed in your browser with PDF.js and split with pdf-lib in a Web Worker. Downloads and the optional ZIP are created on your device. There is no account, no upload and no watermark.",
  },
];

export default function PdfSplitPage() {
  return (
    <ToolPage slug="pdf-split" steps={steps} faqs={faqs} wide>
      <PdfSplitTool />
    </ToolPage>
  );
}
