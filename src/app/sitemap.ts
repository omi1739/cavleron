import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site";
import { AVAILABLE_TOOLS, CATEGORIES } from "@/lib/tools";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  const staticPages: Array<{ path: string; priority: number; changeFrequency: "weekly" | "monthly" | "yearly" }> = [
    { path: "/", priority: 1, changeFrequency: "weekly" },
    { path: "/about/", priority: 0.5, changeFrequency: "monthly" },
    { path: "/privacy/", priority: 0.3, changeFrequency: "yearly" },
    { path: "/terms/", priority: 0.3, changeFrequency: "yearly" },
    { path: "/contact/", priority: 0.4, changeFrequency: "yearly" },
  ];

  return [
    ...staticPages.map((page) => ({
      url: `${siteConfig.url}${page.path}`,
      lastModified,
      changeFrequency: page.changeFrequency,
      priority: page.priority,
    })),
    ...CATEGORIES.map((category) => ({
      url: `${siteConfig.url}/${category.id}/`,
      lastModified,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    ...AVAILABLE_TOOLS.map((tool) => ({
      url: `${siteConfig.url}/${tool.slug}/`,
      lastModified,
      changeFrequency: "monthly" as const,
      priority: tool.featured ? 0.9 : 0.8,
    })),
  ];
}
