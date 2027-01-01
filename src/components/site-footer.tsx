import Link from "next/link";
import { FOOTER_TOOL_LINKS, siteConfig } from "@/lib/site";
import { Icon } from "./icons";
import { LogoMark } from "./logo";

export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-20 border-t border-line bg-footer text-footer-ink">
      <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-16">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <div className="flex items-center gap-2.5">
              <LogoMark />
              <span className="font-display text-2xl font-semibold tracking-tight text-footer-ink">Student Toolkit</span>
            </div>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-footer-ink/70">
              Everyday document, PDF and study tools for students in Bangladesh and beyond — free to use, right in
              your browser.
            </p>
            <p className="mt-4 inline-flex items-start gap-2 rounded-xl border border-footer-ink/10 bg-footer-ink/[0.04] px-3 py-2.5 text-xs leading-relaxed text-footer-ink/75">
              <Icon name="shield" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>
                Files you open in our tools are processed on your device. No account is needed and nothing is uploaded
                to our servers.
              </span>
            </p>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-footer-ink/50">Tools</h2>
            <ul className="mt-4 space-y-2.5">
              {FOOTER_TOOL_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-sm text-footer-ink/80 transition-colors hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/#tools" className="text-sm font-semibold text-accent transition-colors hover:text-white">
                  See all tools →
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-footer-ink/50">Company</h2>
            <ul className="mt-4 space-y-2.5">
              <li>
                <Link href="/about/" className="text-sm text-footer-ink/80 transition-colors hover:text-white">
                  About
                </Link>
              </li>
              <li>
                <Link href="/contact/" className="text-sm text-footer-ink/80 transition-colors hover:text-white">
                  Contact
                </Link>
              </li>
              <li>
                <Link href="/privacy/" className="text-sm text-footer-ink/80 transition-colors hover:text-white">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms/" className="text-sm text-footer-ink/80 transition-colors hover:text-white">
                  Terms of Use
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-footer-ink/10 pt-6 text-xs text-footer-ink/55 sm:flex-row sm:items-center sm:justify-between">
          <p>© {year} {siteConfig.name}. Built for students, free to use.</p>
          <p>No account · No watermark · No upload</p>
        </div>
      </div>
    </footer>
  );
}
