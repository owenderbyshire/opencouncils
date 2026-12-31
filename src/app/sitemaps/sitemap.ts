import type { MetadataRoute } from "next";
import { planningPlaces } from "@/data/planning-guide";
import { councilSitemapPaths } from "@/data/sitemap";
import { liveCouncil } from "@/lib/councils";
import { guidePath } from "@/lib/planning-projects";
import { councilSitemapIds, datedEntry, entries, PAGES_SITEMAP, pagesPaths } from "@/lib/sitemap";

/** The sitemaps that app/sitemap.xml lists: pages about the whole UK, then each council's. */
export async function generateSitemaps() {
  return [{ id: PAGES_SITEMAP }, ...councilSitemapIds().map((id) => ({ id }))];
}

export default async function sitemap(props: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const id = await props.id;
  if (id === PAGES_SITEMAP) return entries([...pagesPaths(), ...(await planningPlaces()).map((p) => guidePath(p.id))]);
  const c = liveCouncil(id);
  if (!c) return [];
  const p = await councilSitemapPaths(c.id);
  const base = `/${c.id}`;
  return [
    ...entries([
      base,
      // A list we hold nothing for only says so, and sends its reader elsewhere: no use to a search engine.
      ...(["meetings", "committees", "councillors"] as const).filter((list) => p[list].length).map((list) => `${base}/${list}`),
      ...p.committees.map((n) => `${base}/committees/${n}`),
      ...p.councillors.map((n) => `${base}/councillors/${n}`),
      ...p.wards.map((s) => `${base}/wards/${encodeURIComponent(s)}`),
    ]),
    ...p.meetings.filter((m) => !m.empty).flatMap((m) => datedEntry(`${base}/meetings/${m.id}`, m.changed)),
  ];
}
