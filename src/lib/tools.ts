import type { IconName } from "@/components/icons";

export type CategoryId = "image" | "scanner" | "pdf" | "student" | "design" | "utilities";
export type ReleaseNumber = 1 | 2 | 3 | 4 | 5 | 6;
export type ToolStatus = "available" | "planned";

export interface ToolDefinition {
  slug: string;
  name: string;
  /** One-sentence description used on cards and in meta descriptions. */
  description: string;
  category: CategoryId;
  release: ReleaseNumber;
  status: ToolStatus;
  icon: IconName;
  /** Extra search terms (used internally / for future search). */
  keywords?: string[];
  featured?: boolean;
}

export interface CategoryDefinition {
  id: CategoryId;
  name: string;
  shortName: string;
  tagline: string;
}

export const CATEGORIES: CategoryDefinition[] = [
  {
    id: "image",
    name: "Image & Photo Tools",
    shortName: "Image & Photo",
    tagline: "Resize, clean, compress and convert photos, signatures and graphics.",
  },
  {
    id: "scanner",
    name: "Document Scanner",
    shortName: "Scanner",
    tagline: "Turn phone photos into clean, readable PDF documents.",
  },
  {
    id: "pdf",
    name: "PDF Tools",
    shortName: "PDF",
    tagline: "Merge, split, compress and organise PDF files.",
  },
  {
    id: "student",
    name: "Student Productivity",
    shortName: "Study Tools",
    tagline: "Cover pages, calculators, routines, planners and writing helpers.",
  },
  {
    id: "design",
    name: "Poster & Graphic Designer",
    shortName: "Designer",
    tagline: "Event posters and graphics for campus life.",
  },
  {
    id: "utilities",
    name: "Utilities & OCR",
    shortName: "Utilities",
    tagline: "QR codes, barcodes, text recognition and file inspectors.",
  },
];

export const categoryById = (id: CategoryId): CategoryDefinition =>
  CATEGORIES.find((category) => category.id === id) ?? CATEGORIES[0];

/** Icon shown next to each category in the directory, header menu and category pages. */
export const CATEGORY_ICON: Record<CategoryId, IconName> = {
  image: "resize",
  scanner: "scan",
  pdf: "merge",
  student: "cover",
  design: "poster",
  utilities: "ocr",
};

export const RELEASES: Array<{
  number: ReleaseNumber;
  title: string;
  summary: string;
  highlights: string[];
}> = [
  {
    number: 1,
    title: "Core Tools",
    summary: "The everyday image and PDF essentials, polished for phones first.",
    highlights: [
      "Photo resizer & crop/rotate",
      "Signature resizer & cleaner",
      "Image compression",
      "Format converter",
      "Images to PDF",
      "PDF merge",
    ],
  },
  {
    number: 2,
    title: "Document Scanner",
    summary: "A full camera-to-PDF scanning workflow that runs in the browser.",
    highlights: [
      "Camera capture & gallery import",
      "Edge detection & perspective correction",
      "Clean-up filters & shadow reduction",
      "Multi-page PDF export",
      "ID card & book/receipt modes",
    ],
  },
  {
    number: 3,
    title: "Student Productivity",
    summary: "Academic cover pages, calculators, planners and writing utilities.",
    highlights: [
      "Assignment, lab & project cover pages",
      "Local design saving & backup files",
      "CGPA, GPA & attendance calculators",
      "Routine, planner & deadline tracker",
      "Word counter, case converter & citations",
    ],
  },
  {
    number: 4,
    title: "Poster Designer",
    summary: "A template-driven graphic editor for university events and clubs.",
    highlights: [
      "Event, seminar & club templates",
      "Text, images, shapes & QR codes",
      "Layers, snapping & alignment guides",
      "Undo / redo and duplication",
      "PNG, JPG and PDF print exports",
    ],
  },
  {
    number: 5,
    title: "Advanced PDF Management",
    summary: "Deeper control over PDF pages, output size and protection.",
    highlights: [
      "PDF split & page management",
      "Better compression & PDF to image",
      "Page numbers & watermarks",
      "Annotations & signatures",
      "Password protection (authorised use)",
    ],
  },
  {
    number: 6,
    title: "OCR & Advanced Utilities",
    summary: "Text recognition and extra generators to round out the toolkit.",
    highlights: [
      "Bangla & English OCR",
      "Text to PDF and text to image",
      "QR code & barcode generators",
      "Blank page detector & PDF insights",
      "Image metadata & page-size checkers",
    ],
  },
];

