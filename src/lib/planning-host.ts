/**
 * planning.edau.uk, where the planning guide stood from 23 December 2026 until it moved to /planning on this site.
 * Every address there leads to the same page here, so that links and search results made since then keep working.
 */
import { EN_ORIGIN } from "@/i18n/config";
import { guidePath } from "./planning-projects";

export const PLANNING_HOST = "planning.edau.uk";

/** What its pages fetched one council's decisions from. A page opened before the move still asks there. */
const DATA = /^\/planning-guide\/([a-z-]+)$/;

/** Search engines may follow every address to where it leads now. The decisions hold addresses, so they stay closed, as they are here. */
const ROBOTS = `User-agent: *\nAllow: /\nDisallow: /planning-guide/\n\nSitemap: ${EN_ORIGIN}/sitemap.xml\n`;

/** What to answer an address there with: the file for search engines, a council's decisions from this site's own path, or the page it leads to. */
export function answerAt(pathname: string): { robots: string } | { from: string } | { to: string } {
  if (pathname === "/robots.txt") return { robots: ROBOTS };
  const data = DATA.exec(pathname);
  if (data) return { from: `/api/planning/${data[1]}` };
  if (pathname === "/sitemap.xml") return { to: pathname };
  return { to: guidePath(/^\/([a-z-]+)$/i.exec(pathname)?.[1].toLowerCase()) };
}
