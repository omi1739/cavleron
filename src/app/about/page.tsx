import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { StaticPage } from "@/components/static-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "About",
  description:
    "Student Toolkit is a free, browser-based collection of photo, PDF and study tools made for students in Bangladesh and beyond — no account, no watermark, no upload.",
  path: "/about/",
});

const PRINCIPLES = [
  {
    icon: "shield" as const,
    title: "Private by default",
    body: "Tools run on your device. Files you choose are processed in your browser, not on our servers.",
  },
  {
    icon: "sparkle" as const,
    title: "Free, without catches",
    body: "No account, no subscription, no premium-only features and no forced watermark on your results.",
  },
  {
    icon: "globe" as const,
    title: "Made for real phones",
    body: "Designed mobile-first for the mid-range devices and connections most students actually use.",
  },
  {
    icon: "checker" as const,
    title: "Honest about limits",
    body: "When a target cannot be met or a preset is not verified, we tell you clearly instead of guessing.",
  },
];

export default function AboutPage() {
  return (
    <StaticPage
      eyebrow="About"
      title="Tools that get students unstuck."
      intro="Student Toolkit is a free collection of document, PDF and study tools built for students in Bangladesh and beyond. It exists because small tasks — resizing an admission photo, cleaning a signature, squeezing a file under a form's upload limit — should not cost money or require installing desktop software."
    >
      <h2>Why we are building it</h2>
      <p>
        University applicants, college students and job seekers constantly run into the same handful of requirements:
        a photo at a specific pixel size, a signature on a white background, a PDF under a few hundred kilobytes, or
        several pages combined into one file. Many websites solve these problems by asking you to create an account,
        watermark the result or upload private documents to an unknown server.
      </p>
      <p>
        Student Toolkit takes a different route. Each tool does one job well, runs entirely in your browser and lets you
        download the result without a watermark. The project is developed gradually, release by release, with each
        release tested on real phones before the next one begins.
      </p>

      <div className="not-prose my-8 grid gap-4 sm:grid-cols-2">
        {PRINCIPLES.map((principle) => (
          <div key={principle.title} className="rounded-2xl border border-line bg-card p-5 shadow-card">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand">
              <Icon name={principle.icon} className="h-5 w-5" />
            </span>
            <h3 className="mt-3 text-[15px] font-bold text-ink">{principle.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{principle.body}</p>
          </div>
        ))}
      </div>

      <h2>What is available now</h2>
      <p>
        Release 1 covers the core tools students need most: a photo resizer, signature resizer and cleaner, image
        compression, images-to-PDF, PDF merge, crop and rotate, and an image format converter. Release 2 adds the
        document scanner — camera capture, automatic page-edge detection, perspective correction, clean-up filters,
        multi-page PDF and direct JPG/PNG export — plus an ID card scanner that puts the front and back of a card on one
        page or two. Release 3 brings academic tools: an assignment, lab report and project cover page maker with logo
        upload, A4 PDF/PNG export and in-browser saving, CGPA, GPA and attendance calculators, a class routine maker, a
        study planner, an exam countdown, an assignment deadline tracker, a word counter, a text case converter and a
        citation formatter. The <Link href="/#roadmap">roadmap</Link> shows what is planned next — a poster designer,
        advanced PDF management, and Bangla/English OCR.
      </p>

      <h2>How processing stays on your device</h2>
      <p>
        Modern browsers are capable enough to do serious work locally. Our tools use the Canvas API for pixel work, Web
        Workers to keep heavy processing off the interface thread, and JavaScript PDF libraries that run inside your
        browser. Your files never need to travel over the network. You can read the details in our{" "}
        <Link href="/privacy/">Privacy Policy</Link>.
      </p>
      <p>
        Larger helpers are only downloaded the first time a tool needs them — the PDF page renderer when you preview a
        PDF, and the page-edge detector (OpenCV.js) when you start scanning — so the rest of the site stays fast on
        slower phones.
      </p>

      <h2>Support the project</h2>
      <p>
        Student Toolkit is designed to be sustainable through advertising rather than paid tiers, so every tool stays
        free. In these early releases you will not see ads — we will only add them once the site, its policies and its
        privacy safeguards are ready. The best way to support the project today is simple: use the tools, share them
        with classmates who need them, and send us feedback.
      </p>

      <h2>Get in touch</h2>
      <p>
        Found a bug, have a suggestion, or want a tool that is missing? Visit the <Link href="/contact/">contact page</Link>{" "}
        and tell us what you need. Feedback from real students shapes what gets built next.
      </p>
    </StaticPage>
  );
}
