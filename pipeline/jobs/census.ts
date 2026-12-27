/**
 * Platform census: finds where every UK council publishes its committee
 * records, and whether its ModernGov data service answers.
 *
 *   pnpm pipeline census                  # every current council outside Wales
 *   pnpm pipeline census --council woking # one council
 *   pnpm pipeline census --all            # include the Welsh councils too
 *   pnpm pipeline census --limit 40       # the 40 least recently checked
 *
 * For each council it:
 *   1. finds the council's website from GOV.UK's "Find your local council"
 *      page (its gov-uk-slug in the register);
 *   2. reads the home page and looks for links to a committee system
 *      (ModernGov's mg*.aspx / ie*.aspx pages, CMIS, or a democracy subdomain),
 *      leaving out any that isn't the council's own (isOwnAddress);
 *   3. failing that, tries the usual ModernGov addresses on the council's domain
 *      and on moderngov.co.uk;
 *   4. checks the ModernGov web service with GetCouncillorsByWard, where the
 *      site's robots.txt allows. Where it doesn't, the address is kept.
 *
 * A council whose site was settled by hand (data/curated/records-sites.ts) is
 * looked for nowhere else: its records are asked once, or not at all where it
 * said no. A council whose own website turns us away is not looked for either.
 *
 * Results go to pipeline_state under "census" (one entry per council, kept
 * between runs). scripts/export-platforms.mjs writes them to
 * data/curated/platforms.json, which the site and the other jobs read.
 * Polite: one council at a time per host, a few requests each.
 */
import { CURRENT_COUNCILS, type RegisterEntry } from "../../data/curated/councils";
import PLATFORM_FILE from "../../data/curated/platforms.json";
import { CLOSED_WEBSITES, RECORDS_SITES, listPage, type RecordsSite } from "../../data/curated/records-sites";
import { fetchText } from "../lib/http";
import type { Job } from "../lib/job";
import { CLEAR_NO, readAnswer } from "../lib/refusal";

export type Platform = "moderngov" | "cmis" | "other" | "unknown";

export interface CensusEntry {
  platform: Platform;
  base: string | null;
  website: string | null;
  /** Its ModernGov data service answers. For a CMIS site settled by hand, its list of committees does. */
  feedOk: boolean;
  /** How the base was found: "homepage", "guess" or "manual". */
  via: string | null;
  note: string | null;
  checked: string;
}

const STATE_KEY = "census";

/**
 * The council's website, from GOV.UK. A district's page lists its county
 * council too, county first, so the link chosen is the one naming this council.
 */
export function pickWebsite(html: string, c: Pick<RegisterEntry, "short" | "name" | "also">): string | null {
  const links = [...html.matchAll(/<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>\s*Go to ([^<]*?)\s*website/gi)].map((m) => ({ url: m[1].replace(/\/+$/, ""), text: m[2].toLowerCase() }));
  if (!links.length) return null;
  const key = (x: string) => x.toLowerCase().replace(/^the /, "").replace(/ (borough|district|city|county|metropolitan borough) council$/, "").replace(/ council$/, "");
  const want = [c.short, c.name, ...(c.also ? [c.also] : [])].map(key);
  // Whole words only, so "Stafford" doesn't take "Staffordshire County Council"'s link; an exact name wins.
  const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const exact = links.find((l) => want.includes(key(l.text)));
  const match = exact ?? links.find((l) => want.some((w) => new RegExp(`(^|[^a-z])${esc(w)}([^a-z]|$)`).test(l.text)));
  if (match) return match.url;
  return links.length === 1 ? links[0].url : null;
}

/** The council's own address for its home page, from GOV.UK's local authority data (England and Wales). */
export function homepageFromApi(json: string): string | null {
  try {
    const url = (JSON.parse(json) as { local_authority?: { homepage_url?: string } }).local_authority?.homepage_url;
    return url && /^https?:\/\//.test(url) ? url.replace(/\/+$/, "") : null;
  } catch {
    return null;
  }
}

