import type { Metadata } from "next";
import Link from "next/link";
import { StaticPage } from "@/components/static-page";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Contact",
  description:
    "How to report a bug, suggest a tool, or ask a question about Student Toolkit.",
  path: "/contact/",
});

export default function ContactPage() {
  return (
    <StaticPage
      eyebrow="Contact"
      title="Tell us what you need."
      intro="Student Toolkit is a static, browser-based toolkit with no backend, no accounts, and no built-in contact form."
    >
      <h2>What to include in feedback</h2>
      <ul>
        <li>
          <strong>Bug report:</strong> the tool name, what you expected, what happened, and (if possible) the device,
          browser version and file type or size. Please do not share sensitive documents.
        </li>
        <li>
          <strong>Tool suggestion:</strong> the task you are trying to finish, the file format involved, and any size
          requirements you normally face.
        </li>
        <li>
          <strong>Privacy or legal question:</strong> the page or policy you are asking about, so we can point you to the
          right section in the <Link href="/privacy/">Privacy Policy</Link> or{" "}
          <Link href="/terms/">Terms of Use</Link>.
        </li>
      </ul>

      <h2>Before you write</h2>
      <p>
        Many common questions — whether files are uploaded, which browsers are supported, and how presets are chosen —
        are answered on the <Link href="/#faq">home page FAQ</Link> and in the <Link href="/privacy/">Privacy Policy</Link>.
      </p>
    </StaticPage>
  );
}
