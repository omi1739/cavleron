export const siteConfig = {
  name: "Student Toolkit",
  tagline: "Free document, PDF & student productivity tools",
  description:
    "Free browser-based tools for students: resize photos and signatures, compress images, convert formats, merge PDFs and create documents. No account, no watermark, no upload.",
  url: (process.env.NEXT_PUBLIC_SITE_URL || "https://student-toolkit.pages.dev").replace(/\/+$/, ""),
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "hello@studenttoolkit.example",
  locale: "en_US",
  language: "en",
} as const;

export const NAV_LINKS = [
  { href: "/#tools", label: "All tools" },
  { href: "/about/", label: "About" },
  { href: "/privacy/", label: "Privacy" },
] as const;

export const FOOTER_TOOL_LINKS = [
  { href: "/document-scanner/", label: "Document Scanner" },
  { href: "/id-card-scanner/", label: "ID Card Scanner" },
  { href: "/cover-page-maker/", label: "Cover Page Maker" },
  { href: "/cgpa-calculator/", label: "CGPA Calculator" },
  { href: "/word-counter/", label: "Word Counter" },
  { href: "/citation-formatter/", label: "Citation Formatter" },
  { href: "/photo-resizer/", label: "Photo Resizer" },
  { href: "/signature-resizer/", label: "Signature Resizer" },
  { href: "/image-compress/", label: "Image Compression" },
  { href: "/image-to-pdf/", label: "Images to PDF" },
  { href: "/pdf-merge/", label: "PDF Merge" },
  { href: "/crop-rotate/", label: "Crop & Rotate" },
  { href: "/image-converter/", label: "Image Converter" },
  { href: "/ocr/", label: "OCR (Bangla & English)" },
  { href: "/qr-code-generator/", label: "QR Code Generator" },
  { href: "/text-to-pdf/", label: "Text to PDF" },
] as const;
