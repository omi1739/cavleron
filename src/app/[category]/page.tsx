import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CategoryPage } from "@/components/category-page";
import { JsonLd } from "@/components/json-ld";
import { buildMetadata, breadcrumbSchema } from "@/lib/seo";
import { AVAILABLE_TOOLS, CATEGORIES, categoryById, type CategoryId } from "@/lib/tools";

const CATEGORY_IDS = CATEGORIES.map((category) => category.id);

/** Every category page is prerendered at build time; anything else is a 404. */
export function generateStaticParams() {
  return CATEGORY_IDS.map((category) => ({ category }));
}

export const dynamicParams = false;

interface CategoryParams {
  category: string;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<CategoryParams>;
}): Promise<Metadata> {
  const { category } = await params;
  if (!isCategoryId(category)) return {};
  const match = categoryById(category);
  const tools = AVAILABLE_TOOLS.filter((tool) => tool.category === category);
  return buildMetadata({
    title: match.name,
    description: `${match.tagline} ${tools.length} free browser tools — no account, no watermark, nothing uploaded.`,
    path: `/${match.id}/`,
    keywords: [match.shortName.toLowerCase(), "free online tools", ...tools.map((tool) => tool.name)],
  });
}

function isCategoryId(value: string): value is CategoryId {
  return (CATEGORY_IDS as string[]).includes(value);
}

export default async function CategoryRoute({ params }: { params: Promise<CategoryParams> }) {
  const { category } = await params;
  if (!isCategoryId(category)) notFound();
  const match = categoryById(category);

  return (
    <>
      <JsonLd
        data={[
          breadcrumbSchema([
            { name: "Home", path: "/" },
            { name: match.shortName, path: `/${match.id}/` },
          ]),
        ]}
      />
      <CategoryPage id={category} />
    </>
  );
}
