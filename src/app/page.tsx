import type { Metadata } from "next";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { JsonLd } from "@/components/json-ld";
import { ToolCard } from "@/components/tool-card";
import { Badge } from "@/components/ui";
import { faqSchema } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { AVAILABLE_TOOLS, categoryById, categoriesWithAvailableTools, isReleaseLive, RELEASES } from "@/lib/tools";

export const metadata: Metadata = {
  title: {
    absolute: "Student Toolkit — Free Photo, PDF & Student Tools Online",
  },
  description: siteConfig.description,
  alternates: { canonical: `${siteConfig.url}/` },
  openGraph: {
    title: "Student Toolkit — Free Photo, PDF & Student Tools Online",
    description: siteConfig.description,
    url: `${siteConfig.url}/`,
    siteName: siteConfig.name,
    locale: siteConfig.locale,
    type: "website",
    images: [
      {
        url: `${siteConfig.url}/og-image.png`,
        width: 1200,
        height: 630,
        alt: "Student Toolkit — free browser-based tools for students",
      },
    ],
  },
};

const HOME_FAQS = [
  {
    question: "Are these tools really free?",
    answer:
      "Yes. Every tool on Student Toolkit is free to use, with no premium tiers and no forced watermark on your results. The project is designed to be supported by advertising rather than subscriptions or paid features.",
  },
  {
    question: "Do I need an account to use a tool?",
    answer:
      "No. There is no sign-up or login. Open the tool, choose your file and download the result. Everything works without creating an account.",
  },
  {
    question: "Are my files uploaded to a server?",
    answer:
      "No. The tools run entirely in your browser using JavaScript, Canvas and Web Workers, so the files you select are processed on your own device and are not sent to our servers. Because the processing code runs in your browser, keep your browser up to date for the latest security fixes.",
  },
  {
    question: "Which browsers and devices are supported?",
    answer:
      "The tools are built mobile-first and tested for current versions of Chrome, Edge, Firefox and Safari on Android, iPhone and desktop. Very old browsers, or devices with limited memory, may struggle with unusually large files — the tools will tell you clearly when a file is too big.",
  },
  {
    question: "Why do you show presets and limits?",
    answer:
      "Presets and limits exist to keep results predictable. We only list generic size presets unless we can verify a requirement against an official source, and every tool validates file types by their actual contents rather than trusting a file extension.",
  },
];

const TRUST_POINTS: Array<{ icon: IconName; title: string; body: string }> = [
  {
    icon: "lock",
    title: "No account, ever",
    body: "Open a tool and start working. Nothing to sign up for, nothing to remember.",
  },
  {
    icon: "shield",
    title: "Processed on your device",
    body: "Files are handled in your browser with Canvas and Web Workers — not uploaded to us.",
  },
  {
    icon: "sparkle",
    title: "Clean results, no watermark",
    body: "What you download is what you processed. No stamps, no locked features.",
  },
];

const HOW_STEPS = [
  {
    number: "01",
    title: "Choose a file",
    body: "Drag a photo or PDF in, or pick one from your phone. File types are checked by their real contents.",
  },
  {
    number: "02",
    title: "Tune the result",
    body: "Set sizes, crop, clean, compress or reorder pages — with a live preview before anything is final.",
  },
  {
    number: "03",
    title: "Download",
    body: "Save the finished file straight to your device. No email, no queue, no watermark.",
  },
];

