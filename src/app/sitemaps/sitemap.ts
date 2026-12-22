import type { MetadataRoute } from "next";
import { councilSitemapPaths } from "@/data/sitemap";
import { liveCouncil } from "@/lib/councils";
import { councilSitemapIds, entries, PAGES_SITEMAP, pagesPaths } from "@/lib/sitemap";

/** The sitemaps that app/sitemap.xml lists: pages about the whole UK, then each council's. */
export async function generateSitemaps() {
  return [{ id: PAGES_SITEMAP }, ...councilSitemapIds().map((id) => ({ id }))];
}

export default async function sitemap(props: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const id = await props.id;
  if (id === PAGES_SITEMAP) return entries(pagesPaths());
  const c = liveCouncil(id);
  if (!c) return [];
  const p = await councilSitemapPaths(c.id);
  const base = `/${c.id}`;
  return entries([
    base,
    `${base}/meetings`,
    `${base}/committees`,
    `${base}/councillors`,
    ...p.committees.map((n) => `${base}/committees/${n}`),
    ...p.councillors.map((n) => `${base}/councillors/${n}`),
    ...p.wards.map((s) => `${base}/wards/${encodeURIComponent(s)}`),
    ...p.meetings.map((n) => `${base}/meetings/${n}`),
  ]);
}