const TOOL_LIST: ToolDefinition[] = [
  // ── Release 1 — available ────────────────────────────────────────────────
  {
    slug: "photo-resizer",
    name: "Photo Resizer",
    description:
      "Resize a photo to exact pixel dimensions, a percentage or a preset while keeping the aspect ratio or cropping to fit.",
    category: "image",
    release: 1,
    status: "available",
    icon: "resize",
    featured: true,
    keywords: ["resize image", "resize photo online", "passport size photo", "pixel dimensions"],
  },
  {
    slug: "signature-resizer",
    name: "Signature Resizer & Cleaner",
    description:
      "Clean a handwritten signature, remove paper background to white or transparent, auto-crop and resize it for forms.",
    category: "image",
    release: 1,
    status: "available",
    icon: "signature",
    featured: true,
    keywords: ["signature resize", "signature background remover", "transparent signature"],
  },
  {
    slug: "image-compress",
    name: "Image Compression",
    description:
      "Compress JPG, PNG and WebP images by quality or toward a target file size, with side-by-side previews for every file.",
    category: "image",
    release: 1,
    status: "available",
    icon: "compress",
    featured: true,
    keywords: ["compress image to 100kb", "reduce image size", "compress jpg", "compress png"],
  },
  {
    slug: "image-to-pdf",
    name: "Images to PDF",
    description:
      "Scan documents with your camera — one page at a time, in a batch, or hands-free with Auto capture — or combine several photos into one tidy PDF with control over page size, orientation, margins and image quality.",
    category: "pdf",
    release: 1,
    status: "available",
    icon: "imageToPdf",
    featured: true,
    keywords: ["image to pdf", "jpg to pdf", "multiple images to pdf", "scan to pdf"],
  },
  {
    slug: "image-converter",
    name: "Image Format Converter",
    description:
      "Convert images between JPG, PNG and WebP. Transparency is flattened onto a colour you choose when the target format needs it.",
    category: "image",
    release: 1,
    status: "available",
    icon: "convert",
    keywords: ["jpg to png", "png to jpg", "webp converter"],
  },
  {
    slug: "crop-rotate",
    name: "Crop & Rotate Image",
    description:
      "Crop, straighten, rotate and flip a photo with a live preview, then download it in the format you need.",
    category: "image",
    release: 1,
    status: "available",
    icon: "crop",
    keywords: ["crop image online", "rotate image", "flip photo"],
  },
  {
    slug: "pdf-merge",
    name: "PDF Merge",
    description:
      "Combine multiple PDFs into one file. Preview every page, change the order, rotate or remove pages before you export.",
    category: "pdf",
    release: 1,
    status: "available",
    icon: "merge",
    featured: true,
    keywords: ["merge pdf", "combine pdf files", "join pdf online"],
  },

  // ── Release 2 — Document Scanner ─────────────────────────────────────────
  {
    slug: "document-scanner",
    name: "Document Scanner",
    description:
      "Scan documents with your phone camera or gallery, detect page edges, fix perspective and export clean PDFs.",
    category: "scanner",
    release: 2,
    status: "available",
    icon: "scan",
    featured: true,
    keywords: ["document scanner online", "scan to pdf", "camscanner alternative", "free document scanner"],
  },
  {
    slug: "id-card-scanner",
    name: "ID Card Scanner",
    description:
      "Capture the front and back of an ID card and place both sides neatly on one PDF page or on separate pages.",
    category: "scanner",
    release: 2,
    status: "available",
    icon: "idCard",
    keywords: ["id card to pdf", "nid scanner", "student id scan", "id card front back pdf"],
  },

  // ── Release 3 — Student Productivity ─────────────────────────────────────
  {
    slug: "cover-page-maker",
    name: "Cover Page Maker",
    description:
      "Create university assignment, lab report and project cover pages with your logo, course details and Bangla or English text.",
    category: "student",
    release: 3,
    status: "available",
    icon: "cover",
    keywords: ["assignment cover page", "lab report cover page", "cover page maker"],
  },
  {
    slug: "cgpa-calculator",
    name: "CGPA Calculator",
    description: "Work out your semester-wise CGPA with credit-weighted grade points.",
    category: "student",
    release: 3,
    status: "available",
    icon: "calculator",
  },
  {
    slug: "gpa-calculator",
    name: "GPA Calculator",
    description: "Calculate your GPA for a single term from grades and credit hours.",
    category: "student",
    release: 3,
    status: "available",
    icon: "calculator",
  },
  {
    slug: "attendance-calculator",
    name: "Attendance Calculator",
    description: "Check your attendance percentage and see how many classes you can still miss.",
    category: "student",
    release: 3,
    status: "available",
    icon: "calendarCheck",
  },
  {
    slug: "routine-maker",
    name: "Class Routine Maker",
    description: "Build a clean weekly class routine you can save as an image or PDF.",
    category: "student",
    release: 3,
    status: "available",
    icon: "calendar",
  },
  {
    slug: "study-planner",
    name: "Study Planner",
    description: "Plan your week with a simple study timetable and study-session planner.",
    category: "student",
    release: 3,
    status: "available",
    icon: "notebook",
  },
  {
    slug: "exam-countdown",
    name: "Exam Countdown",
    description: "Track upcoming exams with a live countdown and personal task checklist.",
    category: "student",
    release: 3,
    status: "available",
    icon: "timer",
  },
  {
    slug: "deadline-tracker",
    name: "Assignment Deadline Tracker",
    description: "Keep assignment deadlines in one place and see what needs attention first.",
    category: "student",
    release: 3,
    status: "available",
    icon: "listCheck",
  },
  {
    slug: "word-counter",
    name: "Word Counter",
    description: "Count words, characters, sentences and paragraphs as you type.",
    category: "student",
    release: 3,
    status: "available",
    icon: "writing",
  },
  {
    slug: "case-converter",
    name: "Text Case Converter",
    description: "Switch text between uppercase, lowercase, title case, sentence case and more.",
    category: "student",
    release: 3,
    status: "available",
    icon: "text",
  },
  {
    slug: "citation-formatter",
    name: "Citation Formatter",
    description: "Format references in common academic styles and review them before copying.",
    category: "student",
    release: 3,
    status: "available",
    icon: "book",
  },

  // ── Release 4 — Poster Designer ──────────────────────────────────────────
  {
    slug: "poster-designer",
    name: "Poster Designer",
    description:
      "Design seminar, club event, workshop and social media posters with editable templates, shapes, images and QR codes.",
    category: "design",
    release: 4,
    status: "available",
    icon: "poster",
    keywords: ["poster maker", "event poster", "club poster design"],
  },

  // ── Release 5 — Advanced PDF Management ──────────────────────────────────
  {
    slug: "pdf-split",
    name: "PDF Split",
    description: "Extract selected pages, split by page ranges or save each page as its own PDF.",
    category: "pdf",
    release: 5,
    status: "available",
    icon: "split",
  },
  {
    slug: "pdf-compress",
    name: "PDF Compression",
    description: "Reduce PDF size toward a target while keeping text selectable wherever possible.",
    category: "pdf",
    release: 5,
    status: "available",
    icon: "compress",
  },
  {
    slug: "pdf-to-image",
    name: "PDF to Image",
    description: "Convert PDF pages to JPG or PNG at the resolution you choose.",
    category: "pdf",
    release: 5,
    status: "available",
    icon: "pdfImage",
  },
  {
    slug: "pdf-page-manager",
    name: "PDF Page Manager",
    description: "Reorder, rotate, delete, duplicate, extract and add blank pages to a PDF.",
    category: "pdf",
    release: 5,
    status: "available",
    icon: "pages",
  },
  {
    slug: "pdf-annotate",
    name: "PDF Annotate & Watermark",
    description: "Add text, page numbers, watermarks, shapes and signatures to a PDF.",
    category: "pdf",
    release: 5,
    status: "available",
    icon: "annotate",
  },
  {
    slug: "pdf-protect",
    name: "PDF Protect",
    description: "Password-protect a PDF or remove a password where you are authorised to do so.",
    category: "pdf",
    release: 5,
    status: "available",
    icon: "lock",
  },
  {
    slug: "pdf-insights",
    name: "PDF Inspector",
    description: "View PDF metadata and page sizes, and detect blank pages.",
    category: "pdf",
    release: 5,
    status: "available",
    icon: "info",
  },

  // ── Release 6 — OCR & Advanced Utilities ─────────────────────────────────
  {
    slug: "ocr",
    name: "OCR — Image & PDF to Text",
    description:
      "Recognise Bangla and English text from images or scanned PDF pages, review the result and export it.",
    category: "utilities",
    release: 6,
    status: "available",
    icon: "ocr",
    keywords: ["bangla ocr", "english ocr", "image to text", "pdf text extraction"],
  },
  {
    slug: "qr-code-generator",
    name: "QR Code Generator",
    description: "Create QR codes for links, text and contact details after previewing the encoded content.",
    category: "utilities",
    release: 6,
    status: "available",
    icon: "qr",
  },
  {
    slug: "barcode-generator",
    name: "Barcode Generator",
    description: "Generate common barcode formats and download them as images.",
    category: "utilities",
    release: 6,
    status: "available",
    icon: "barcode",
  },
  {
    slug: "text-to-pdf",
    name: "Text to PDF",
    description: "Turn notes or documents into a PDF with Bangla and English text support.",
    category: "utilities",
    release: 6,
    status: "available",
    icon: "file",
  },
  {
    slug: "text-to-image",
    name: "Text to Image",
    description: "Render short notes or quotes as a downloadable image.",
    category: "utilities",
    release: 6,
    status: "available",
    icon: "image",
  },
  {
    slug: "image-metadata",
    name: "Image Metadata & Resolution Checker",
    description: "Inspect an image's pixel dimensions, format, file size and embedded metadata.",
    category: "utilities",
    release: 6,
    status: "available",
    icon: "checker",
  },
];