export default function HomePage() {
  const groups = categoriesWithAvailableTools();
  const shipped = RELEASES.filter((release) => isReleaseLive(release.number));
  const latestRelease = shipped[shipped.length - 1];
  const extraSlots = (3 - (AVAILABLE_TOOLS.length % 3)) % 3;
  const extraCards = Math.max(extraSlots, 1);

  return (
    <>
      <JsonLd
        data={[
          {
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: siteConfig.name,
            url: siteConfig.url,
            description: siteConfig.description,
            inLanguage: "en",
            publisher: { "@type": "Organization", name: siteConfig.name, url: siteConfig.url },
          },
          faqSchema(HOME_FAQS),
        ]}
      />

      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-line">
        <div
          className="paper-grid pointer-events-none absolute inset-0 opacity-80 [mask-image:linear-gradient(to_bottom,black,transparent_92%)]"
          aria-hidden="true"
        />
        <div className="relative mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pb-16 pt-12 sm:px-8 sm:pb-20 sm:pt-16 lg:grid-cols-[1.06fr_0.94fr] lg:gap-8">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-brand/20 bg-brand-soft/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-deep">
              <span className="h-1.5 w-6 rounded-full bg-accent" aria-hidden="true" />
              Free tools for students
            </p>
            <h1 className="mt-5 font-display text-[2.65rem] font-medium leading-[1.03] tracking-[-0.025em] text-ink sm:text-[3.6rem]">
              The classwork toolkit that lives{" "}
              <span className="relative inline-block italic text-brand">
                in your browser.
                <svg
                  viewBox="0 0 220 10"
                  preserveAspectRatio="none"
                  className="absolute -bottom-1.5 left-0 h-2.5 w-full text-accent"
                  aria-hidden="true"
                >
                  <path d="M3 7c36-5 76-6 110-3 32 3 68 2 104-2" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                </svg>
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-soft sm:text-lg">
              Resize an admission photo, clean a signature, compress an image under 100 KB, merge PDFs or scan a
              document — free, private and built to feel great on your phone.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="#tools"
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-brand px-5 text-[0.95rem] font-semibold text-white shadow-[0_1px_0_rgba(0,0,0,0.14)] transition-colors hover:bg-brand-deep"
              >
                Browse all tools
                <Icon name="arrowRight" className="h-4 w-4" />
              </Link>
              <Link
                href="/photo-resizer/"
                className="inline-flex h-12 items-center gap-2 rounded-lg border border-line-strong bg-card px-5 text-[0.95rem] font-semibold text-ink transition-colors hover:border-ink/30 hover:bg-paper-deep/60"
              >
                <Icon name="resize" className="h-4 w-4 text-brand" />
                Resize a photo
              </Link>
            </div>

            <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-2.5 text-sm text-ink-soft">
              {["No account needed", "No watermarks", "No uploads to us"].map((item) => (
                <li key={item} className="inline-flex items-center gap-2">
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-brand-soft text-brand">
                    <Icon name="check" className="h-3 w-3" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* Hero collage — purely decorative, built from real tool concepts */}
          <div className="relative mx-auto h-[420px] w-full max-w-[470px] sm:h-[460px]" aria-hidden="true">
            <div className="paper-dots absolute inset-4 rounded-[2.6rem] border border-line bg-paper-deep/50 sm:inset-6" />

            {/* Main "recent exports" panel */}
            <div className="absolute left-[4%] top-[11%] w-[70%] -rotate-2 rounded-2xl border border-line bg-card p-4 shadow-lift sm:p-5">
              <div className="flex items-center justify-between border-b border-line pb-3">
                <div className="flex gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-accent" />
                  <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                  <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                </div>
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-faint">Recent exports</span>
              </div>
              <ul className="mt-3.5 space-y-3">
                {[
                  { icon: "resize" as IconName, name: "admission-photo.jpg", meta: "413 × 531 px" },
                  { icon: "signature" as IconName, name: "signature.png", meta: "Transparent · 18 KB" },
                  { icon: "merge" as IconName, name: "assignment-01.pdf", meta: "6 pages merged" },
                ].map((row) => (
                  <li key={row.name} className="flex items-center gap-2.5">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                      <Icon name={row.icon} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-bold text-ink">{row.name}</p>
                      <p className="text-[10px] text-ink-faint">{row.meta}</p>
                    </div>
                    <span className="grid h-6 w-6 place-items-center rounded-full border border-ok/25 bg-ok-soft text-ok">
                      <Icon name="check" className="h-3 w-3" />
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex items-center justify-between rounded-lg bg-brand-soft px-3 py-2 text-[11px] font-semibold text-brand-deep">
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="shield" className="h-3.5 w-3.5" />
                  Processed on this device
                </span>
                <Icon name="check" className="h-3.5 w-3.5" />
              </div>
            </div>

            {/* Photo card */}
            <div className="absolute right-0 top-0 w-[37%] rotate-3 rounded-2xl border border-line bg-card p-2.5 shadow-lift">
              <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-gradient-to-b from-[#c7dfea] to-[#eef4f1]">
                <div className="absolute right-3 top-3 h-7 w-7 rounded-full bg-accent/85" />
                <div className="absolute -bottom-5 left-[-12%] h-24 w-[78%] rounded-[50%] bg-brand/25" />
                <div className="absolute -bottom-7 right-[-18%] h-24 w-[88%] rounded-[50%] bg-brand/70" />
                <div className="absolute left-1/2 top-[32%] h-9 w-9 -translate-x-1/2 rounded-full bg-[#efd0b5]" />
                <div className="absolute left-1/2 top-[55%] h-14 w-[68%] -translate-x-1/2 rounded-t-full bg-ink/85" />
              </div>
              <p className="mt-2 px-1 pb-0.5 font-mono text-[10px] text-ink-soft">413 × 531 px · JPG</p>
            </div>

            {/* Signature card */}
            <div className="absolute bottom-0 left-0 w-[54%] -rotate-3 rounded-2xl border border-line bg-card p-3 shadow-lift">
              <div className="checkerboard flex h-20 items-center justify-center rounded-lg border border-line px-3">
                <svg viewBox="0 0 170 50" className="h-12 w-full text-ink" fill="none">
                  <path
                    d="M6 36c10-22 16-28 20-26s-4 24 4 25 12-22 18-21 0 17 7 18 12-15 18-14 0 12 8 11 8-10 16-12 10 4 16 1 12-8 19-7"
                    stroke="currentColor"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                  />
                  <path d="M92 43h68" stroke="#0c6b52" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="2 5" />
                </svg>
              </div>
              <p className="mt-2 px-1 font-mono text-[10px] text-ink-soft">signature.png · cleaned</p>
            </div>

            {/* Free badge */}
            <div className="absolute right-[6%] top-[58%] grid h-20 w-20 rotate-6 place-items-center rounded-full border-2 border-dashed border-accent bg-card text-center shadow-card sm:h-24 sm:w-24">
              <span className="font-display text-[15px] font-semibold italic leading-tight text-ink sm:text-lg">
                100%
                <br />
                free
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ── Tools grid ───────────────────────────────────────────────────── */}
      <section id="tools" className="scroll-mt-20">
        <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">
                {latestRelease ? `Release ${latestRelease.number} · ${latestRelease.title}` : "Free tools"}
              </p>
              <h2 className="mt-2 font-display text-4xl font-medium tracking-[-0.02em] text-ink sm:text-[2.6rem] sm:leading-[1.1]">
                {AVAILABLE_TOOLS.length} tools, ready right now.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-ink-soft">
              Each tool does one job properly and runs entirely on your device. More tools arrive one release at a
              time — see the roadmap below.
            </p>
          </div>

          <div className="mt-10 space-y-12">
            {groups.map(({ category, tools }) => (
              <div key={category.id}>
                <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                  <h3 className="font-display text-2xl font-semibold tracking-[-0.01em] text-ink">{category.name}</h3>
                  <p className="text-sm text-ink-faint">{category.tagline}</p>
                </div>
                <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {tools.map((tool) => (
                    <ToolCard key={tool.slug} tool={tool} showCategory={category.id === "pdf" ? false : true} />
                  ))}
                  {category.id === "pdf" &&
                    Array.from({ length: groups[0].tools.length - tools.length }).map((_, index) => (
                      <Link
                        key={`filler-${index}`}
                        href="#roadmap"
                        className="group flex h-full min-h-[220px] flex-col items-start justify-between rounded-2xl border border-dashed border-line-strong bg-paper-deep/30 p-5 transition-colors hover:border-brand/40 hover:bg-brand-soft/30"
                      >
                        <div>
                          <span className="grid h-11 w-11 place-items-center rounded-xl border border-dashed border-line-strong bg-paper text-ink-faint transition-colors group-hover:border-brand/40 group-hover:text-brand">
                            <Icon name="plus" className="h-5 w-5" />
                          </span>
                          <h3 className="mt-4 font-display text-xl font-semibold text-ink-soft">More tools on the way</h3>
                          <p className="mt-2 text-sm leading-relaxed text-ink-faint">
                            PDF splitting, compression, page management and more are planned for Release 5.
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand">
                          See the roadmap
                          <Icon name="arrowRight" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </Link>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Privacy band ─────────────────────────────────────────────────── */}
      <section className="bg-brand-deep text-paper">
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-5 py-12 sm:px-8 sm:py-14 lg:grid-cols-[0.9fr_1.4fr] lg:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">Private by design</p>
            <h2 className="mt-2 font-display text-3xl font-medium leading-tight tracking-[-0.015em] sm:text-4xl">
              Your files stay on your device.
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-paper/75">
              Signatures, ID photos and admission documents are sensitive. That is why our tools process them locally
              in your browser instead of sending them to a server.
            </p>
            <Link
              href="/privacy/"
              className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-accent underline decoration-accent/40 underline-offset-4 hover:text-white"
            >
              Read the privacy policy
              <Icon name="arrowRight" className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {TRUST_POINTS.map((point) => (
              <div key={point.title} className="rounded-2xl border border-white/12 bg-white/[0.06] p-4">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-paper/10 text-accent">
                  <Icon name={point.icon} className="h-[18px] w-[18px]" />
                </span>
                <h3 className="mt-3 text-[15px] font-bold text-paper">{point.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-paper/70">{point.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────────────────── */}
      <section className="border-b border-line bg-card/60">
        <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">How it works</p>
            <h2 className="mt-2 font-display text-4xl font-medium tracking-[-0.02em] text-ink sm:text-[2.5rem] sm:leading-[1.1]">
              Pick a tool. Drop a file. Download.
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-ink-soft sm:text-base">
              No installs, no sign-up forms and no waiting in upload queues. Everything happens on this page, in
              seconds.
            </p>
          </div>

          <ol className="mt-10 grid gap-4 md:grid-cols-3">
            {HOW_STEPS.map((step) => (
              <li key={step.number} className="relative rounded-2xl border border-line bg-paper p-6 shadow-card">
                <span className="font-mono text-xs font-semibold tracking-[0.18em] text-brand">{step.number}</span>
                <h3 className="mt-3 font-display text-2xl font-semibold tracking-[-0.01em] text-ink">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ── Roadmap ──────────────────────────────────────────────────────── */}
      <section id="roadmap" className="scroll-mt-20">
        <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">Roadmap</p>
              <h2 className="mt-2 font-display text-4xl font-medium tracking-[-0.02em] text-ink sm:text-[2.5rem] sm:leading-[1.1]">
                Built one solid release at a time.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-relaxed text-ink-soft">
              Every release is tested on real phones before work starts on the next. Here is what is planned after the
              core tools.
            </p>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {RELEASES.map((release) => {
              const live = isReleaseLive(release.number);
              return (
                <article
                  key={release.number}
                  className={
                    live
                      ? "flex flex-col rounded-2xl border border-brand/30 bg-brand-soft/45 p-6"
                      : "flex flex-col rounded-2xl border border-line bg-card p-6 shadow-card"
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-ink-faint">
                      Release {release.number}
                    </span>
                    <Badge tone={live ? "ok" : "neutral"}>{live ? "Available now" : "Planned"}</Badge>
                  </div>
                  <h3 className="mt-3 font-display text-[26px] font-semibold leading-tight tracking-[-0.01em] text-ink">
                    {release.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-soft">{release.summary}</p>
                  <ul className="mt-4 space-y-2">
                    {release.highlights.map((highlight) => (
                      <li key={highlight} className="flex gap-2 text-[13px] leading-relaxed text-ink-soft">
                        <span
                          className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${live ? "bg-brand" : "bg-accent"}`}
                          aria-hidden="true"
                        />
                        {highlight}
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
          <p className="mt-6 text-xs leading-relaxed text-ink-faint">
            Roadmap items describe planned work and may change as testing reveals better ways to build them. Nothing
            in the roadmap is a paid tier — every planned tool will also be free.
          </p>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────────────────── */}
      <section id="faq" className="scroll-mt-20 border-t border-line bg-card/60">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-16 sm:px-8 sm:py-20 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">Common questions</p>
            <h2 className="mt-2 font-display text-4xl font-medium tracking-[-0.02em] text-ink sm:text-[2.5rem] sm:leading-[1.1]">
              Good to know before you start.
            </h2>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-ink-soft">
              Still curious? Read more <Link href="/about/" className="font-semibold text-brand underline decoration-brand/30 underline-offset-4 hover:text-brand-deep">about the project</Link> or get in touch.
            </p>
          </div>
          <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-paper">
            {HOME_FAQS.map((faq) => (
              <details key={faq.question} className="group px-5 py-4 sm:px-6">
                <summary className="flex list-none items-center justify-between gap-4 rounded text-[15px] font-bold text-ink">
                  {faq.question}
                  <Icon name="chevronDown" className="h-4 w-4 shrink-0 text-ink-faint transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-ink-soft">{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
