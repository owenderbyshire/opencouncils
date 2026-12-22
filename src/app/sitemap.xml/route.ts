import { councilSitemapIds, PAGES_SITEMAP, sitemapUrl } from "@/lib/sitemap";

/**
 * The sitemap index robots.txt points to. It lists the sitemaps app/sitemaps
 * writes, so search engines can submit one address and find every page.
 */
export function GET(): Response {
  const ids = [PAGES_SITEMAP, ...councilSitemapIds()];
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...ids.map((id) => `  <sitemap><loc>${sitemapUrl(id)}</loc></sitemap>`),
    "</sitemapindex>",
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
