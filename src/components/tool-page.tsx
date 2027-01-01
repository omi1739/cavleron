import Link from "next/link";
import type { ReactNode } from "react";
import { breadcrumbSchema, faqSchema, webAppSchema } from "@/lib/seo";
import { categoryById, getTool, relatedTools } from "@/lib/tools";
import { BackButton } from "./back-button";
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

  // Keep the page short: three steps and two answers on screen, the rest one
  // tap away. Every FAQ still goes into the JSON-LD below for search engines.
  const visibleSteps = steps.slice(0, 3);
  const leadingFaqs = faqs.slice(0, 2);
  const extraFaqs = faqs.slice(2);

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
        <BackButton />

        <nav aria-label="Breadcrumb" className="mt-4">
          <ol className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-ink-faint">
            <li>
              <Link href="/" className="rounded border border-transparent hover:border-line hover:text-ink">
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href="/#tools" className="rounded border border-transparent hover:border-line hover:text-ink">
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
          <h1 className="mt-4 font-display text-3xl font-medium text-ink sm:text-[2.2rem] sm:leading-[1.1]">
            {tool.name}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft sm:text-base">{tool.description}</p>
        </header>

        <div className="mt-8">{children}</div>

        <section className="mt-12 grid gap-8 lg:grid-cols-[1.55fr_1fr]">
          <details className="group rounded border border-line bg-card">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3.5 text-[15px] font-bold text-ink">
              How to use {tool.name}
              <Icon
                name="chevronDown"
                className="h-4 w-4 shrink-0 text-ink-faint transition-transform group-open:rotate-180"
              />
            </summary>
            <ol className="space-y-5 border-t border-line px-4 py-4">
              {visibleSteps.map((step, index) => (
                <li key={step.title} className="flex gap-4">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-brand/25 bg-brand-soft font-mono text-xs font-semibold text-brand-deep">
                    {index + 1}
                  </span>
                  <div className="pt-0.5">
                    <h3 className="text-[14px] font-bold text-ink">{step.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-ink-soft">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </details>

          <aside className="h-fit rounded border border-line bg-card p-5 shadow-card">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-solid text-white">
              <Icon name="shield" className="h-5 w-5" />
            </span>
            <h2 className="mt-4 font-display text-xl font-semibold text-ink">
              Private by default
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
          <section id="faq" className="mt-12">
            <details className="group rounded border border-line bg-card">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3.5 text-[15px] font-bold text-ink">
                Questions about {tool.name}
                <Icon
                  name="chevronDown"
                  className="h-4 w-4 shrink-0 text-ink-faint transition-transform group-open:rotate-180"
                />
              </summary>
              <div className="divide-y divide-line border-t border-line">
                {leadingFaqs.map((faq) => (
                  <details key={faq.question} className="group/faq px-4 py-3.5 sm:px-5">
                    <summary className="flex list-none items-center justify-between gap-4 rounded text-[14px] font-bold text-ink">
                      {faq.question}
                      <Icon
                        name="chevronDown"
                        className="h-4 w-4 shrink-0 text-ink-faint transition-transform group-open/faq:rotate-180"
                      />
                    </summary>
                    <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-soft">{faq.answer}</p>
                  </details>
                ))}
              </div>
                {extraFaqs.length > 0 && (
                  <details className="group/more border-t border-line px-4 py-3 sm:px-5">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-bold text-ink">
                      More questions ({extraFaqs.length})
                      <Icon
                        name="chevronDown"
                        className="h-4 w-4 shrink-0 text-ink-faint transition-transform group-open/more:rotate-180"
                      />
                    </summary>
                    <div className="mt-3 divide-y divide-line">
                      {extraFaqs.map((faq) => (
                        <div key={faq.question} className="py-3">
                          <p className="text-[14px] font-bold text-ink">{faq.question}</p>
                          <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-ink-soft">{faq.answer}</p>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
            </details>
          </section>
        )}

        {related.length > 0 && (
          <section className="mt-12">
            <details className="group rounded border border-line bg-card">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3.5 text-[15px] font-bold text-ink">
                Related tools
                <Icon
                  name="chevronDown"
                  className="h-4 w-4 shrink-0 text-ink-faint transition-transform group-open:rotate-180"
                />
              </summary>
              <div className="border-t border-line px-4 py-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {related.map((item) => (
                    <ToolCard key={item.slug} tool={item} showCategory />
                  ))}
                </div>
                <Link
                  href="/#tools"
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand underline decoration-brand/30 underline-offset-4 hover:text-brand-deep"
                >
                  All tools
                  <Icon name="arrowRight" className="h-4 w-4" />
                </Link>
              </div>
            </details>
          </section>
        )}
      </div>
    </>
  );
}
