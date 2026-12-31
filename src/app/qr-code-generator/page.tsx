import type { Metadata } from "next";
import { QrCodeTool } from "@/components/tool/qr-code-tool";
import { ToolPage } from "@/components/tool-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "QR Code Generator — Free PNG & SVG QR Maker",
  description:
    "Create QR codes for links, plain text, Wi-Fi networks, emails and phone numbers with error-correction and colour options. Download crisp PNG or SVG. Free, local and no upload.",
  path: "/qr-code-generator/",
  keywords: ["qr code generator", "free qr maker", "wifi qr code", "svg qr code", "bangla qr code"],
});

const steps = [
  {
    title: "Choose a content type and enter your text",
    body: "Pick Text / URL, Wi-Fi, Email or Phone. The encoded string is always shown below the preview so you can verify exactly what a scanner will read.",
  },
  {
    title: "Adjust error correction and colours",
    body: "Keep dark patterns on a light background for reliable scanning. Choose a higher error-correction level (Q or H) if the code will be printed small or handled often.",
  },
  {
    title: "Download PNG or SVG",
    body: "Save a high-resolution PNG (up to 2,048 px) for slides and social posts, or a vector SVG for crisp printing at any size.",
  },
];

const faqs = [
  {
    question: "Are generated QR codes saved or tracked?",
    answer:
      "No. Everything is generated in your browser memory using an open-source library. Links, text and Wi-Fi passwords never leave your device, and there is no redirect or expiration.",
  },
  {
    question: "Can I encode Bangla text in a QR code?",
    answer:
      "Yes. The generator encodes text in UTF-8, so Bangla and other Unicode scripts work cleanly with modern phone cameras.",
  },
  {
    question: "Why does the tool warn about some URL schemes?",
    answer:
      "Schemes like javascript:, data:, vbscript: and file: can be used to trick people into opening harmful content. Always review the encoded content before printing or sharing a QR code.",
  },
];

export default function QrCodeGeneratorPage() {
  return (
    <ToolPage slug="qr-code-generator" steps={steps} faqs={faqs}>
      <QrCodeTool />
    </ToolPage>
  );
}
