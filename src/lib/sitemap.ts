import { AUTHORITIES } from "@data/curated/authorities";
import type { MetadataRoute } from "next";
import { absUrl, EN_ORIGIN } from "@/i18n/config";
import { LIVE_COUNCILS, liveCouncil } from "./councils";
import { CURRENT_COUNCILS, councilPath, SHADOW_COUNCILS } from "./register";
import { TOPICS } from "./topics";
import { WALES_ONLY } from "./wales-only";

/**
 * The site's sitemaps (app/sitemap.xml lists them, app/sitemaps writes them):
 * one for the pages about the whole UK, and one per live council. Only pages
 * a reader can open are listed: no Welsh addresses (they redirect) and none
 * of the sections kept from opencouncil.wales (src/lib/wales-only.ts).
 */
export const PAGES_SITEMAP = "pages";

/** Where sitemap `id` is served (Next's generateSitemaps under app/sitemaps). */
export function sitemapUrl(id: string): string {
  return `${EN_ORIGIN}/sitemaps/sitemap/${id}.xml`;
}

/** Paths as sitemap entries, leaving out any this site does not serve. */
export function entries(paths: string[]): MetadataRoute.Sitemap {
  return paths.filter((p) => !WALES_ONLY.test(p)).map((p) => ({ url: absUrl("en", p) }));
}

/** The same for a page whose last change we know. A search engine that has read it since can leave it. */
export const datedEntry = (path: string, changed: string | null): MetadataRoute.Sitemap =>
  entries([path]).map((e) => (changed ? { ...e, lastModified: changed } : e));

/** Pages about the UK as a whole, and the register page of each council without full pages. Search is left out: it has no content of its own. */
export function pagesPaths(): string[] {
  return [
    "/",
    "/about",
    "/guide",
    "/latest",
    "/councils",
    ...[...CURRENT_COUNCILS, ...SHADOW_COUNCILS].filter((c) => c.kind !== "combined" && !liveCouncil(c.id)).map((c) => councilPath(c.id)),
    "/authorities",
    ...AUTHORITIES.filter((a) => a.sources.length).map((a) => `/authorities/${a.id}`),
    "/reorganisation",
    "/cabinets",
    "/forward-plans",
    "/topics",
    ...TOPICS.map((t) => `/topics/${t.slug}`),
    "/compare",
    "/elections",
    "/inspections",
    "/planning",
    "/find",
    "/follow",
    "/data",
    "/privacy",
  ];
}

/** Every live council has a sitemap of its own. */
export function councilSitemapIds(): string[] {
  return LIVE_COUNCILS.map((c) => c.id);
}
