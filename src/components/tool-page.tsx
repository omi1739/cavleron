import Link from "next/link";
import type { ReactNode } from "react";
import { breadcrumbSchema, faqSchema, webAppSchema } from "@/lib/seo";
import { categoryById, getTool, relatedTools } from "@/lib/tools";
import { Icon } from "./icons";
import { JsonLd } from "./json-ld";
import { ToolCard } from "./tool-card";
import { Badge } from "./ui";

export interface ToolStep {
  title: string;
  body: string;
}

export interface ToolFaq {
  question: string;
  answer: string;
}

const TRUST_POINTS = [
  "Files are processed on your device — nothing is uploaded to our servers.",
  "No account, sign-up or email needed.",
  "No watermark is added to your results.",
  "File types are checked by content, not just the extension.",
];

export function ToolPage({
  slug,
  children,
  steps,
  faqs,
  wide = false,
}: {
  slug: string;
  children: ReactNode;
  steps: ToolStep[];
  faqs: ToolFaq[];
  wide?: boolean;
}) {
  const tool = getTool(slug);
  const category = categoryById(tool.category);
  const related = relatedTools(slug, 4);

  const breadcrumbs = [
    { name: "Home", path: "/" },
    { name: category.shortName, path: "/#tools" },
    { name: tool.name, path: `/${tool.slug}/` },
  ];

  return (
    <>
      <JsonLd
        data={[
          breadcrumbSchema(breadcrumbs),
          webAppSchema({
            name: tool.name,
            description: tool.description,
            path: `/${tool.slug}/`,
            category: tool.category === "pdf" ? "BusinessApplication" : "MultimediaApplication",
          }),
          ...(faqs.length ? [faqSchema(faqs)] : []),
        ]}
      />

      <div className={wide ? "mx-auto w-full max-w-[88rem] px-4 pt-6 sm:px-6 sm:pt-8" : "mx-auto w-full max-w-6xl px-5 pt-6 sm:px-8 sm:pt-8"}>
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-ink-faint">
            <li>
              <Link href="/" className="rounded transition-colors hover:text-ink">
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href="/#tools" className="rounded transition-colors hover:text-ink">
                {category.shortName}
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-ink-soft">
              {tool.name}
            </li>
          </ol>
        </nav>

        <header className="mt-6 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">Free tool</Badge>
            <Badge>Runs in your browser</Badge>
            <Badge>No watermark</Badge>
          </div>
          <h1 className="mt-4 font-display text-3xl font-medium tracking-[-0.02em] text-ink sm:text-4xl sm:tracking-[-0.03em] sm:leading-[1.05]">
            {tool.name}
          </h1>
          <p className="mt-4 text-base leading-relaxed text-ink-soft sm:text-lg">{tool.description}</p>
        </header>

        <div className="mt-8">{children}</div>

        <section className="mt-16 grid gap-8 lg:grid-cols-[1.55fr_1fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">How to use</p>
            <h2 className="mt-2 font-display text-3xl font-medium tracking-[-0.015em] text-ink">
              {tool.name} in {steps.length} simple steps
            </h2>
            <ol className="mt-6 space-y-5">
              {steps.map((step, index) => (
                <li key={step.title} className="flex gap-4">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-brand/25 bg-brand-soft font-mono text-xs font-semibold text-brand-deep">
                    {index + 1}
                  </span>
                  <div className="pt-0.5">
                    <h3 className="text-[15px] font-bold text-ink">{step.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-ink-soft">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <aside className="h-fit rounded-2xl border border-line bg-card p-6 shadow-card">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand text-white">
              <Icon name="shield" className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-display text-2xl font-semibold tracking-[-0.01em] text-ink">
              Made for private documents
            </h2>
            <ul className="mt-4 space-y-3">
              {TRUST_POINTS.map((point) => (
                <li key={point} className="flex gap-2.5 text-sm leading-relaxed text-ink-soft">
                  <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            <Link
              href="/privacy/"
              className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-brand underline decoration-brand/30 underline-offset-4 transition-colors hover:text-brand-deep hover:decoration-brand"
            >
              Read our privacy policy
              <Icon name="arrowRight" className="h-4 w-4" />
            </Link>
          </aside>
        </section>

        {faqs.length > 0 && (
          <section id="faq" className="mt-16">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">Questions</p>
            <h2 className="mt-2 font-display text-3xl font-medium tracking-[-0.015em] text-ink">
              {tool.name} FAQ
            </h2>
            <div className="mt-6 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
              {faqs.map((faq) => (
                <details key={faq.question} className="group px-5 py-4 sm:px-6">
                  <summary className="flex list-none items-center justify-between gap-4 rounded text-[15px] font-bold text-ink">
                    {faq.question}
                    <Icon
                      name="chevronDown"
                      className="h-4 w-4 shrink-0 text-ink-faint transition-transform group-open:rotate-180"
                    />
                  </summary>
                  <p className="mt-3 max-w-3xl text-sm leading-relaxed text-ink-soft">{faq.answer}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        {related.length > 0 && (
          <section className="mt-16">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">Keep going</p>
                <h2 className="mt-2 font-display text-3xl font-medium tracking-[-0.015em] text-ink">
                  Related tools
                </h2>
              </div>
              <Link
                href="/#tools"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand underline decoration-brand/30 underline-offset-4 hover:text-brand-deep"
              >
                All tools
                <Icon name="arrowRight" className="h-4 w-4" />
              </Link>
            </div>
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {related.map((item) => (
                <ToolCard key={item.slug} tool={item} showCategory />
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
