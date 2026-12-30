import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { StaticPage } from "@/components/static-page";
import { buildMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";

export const metadata: Metadata = buildMetadata({
  title: "Contact",
  description:
    "Get in touch about Student Toolkit — report a bug, suggest a tool, or ask a privacy or intellectual property question.",
  path: "/contact/",
});

export default function ContactPage() {
  return (
    <StaticPage
      eyebrow="Contact"
      title="Tell us what you need."
      intro="Student Toolkit improves fastest when students tell us what is missing, confusing or broken. Bug reports, tool ideas and privacy questions are all welcome."
    >
      <div className="not-prose my-6 rounded-2xl border border-line bg-card p-6 shadow-card">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-brand text-white">
              <Icon name="mail" className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">Email us</p>
              <a
                href={`mailto:${siteConfig.contactEmail}`}
                className="break-all font-display text-2xl font-semibold text-ink underline decoration-brand/30 underline-offset-4 hover:text-brand"
              >
                {siteConfig.contactEmail}
              </a>
            </div>
          </div>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-ink-soft">
          Because this site is static and has no backend, there is no contact form. Email is the most reliable way to
          reach us. We read every message, though replies may take a few days.
        </p>
      </div>

      <h2>What to include</h2>
      <ul>
        <li>
          <strong>Bug report:</strong> the tool name, what you expected, what happened, and (if possible) the device,
          browser version and file type or size. Please do not attach sensitive documents.
        </li>
        <li>
          <strong>Tool suggestion:</strong> the task you are trying to finish, the file format involved, and any size
          requirements you normally face.
        </li>
        <li>
          <strong>Privacy or legal question:</strong> the page or policy you are asking about, so we can point you to the
          right section. I am happy to clarify anything in the <Link href="/privacy/">Privacy Policy</Link> or{" "}
          <Link href="/terms/">Terms of Use</Link>.
        </li>
      </ul>

      <h2>Copyright or removal requests</h2>
      <p>
        We use original templates and properly licensed assets, and we do not bundle university logos without permission.
        If you believe something on the site infringes your rights, email us with details and we will review and act
        promptly.
      </p>

      <h2>Before you write</h2>
      <p>
        Many common questions — whether files are uploaded, which browsers are supported, and how presets are chosen —
        are answered on the <Link href="/#faq">home page FAQ</Link> and in the <Link href="/privacy/">Privacy Policy</Link>.
      </p>
    </StaticPage>
  );
}
