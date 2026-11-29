/**
 * Census probe: for councils the census could read but not place, looks one
 * step further. Read-only: it changes no data and writes only to the run log.
 *
 *   pnpm pipeline census-probe            # every unplaced council that answered
 *   pnpm pipeline census-probe --limit 20
 *
 * For each council it reads the home page, follows up to three same-site links
 * about meetings or democracy, and names the system each leads to (ModernGov,
 * CMIS, Granicus, Jadu, Public-i, or other). Councils that refused the census
 * reader (403, bot checks) are skipped, never worked around.
 */
import { CURRENT_COUNCILS } from "../../data/curated/councils";
import PLATFORM_FILE from "../../data/curated/platforms.json";
import { fetchText } from "../lib/http";
import type { Job } from "../lib/job";
import { findSystems } from "./census";

const LINK_WORDS = /(committee|council-meetings|democra|councillors|agendas|minutes|decision|meetings)/i;

export function fingerprint(html: string, url: string): string {
  const u = url.toLowerCase();
  if (/mg[A-Za-z]+\.aspx|moderngov/i.test(html + u)) return "moderngov";
  if (/\/cmis|cmis5|cmis\.uk|Modern\.Gov/i.test(u + html.slice(0, 20000))) return "cmis";
  if (/democracy\.[^/]*\/ieListMeetings|modgov/i.test(u)) return "moderngov";
  if (/granicus|legistar/i.test(html + u)) return "granicus";
  if (/publici|public-i|webcast/i.test(html + u)) return "public-i";
  if (/jadu/i.test(html.slice(0, 30000))) return "jadu";
  if (/democracy|committee/i.test(u)) return "other-democracy";
  return "none";
}

export function candidateLinks(html: string, pageUrl: string): string[] {
  const host = new URL(pageUrl).hostname.replace(/^www\./, "");
  const root = host.split(".").slice(-3).join(".");
  const out: string[] = [];
  for (const m of html.matchAll(/<a[^>]+href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let url: URL;
    try {
      url = new URL(m[1].replace(/&amp;/g, "&"), pageUrl);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol)) continue;
    const text = m[2].replace(/<[^>]+>/g, " ");
    if (!LINK_WORDS.test(url.pathname + " " + text)) continue;
    const sameSite = url.hostname.endsWith(root) || /moderngov|cmis|modgov|democra/i.test(url.hostname);
    if (sameSite) out.push(url.toString());
  }
  return [...new Set(out)].slice(0, 3);
}

export const censusProbeJob: Job = {
  name: "census-probe",
  description: "Read-only: names the committee system behind each council the census could not place",
  async run(ctx) {
    const file = PLATFORM_FILE.councils as unknown as Record<string, { platform: string; website: string | null; note: string | null }>;
    const limit = Number(ctx.args.limit) || Infinity;
    const todo = CURRENT_COUNCILS.filter((c) => c.nation !== "Wales")
      .filter((c) => file[c.id]?.platform === "unknown" && file[c.id].website && !file[c.id].note)
      .slice(0, limit);
    let i = 0;
    const worker = async () => {
      while (i < todo.length) {
        const c = todo[i++];
        const site = file[c.id].website!;
        try {
          const home = await fetchText(site, { retries: 0, timeoutMs: 20_000 });
          if (!home.ok) {
            ctx.log(`${c.id}: home ${home.error.slice(0, 50)}`);
            ctx.count("home unreadable");
            continue;
          }
          const direct = findSystems(home.text, home.url);
          const found: string[] = [];
          for (const b of direct.moderngov) found.push(`moderngov ${b}`);
          for (const b of direct.cmis) found.push(`cmis ${b}`);
          for (const link of candidateLinks(home.text, home.url)) {
            const page = await fetchText(link, { retries: 0, timeoutMs: 15_000 });
            if (!page.ok) continue;
            const sys = findSystems(page.text, page.url);
            for (const b of sys.moderngov) found.push(`moderngov ${b}`);
            for (const b of sys.cmis) found.push(`cmis ${b}`);
            const fp = fingerprint(page.text, page.url);
            if (fp !== "none") found.push(`${fp} ${page.url}`);
          }
          const uniq = [...new Set(found)];
          const kind = uniq[0]?.split(" ")[0] ?? "none";
          ctx.count(`found ${kind}`);
          ctx.log(`${c.id}: ${kind}`, { site, hits: uniq.slice(0, 4) });
        } catch (err) {
          ctx.warn(`${c.id}: ${err instanceof Error ? err.message : String(err)}`);
          ctx.count("errors");
        }
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    ctx.stats.checked = todo.length;
  },
};
