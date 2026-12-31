import { sitemapDays } from "@/data/sitemap";
import { councilSitemapIds, PAGES_SITEMAP, sitemapUrl } from "@/lib/sitemap";

/**
 * The sitemap index robots.txt points to. It lists the sitemaps app/sitemaps
 * writes, so search engines can submit one address and find every page. A
 * council's has the day its records last changed, so the rest can be left.
 */
export async function GET(): Promise<Response> {
  const days = await sitemapDays();
  const ids = [PAGES_SITEMAP, ...councilSitemapIds()];
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...ids.map((id) => `  <sitemap><loc>${sitemapUrl(id)}</loc>${days[id] ? `<lastmod>${days[id]}</lastmod>` : ""}</sitemap>`),
    "</sitemapindex>",
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