export const TOOLS: ToolDefinition[] = TOOL_LIST;

export function getTool(slug: string): ToolDefinition {
  const tool = TOOLS.find((item) => item.slug === slug);
  if (!tool) throw new Error(`Unknown tool: ${slug}`);
  return tool;
}

export function findTool(slug: string): ToolDefinition | undefined {
  return TOOLS.find((item) => item.slug === slug);
}

export const AVAILABLE_TOOLS = TOOLS.filter((tool) => tool.status === "available");

/** True when at least one tool of that release has shipped. */
export function isReleaseLive(release: ReleaseNumber): boolean {
  return TOOLS.some((tool) => tool.release === release && tool.status === "available");
}

/** Releases that are still entirely planned, in roadmap order. */
export function plannedReleases(): typeof RELEASES {
  return RELEASES.filter((release) => !isReleaseLive(release.number));
}

export function toolsByCategory(category: CategoryId): ToolDefinition[] {
  return TOOLS.filter((tool) => tool.category === category);
}

export function availableToolsByCategory(category: CategoryId): ToolDefinition[] {
  return AVAILABLE_TOOLS.filter((tool) => tool.category === category);
}

export function plannedToolsByRelease(release: ReleaseNumber): ToolDefinition[] {
  return TOOLS.filter((tool) => tool.release === release && tool.status === "planned");
}

export function categoriesWithAvailableTools(): Array<{
  category: CategoryDefinition;
  tools: ToolDefinition[];
}> {
  return CATEGORIES.map((category) => ({
    category,
    tools: availableToolsByCategory(category.id),
  })).filter((group) => group.tools.length > 0);
}

/** Tools from the same category first, then other available tools. */
export function relatedTools(slug: string, limit = 4): ToolDefinition[] {
  const current = findTool(slug);
  if (!current) return AVAILABLE_TOOLS.slice(0, limit);
  const others = AVAILABLE_TOOLS.filter((tool) => tool.slug !== slug);
  const same = others.filter((tool) => tool.category === current.category);
  const rest = others.filter((tool) => tool.category !== current.category);
  return [...same, ...rest].slice(0, limit);
}
