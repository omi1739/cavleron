import type { Metadata } from "next";
import { siteConfig } from "./site";

const OG_IMAGE = "/og-image.png";

export interface PageMetaOptions {
  title: string;
  description: string;
  /** Site-relative path such as "/photo-resizer/" */
  path: string;
  /** Use the title as-is instead of applying the site template. */
  absoluteTitle?: boolean;
  keywords?: string[];
}

export function buildMetadata({ title, description, path, absoluteTitle, keywords }: PageMetaOptions): Metadata {
  const canonical = `${siteConfig.url}${path}`;
  const socialTitle = absoluteTitle ? title : `${title} | ${siteConfig.name}`;
  const images = [
    {
      url: `${siteConfig.url}${OG_IMAGE}`,
      width: 1200,
      height: 630,
      alt: `${siteConfig.name} — ${siteConfig.tagline}`,
    },
  ];

  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    keywords,
    alternates: { canonical },
    openGraph: {
      title: socialTitle,
      description,
      url: canonical,
      siteName: siteConfig.name,
      locale: siteConfig.locale,
      type: "website",
      images,
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description,
      images: images.map((image) => image.url),
    },
  };
}

export function breadcrumbSchema(items: Array<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: `${siteConfig.url}${item.path}`,
    })),
  };
}

export function faqSchema(faqs: Array<{ question: string; answer: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: { "@type": "Answer", text: faq.answer },
    })),
  };
}

export function webAppSchema(options: { name: string; description: string; path: string; category?: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: options.name,
    description: options.description,
    url: `${siteConfig.url}${options.path}`,
    applicationCategory: options.category ?? "UtilitiesApplication",
    operatingSystem: "Any (browser-based)",
    browserRequirements: "Requires JavaScript and a modern browser",
    isAccessibleForFree: true,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "BDT",
    },
    publisher: {
      "@type": "Organization",
      name: siteConfig.name,
      url: siteConfig.url,
    },
  };
}
