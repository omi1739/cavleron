import type { Metadata } from "next";
import { BarcodeTool } from "@/components/tool/barcode-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Barcode Generator — Code 128, Code 39, EAN-13, UPC-A & More",
  description:
    "Generate clean Code 128, Code 39, EAN-13, EAN-8, UPC-A and ITF-14 barcodes with automatic check-digit calculation. Download as SVG or high-resolution PNG in your browser.",
  path: "/barcode-generator/",
  keywords: ["barcode generator", "code 128 generator", "ean 13 barcode", "upc-a generator", "free barcode svg"],
});

const steps = [
  {
    title: "Select a barcode format",
    body: "Use Code 128 for general labels and IDs, Code 39 for uppercase alphanumeric codes, or EAN-13 / EAN-8 / UPC-A / ITF-14 for retail and carton numbers.",
  },
  {
    title: "Enter the value",
    body: "The tool validates your input before drawing. For EAN, UPC and ITF-14 you can omit the last check digit and it will be calculated automatically.",
  },
  {
    title: "Customise and download",
    body: "Adjust bar thickness, height, margin, label font and colours, then download a crisp SVG for print or a 3× PNG for documents.",
  },
];

const faqs = [
  {
    question: "Can I put Bangla text in a barcode?",
    answer:
      "Standard 1D barcode formats like Code 128 and EAN only support ASCII characters or digits. For Bangla or Unicode text, use the QR Code Generator instead.",
  },
  {
    question: "What if I type the wrong check digit?",
    answer:
      "For EAN-13, EAN-8, UPC-A and ITF-14, the tool checks the GS1 modulo-10 check digit and tells you the exact digit it expected — or enter one fewer digit to let it calculate it for you.",
  },
  {
    question: "Will scanners read a coloured barcode?",
    answer:
      "Most scanners work best with dark bars on a light background and a generous quiet margin around the bars. Test a printed copy before printing in bulk.",
  },
];

export default function BarcodeGeneratorPage() {
  return (
    <ToolPage slug="barcode-generator" steps={steps} faqs={faqs}>
      <BarcodeTool />
    </ToolPage>
  );
}