async function websiteFromGovUk(c: RegisterEntry): Promise<string | null> {
  if (!c.govUkSlug) return null;
  // GOV.UK's find-local-council pages became a postcode form in November 2026 and no longer link to the council.
  const api = await fetchText(`https://www.gov.uk/api/local-authority/${c.govUkSlug}`, { retries: 1, timeoutMs: 20_000 });
  const fromApi = api.ok ? homepageFromApi(api.text) : null;
  if (fromApi) return fromApi;
  const r = await fetchText(`https://www.gov.uk/find-local-council/${c.govUkSlug}`, { retries: 1, timeoutMs: 20_000 });
  return r.ok ? pickWebsite(r.text, c) : null;
}

/** The ModernGov base of a link: everything before the mg*.aspx / ie*.aspx page. */
export function moderngovBaseOf(link: string): string | null {
  const m = link.match(/^(https?:\/\/[^"'\s<>]+?)\/(?:mg|ie)[A-Za-z]+\.aspx/i);
  return m ? m[1].replace(/\/+$/, "") : null;
}

interface Systems {
  moderngov: string[];
  cmis: string[];
  democracy: string[];
}

/** Committee-system links on a page. */
export function findSystems(html: string, pageUrl: string): Systems {
  const links = [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((m) => {
    try {
      return new URL(m[1].replace(/&amp;/g, "&"), pageUrl).toString();
    } catch {
      return null;
    }
  }).filter((x): x is string => Boolean(x));
  const uniq = (xs: Array<string | null>) => [...new Set(xs.filter((x): x is string => Boolean(x)))];
  return {
    moderngov: uniq(links.map(moderngovBaseOf).concat(links.filter((l) => /moderngov/i.test(l)).map((l) => new URL(l).origin))),
    cmis: uniq(links.filter((l) => /\/cmis/i.test(l)).map((l) => l.replace(/(\/cmis[^/]*)\/.*$/i, "$1"))),
    democracy: uniq(links.filter((l) => /\/\/(democracy|committees?|meetings|democratic|councillors|modgov|mgov)\./i.test(l)).map((l) => new URL(l).origin)),
  };
}

const LINK_WORDS = /(committee|council-meetings|democra|councillors|agendas|minutes|decision|meetings)/i;

/** Up to three same-site links about meetings or democracy: the next page to read when the home page names no system. */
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
    if (!LINK_WORDS.test(url.pathname + " " + m[2].replace(/<[^>]+>/g, " "))) continue;
    if (url.hostname.endsWith(root) || /moderngov|cmis|modgov|democra/i.test(url.hostname)) out.push(url.toString());
  }
  return [...new Set(out)].slice(0, 3);
}

/** Addresses ModernGov sites usually sit at, for a council domain like woking.gov.uk. */
export function guesses(website: string | null, c: RegisterEntry): string[] {
  const out: string[] = [];
  if (website) {
    const host = new URL(website).hostname.replace(/^www\./, "");
    // The commonest ModernGov addresses first; a long list made the first census run for over an hour.
    for (const sub of ["democracy", "moderngov", "committees", "modgov", "meetings", "democratic", "councillors", "minutes"]) out.push(`https://${sub}.${host}`);
    out.push(`https://www.${host}/moderngov`);
  }
  const short = c.short.toLowerCase().replace(/^the /, "").replace(/&/g, "and").replace(/[^a-z]/g, "");
  out.push(`https://${short}.moderngov.co.uk`);
  // Under the name of its own domain as often: milton-keynes, reigate-banstead, rbwm.
  if (website) out.push(`https://${domainOf(website).split(".")[0]}.moderngov.co.uk`);
  return [...new Set(out)];
}

const hostOf = (url: string) => new URL(url).hostname.toLowerCase().replace(/^www\./, "");
/** The council's own domain, from any of its addresses: "shropshire.gov.uk" from next.shropshire.gov.uk. */
const domainOf = (url: string) => hostOf(url).split(".").slice(-3).join(".");
const letters = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");

/**
 * Whether an address found on the web is this council's own: on its own domain, or on a supplier's (ModernGov, CMIS)
 * under the council's name or its domain's. Councils' pages link to other councils' sites too: Rushmoor's leads to its
 * county's, which was taken for Rushmoor's when its own site missed one check (14 December 2026). Of the 224 addresses
 * held that month this passes 220 and fails both wrong ones; Rutland's and South Derbyshire's are right but fail it, so
 * an unusual address is set by hand in platforms.json.
 */
export function isOwnAddress(base: string, website: string | null, c: Pick<RegisterEntry, "short">): boolean {
  const host = hostOf(base);
  const site = website ? domainOf(website) : null;
  if (site && (host === site || host.endsWith(`.${site}`))) return true;
  const supplied = host.match(/^(.+)\.(?:moderngov\.co\.uk|cmis\.uk\.com)$/);
  if (!supplied) return false;
  const label = letters(supplied[1]);
  return label === letters(c.short.replace(/^the /i, "")) || (site !== null && label === letters(site.split(".")[0]));
}

/** Whether a base's ModernGov web service answers with councillors, or its robots.txt keeps us out of it. */
async function feedAnswers(base: string, retries = 0): Promise<"yes" | "no" | "closed"> {
  const r = await fetchText(`${base}/mgWebService.asmx/GetCouncillorsByWard`, { accept: "text/xml", retries, timeoutMs: 12_000 });
  if (!r.ok) return r.closed ? "closed" : "no";
  return /<councillorsbyward|<ward>|<councillor>/i.test(r.text) ? "yes" : "no";
}
const KEPT_OUT = "its robots.txt closes the data service";

/** The same for a CMIS site, by its list of committees. */
async function listAnswers(page: string): Promise<"yes" | "no" | "closed"> {
  const r = await fetchText(page, { retries: 1, timeoutMs: 25_000 });
  if (!r.ok) return r.closed ? "closed" : "no";
  return /ViewCMIS_CommitteeDetails/i.test(r.text) ? "yes" : "no";
}

/** Whether a base looks like a ModernGov site at all (even with the data service closed). */
async function looksLikeModernGov(base: string): Promise<boolean> {
  const r = await fetchText(`${base}/mgListCommittees.aspx`, { retries: 0, timeoutMs: 15_000 });
  return r.ok && /mgCommitteeDetails|ModernGov|mgListCommittees/i.test(r.text);
}

const today = () => new Date().toISOString().slice(0, 10);

/** A site settled by hand: whether its records answer. Nothing is asked of one that said no, or that we have no reader for. */
export async function askSettled(site: RecordsSite, known?: CensusEntry): Promise<CensusEntry> {
  const entry = { platform: site.system, base: site.url, website: site.website ?? known?.website ?? null, via: "manual" };
  if (CLEAR_NO.has(site.answer)) return { ...entry, feedOk: false, note: `said no (${site.answer})`, checked: site.asked };
  if (site.system === "other") return { ...entry, feedOk: false, note: null, checked: site.asked };
  const says = site.system === "moderngov" ? await feedAnswers(site.url, 1) : await listAnswers(listPage(site));
  return { ...entry, feedOk: says === "yes", note: says === "yes" ? null : says === "closed" ? KEPT_OUT : `not answering on ${today()}`, checked: today() };
}

export async function censusOne(c: RegisterEntry, known?: CensusEntry, heldBy?: Map<string, string>): Promise<CensusEntry> {
  const checked = today();
  // A base set by hand is kept; only its feed is checked again.
  if (known?.via === "manual" && known.base) {
    return { ...known, feedOk: known.platform === "moderngov" && (await feedAnswers(known.base)) === "yes", checked };
  }
  // An address that worked before is tried first and kept while it answers, so a change to the council's home page
  // (Liverpool and Belfast, November 2026) can't lose a working feed.
  // One kept from before while it was not answering is tried again too, and counts as working again once it answers.
  if (known?.platform === "moderngov" && known.base) {
    const answers = await feedAnswers(known.base, 1);
    if (answers === "yes") return { ...known, feedOk: true, note: null, checked };
    // The address is right and the council has asked us to keep out: no other way in is looked for.
    if (answers === "closed") return { ...known, feedOk: false, note: KEPT_OUT, checked };
  }
  const website = (await websiteFromGovUk(c)) ?? known?.website ?? null;
  const notes: string[] = [];
  const passedOver = new Set<string>();
  /** The addresses on a page that are this council's own: the host already held for it, or one no other council holds that isOwnAddress accepts. */
  const own = (found: Systems): Systems => {
    const take = (b: string) => {
      if (known?.base && hostOf(b) === hostOf(known.base)) return true;
      if (isOwnAddress(b, website, c) && !heldBy?.has(b)) return true;
      passedOver.add(b);
      return false;
    };
    return { moderngov: found.moderngov.filter(take), cmis: found.cmis.filter(take), democracy: found.democracy.filter(take) };
  };
  let systems: Systems = { moderngov: [], cmis: [], democracy: [] };
  if (website) {
    const home = await fetchText(website, { retries: 1, timeoutMs: 25_000 });
    if (home.ok) {
      systems = own(findSystems(home.text, home.url));
      // Nothing named on the home page: read the meetings or democracy pages it links to (census-probe, 29 November 2026).
      if (!systems.moderngov.length && !systems.cmis.length) {
        for (const link of candidateLinks(home.text, home.url)) {
          const page = await fetchText(link, { retries: 0, timeoutMs: 15_000 });
          if (!page.ok) continue;
          const more = own(findSystems(page.text, page.url));
          systems = {
            moderngov: [...new Set([...systems.moderngov, ...more.moderngov])],
            cmis: [...new Set([...systems.cmis, ...more.cmis])],
            democracy: [...new Set([...systems.democracy, ...more.democracy])],
          };
        }
      }
    } else {
      const says = readAnswer(!home.closed, { status: home.status, body: home.error });
      // It said no, so we don't try the addresses its meetings might be at. One that worked before is kept.
      if (CLEAR_NO.has(says)) {
        const note = `its website says no (${says})`;
        return known?.base ? { ...known, feedOk: false, note: `not answering on ${checked}; ${note}` } : { platform: "unknown", base: null, website, feedOk: false, via: null, note, checked };
      }
      notes.push(`home page: ${home.error.slice(0, 60)}`);
    }
  } else notes.push("no website from GOV.UK");
  if (passedOver.size) notes.push(`links to ${[...passedOver].join(", ")}: not clearly this council's own`);

  // Democracy subdomains are often ModernGov even when the home page links to a landing page.
  for (const base of [...systems.moderngov, ...systems.democracy]) {
    const answers = await feedAnswers(base);
    if (answers === "yes") return { platform: "moderngov", base, website, feedOk: true, via: "homepage", note: null, checked };
    if (answers === "closed" && systems.moderngov.includes(base)) return { platform: "moderngov", base, website, feedOk: false, via: "homepage", note: KEPT_OUT, checked };
  }
  for (const base of systems.moderngov) {
    if (await looksLikeModernGov(base)) return { platform: "moderngov", base, website, feedOk: false, via: "homepage", note: "data service closed", checked };
  }
  for (const base of guesses(website, c)) {
    if ((await feedAnswers(base)) === "yes") return { platform: "moderngov", base, website, feedOk: true, via: "guess", note: null, checked };
  }
  if (systems.cmis.length) return { platform: "cmis", base: systems.cmis[0], website, feedOk: false, via: "homepage", note: null, checked };
  // No system found this time, but an address worked before: keep it, marked as not answering, rather than
  // forget it. A council that is switched on keeps its pages and keeps being asked (data/curated/councils.ts). This comes
  // before an unrecognised democracy site: that is usually the same address not answering us (Oldham, Hillingdon,
  // Stratford-on-Avon and Solihull lost their pages that way in December 2026).
  if (known?.base && (known.platform === "moderngov" || known.platform === "cmis")) {
    return { ...known, feedOk: false, note: `not answering on ${checked}; last worked ${known.checked}`, checked: known.checked };
  }
  if (systems.democracy.length) return { platform: "other", base: systems.democracy[0], website, feedOk: false, via: "homepage", note: "democracy site, system not recognised", checked };
  return { platform: "unknown", base: null, website, feedOk: false, via: null, note: notes.join("; ") || null, checked };
}

export const censusJob: Job = {
  name: "census",
  description: "Finds each UK council's committee system and checks its ModernGov data service",
  async run(ctx) {
    const state = (await ctx.getState<Record<string, CensusEntry>>(STATE_KEY)) ?? {};
    // The committed platforms.json wins where its address differs from the stored one. A census writes both, so they
    // differ only when the file was put right by hand (Rushmoor and Rossendale, December 2026).
    for (const [id, e] of Object.entries(PLATFORM_FILE.councils as unknown as Record<string, CensusEntry>)) {
      const now = state[id];
      if (now?.platform !== e.platform || now.base !== e.base) state[id] = { ...e, via: e.via ?? "homepage", note: e.note ?? null };
    }
    const only = typeof ctx.args.council === "string" ? ctx.args.council : null;
    const limit = Number(ctx.args.limit) || Infinity;
    // Stop in time for the workflow to save what was found (its limit is two hours).
    const deadline = Date.now() + (Number(ctx.args.minutes) || 95) * 60_000;
    let todo = CURRENT_COUNCILS.filter((c) => (only ? c.id === only : ctx.args.all || c.nation !== "Wales"));
    // --shared: only councils whose base another council also holds (two-tier mix-ups).
    if (ctx.args.shared) {
      const counts = new Map<string, number>();
      for (const e of Object.values(state)) if (e.base) counts.set(e.base, (counts.get(e.base) ?? 0) + 1);
      todo = todo.filter((c) => (counts.get(state[c.id]?.base ?? "") ?? 0) > 1 || (c.county && state[c.county] && !state[c.county].base));
    }
    if (only && !todo.length) throw new Error(`Unknown council: ${only}`);
    const closed = todo.filter((c) => CLOSED_WEBSITES[c.id]);
    if (closed.length) ctx.log(`Not looked for: ${closed.length} councils whose own website turned us away (data/curated/records-sites.ts)`);
    todo = todo.filter((c) => !CLOSED_WEBSITES[c.id]);
    // Least recently checked first, so a limited run works through the list.
    todo = todo.sort((a, b) => (state[a.id]?.checked ?? "").localeCompare(state[b.id]?.checked ?? "")).slice(0, limit);

    let i = 0;
    const save = () => ctx.setState(STATE_KEY, state);
    // Councils are on different hosts, so a few can be checked at once; http.ts limits each host.
    const worker = async () => {
      while (i < todo.length && Date.now() < deadline) {
        const c = todo[i++];
        try {
          const heldBy = new Map<string, string>();
          for (const [id, e] of Object.entries(state)) if (e.base && id !== c.id) heldBy.set(e.base, id);
          const settled = RECORDS_SITES[c.id];
          state[c.id] = settled ? await askSettled(settled, state[c.id]) : await censusOne(c, state[c.id], heldBy);
          ctx.count(`platform ${state[c.id].platform}${state[c.id].feedOk ? " (feed ok)" : ""}`);
        } catch (err) {
          ctx.warn(`${c.id}: ${err instanceof Error ? err.message : String(err)}`);
          ctx.count("errors");
        }
        if (i % 20 === 0) await save();
      }
    };
    await Promise.all(Array.from({ length: 10 }, worker));
    await save();
    ctx.stats.checked = Math.min(i, todo.length);
    if (i < todo.length) ctx.warn(`Stopped at the time limit: ${todo.length - i} councils left for the next run`);
    ctx.stats.held = Object.keys(state).length;
  },
};
