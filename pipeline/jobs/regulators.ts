/**
 * What the regulators and the Government have published about each council
 * (pipeline/sources/regulators.ts), kept as one `pipeline_state` entry,
 * "regulators". Each source is read by itself: one that fails, or comes back
 * much shorter than what is held, keeps what it had.
 *
 *   pnpm pipeline regulators [--force]   # --force reads every care report again, not only those that may have changed
 */
import { REGISTER, type RegisterEntry } from "../../data/curated/councils";
import { councilMatcher } from "../lib/council-names";
import { fetchBytes, fetchJson, fetchText } from "../lib/http";
import { readOds } from "../lib/ods";
import type { Job, JobContext } from "../lib/job";
import { refusalOutcome } from "../lib/reads";
import { addDays, today } from "../lib/util";
import { atCqc, BEST_VALUE, CQC_MAP, cqcPage, cqcSlug, INTERVENTIONS, OFSTED_API, OFSTED_PAGE, ofstedFile, parseBestValue, parseCqcReport, parseInterventions, parseOfsted, parseSiteMap, usualCqcSlug, type Intervention, type Notice, type OfstedEntry, type Rating } from "../sources/regulators";

export interface CareRatings {
  /** When the Commission's site was last asked. */
  readAt: string;
  /** By council id: the rating, its page, the day the report came out, and the day we last saw it there. */
  councils: Record<string, { rating: Rating; url: string; published?: string | null; seen?: string }>;
  /** The day the site map was drawn up when it was last read whole. */
  map?: string;
  /** Every report's page, by what the Commission calls the council: the day the map says it changed, and the day it was last read. */
  pages?: Record<string, { changed?: string; read?: string }>;
}

export interface RegulatorsState {
  /** The Care Quality Commission's rating of each council's adult social care, by council id. */
  cqc: CareRatings | null;
  /** Best Value Notices in force, by council id, newest first. */
  bestValue: { readAt: string; councils: Record<string, Omit<Notice, "name">[]> } | null;
  /** Councils under statutory intervention or inspection by the Government now, by council id. */
  interventions?: { readAt: string; councils: Record<string, Omit<Intervention, "name">> } | null;
  /** Ofsted's latest judgement of each council's children's services, by council id, as at the day its yearly list gives. */
  ofsted?: { readAt: string; asAt: string | null; page: string; councils: Record<string, Omit<OfstedEntry, "code" | "name">> } | null;
}

/** Care reports read in one night at most. */
const REPORTS_A_NIGHT = 40;
/** How long one is left alone while the site map says that it hasn't changed, and where the map doesn't list it. */
const LOOK_AGAIN = { listed: 28, unlisted: 7 };
/** More reports than this gone in one night means that the Commission has moved its pages, not that it has withdrawn them. */
const GONE_A_NIGHT = 5;

/** The care reports to read tonight: those never read, those the map says have changed since, and those not looked at for some time. The longest unread come first. */
export function reportsDue(pages: NonNullable<CareRatings["pages"]>, day: string): string[] {
  return Object.entries(pages)
    .filter(([, p]) => !p.read || (p.changed !== undefined && p.changed >= p.read) || p.read <= addDays(day, -(p.changed ? LOOK_AGAIN.listed : LOOK_AGAIN.unlisted)))
    .sort(([a, x], [b, y]) => (x.read ?? "").localeCompare(y.read ?? "") || a.localeCompare(b))
    .map(([slug]) => slug);
}

/**
 * Each council's rating for adult social care, from the page of its report. The Commission's site map says which pages
 * there are and when each changed, so the map is asked for each night and read whole only when it has been drawn up
 * again. It leaves some reports out, so those held are looked at whether it lists them or not, and a council with no
 * rating is looked for each week at the address it would usually have.
 */
export async function careRatings(ctx: JobContext, held: CareRatings | null, withDuties: RegisterEntry[]): Promise<CareRatings | null> {
  const day = today();
  const council = councilMatcher(withDuties);
  const councils = Object.fromEntries(Object.entries(held?.councils ?? {}).map(([id, c]) => [id, { ...c, seen: c.seen ?? held?.readAt.slice(0, 10) }]));
  const pages: NonNullable<CareRatings["pages"]> = { ...held?.pages };
  for (const c of withDuties) {
    const slug = councils[c.id] ? cqcSlug(councils[c.id].url) : usualCqcSlug(c.short);
    if (slug) pages[slug] ??= {};
  }
  const next: CareRatings = { readAt: held?.readAt ?? new Date().toISOString(), councils, map: held?.map, pages };

  const index = await fetchText(CQC_MAP, { fresh: true });
  const parts = index.ok ? parseSiteMap(index.text) : [];
  if (!parts.length) {
    ctx.warn(`CQC: the site map could not be read (${index.ok ? "it lists nothing" : index.error}); keeping what was held`);
    // A site that turns us away is asked for nothing more.
    if (!index.ok && ["robots", "challenge"].includes(refusalOutcome(index))) return held;
  } else {
    next.readAt = new Date().toISOString();
    const drawn = parts.map((p) => p.changed ?? "").sort().at(-1);
    if (!drawn || drawn !== held?.map) {
      let whole = true;
      for (const part of parts) {
        const r = await fetchText(atCqc(part.url), { fresh: true });
        if (!r.ok) {
          ctx.warn(`CQC: part of the site map could not be read (${r.error}); it is read again tomorrow`);
          whole = false;
          break;
        }
        for (const { url, changed } of parseSiteMap(r.text)) {
          const slug = cqcSlug(url);
          if (slug) pages[slug] = { ...pages[slug], ...(changed ? { changed } : {}) };
        }
      }
      if (whole) next.map = drawn;
    }
  }

  const due = ctx.args.force === true ? Object.keys(pages) : reportsDue(pages, day).slice(0, REPORTS_A_NIGHT);
  const unclear: string[] = [];
  const gone: string[] = [];
  for (const slug of due) {
    const url = cqcPage(slug);
    const r = await fetchText(url, { fresh: true, retries: 1 });
    if (!r.ok) {
      const why = refusalOutcome(r);
      if (why === "missing") {
        gone.push(slug);
        continue;
      }
      ctx.warn(`CQC: ${slug}: ${r.error}; keeping what was held`);
      if (why !== "failed") break;
      continue;
    }
    ctx.count("cqc reports read");
    pages[slug] = { ...pages[slug], read: day };
    const report = parseCqcReport(r.text);
    if (!report) {
      unclear.push(slug);
      continue;
    }
    const c = council(report.name);
    if (!c) {
      ctx.warn(`CQC: no one council matches "${report.name}"`);
      ctx.count("cqc unmatched");
      continue;
    }
    const had = councils[c.id];
    // Where a council has two pages, the later report counts.
    if (had && had.url !== url && (had.published ?? "") > (report.published ?? "")) continue;
    councils[c.id] = { rating: report.rating, url, published: report.published, seen: day };
  }
  if (unclear.length) ctx.warn(`CQC: no clear rating on ${unclear.length} reports (${unclear.slice(0, 5).join(", ")}); keeping what was held`);
  // A page listed before it is put up has nothing held to lose.
  const withdrawn = Object.keys(councils).filter((id) => gone.some((slug) => councils[id].url === cqcPage(slug)));
  if (withdrawn.length > GONE_A_NIGHT) ctx.warn(`CQC: ${withdrawn.length} reports are no longer at their addresses; keeping their ratings, as the pages may have moved`);
  else {
    for (const id of withdrawn) delete councils[id];
    for (const slug of gone) pages[slug] = { ...pages[slug], read: day };
    if (withdrawn.length) ctx.warn(`CQC: took off the ratings of ${withdrawn.join(", ")}, whose reports are no longer there`);
  }
  ctx.count("cqc ratings", Object.keys(councils).length);
  return Object.keys(councils).length ? next : held;
}

/** Keeps what was held when a read comes back at under half its size: a page that changed shape reads as nearly empty. */
function shrunk(ctx: JobContext, what: string, had: number, got: number): boolean {
  if (got >= had / 2) return false;
  ctx.warn(`${what}: only ${got} came back where ${had} were held; keeping what was held`);
  return true;
}

export const regulatorsJob: Job = {
  name: "regulators",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'regulators'", expr: "value::text" }] }],
  description: "The care regulator's and Ofsted's ratings, and the Government's interventions and Best Value Notices, for each council",
  async run(ctx) {
    const before = (await ctx.getState<RegulatorsState>("regulators")) ?? { cqc: null, bestValue: null };
    const next: RegulatorsState = { ...before };
    const now = new Date().toISOString();
    const england = REGISTER.filter((c) => c.current && c.nation === "England");
    // Only councils with social care duties are rated; districts are not, and a district can share a county's name.
    const withDuties = england.filter((c) => c.kind !== "district" && c.kind !== "combined");
    const socialCare = councilMatcher(withDuties);
    const anyEnglish = councilMatcher(england);

    next.cqc = await careRatings(ctx, before.cqc, withDuties);

    const bv = await fetchJson(BEST_VALUE, { fresh: true });
    if (!bv.ok) ctx.warn(`Best Value Notices: ${bv.error}; keeping what was held`);
    else {
      const notices = parseBestValue(bv.data);
      const councils: NonNullable<RegulatorsState["bestValue"]>["councils"] = {};
      for (const n of notices) {
        const c = anyEnglish(n.name);
        if (!c) {
          ctx.warn(`Best Value Notices: no one council matches "${n.name}"`);
          ctx.count("notices unmatched");
          continue;
        }
        (councils[c.id] ??= []).push({ title: n.title, url: n.url, updated: n.updated });
      }
      const had = Object.keys(before.bestValue?.councils ?? {}).length;
      // An empty list is believable only when little was held: notices do lapse.
      if (!notices.length && had > 2) ctx.warn(`Best Value Notices: none came back where ${had} councils had one; keeping what was held`);
      else next.bestValue = { readAt: now, councils };
      ctx.count("councils with a notice", Object.keys(councils).length);
    }

    const iv = await fetchJson(INTERVENTIONS, { fresh: true });
    if (!iv.ok) ctx.warn(`Interventions: ${iv.error}; keeping what was held`);
    else {
      const list = parseInterventions(iv.data);
      const councils: NonNullable<RegulatorsState["interventions"]>["councils"] = {};
      for (const n of list) {
        const c = anyEnglish(n.name);
        if (!c) {
          // Fire authorities and combined authorities are on the list too; they have no page here.
          ctx.count("interventions not a council here");
          continue;
        }
        councils[c.id] = { kind: n.kind, title: n.title, url: n.url, updated: n.updated };
      }
      const had = Object.keys(before.interventions?.councils ?? {}).length;
      // An intervention lasts years: a list that comes back empty where several were held has changed shape.
      if (!list.length && had > 2) ctx.warn(`Interventions: none came back where ${had} councils had one; keeping what was held`);
      else next.interventions = { readAt: now, councils };
      ctx.count("councils under intervention or inspection", Object.keys(councils).length);
    }

    // Ofsted's list is a spreadsheet on gov.uk; its address comes from gov.uk's record of the statistics page.
    const page = await fetchJson(OFSTED_API, { fresh: true });
    const file = page.ok ? ofstedFile(page.data) : null;
    const bytes = file ? await fetchBytes(file) : null;
    if (!page.ok || !file || !bytes?.ok) ctx.warn(`Ofsted: ${!page.ok ? page.error : !file ? "no spreadsheet on the statistics page" : bytes && !bytes.ok ? bytes.error : "not read"}; keeping what was held`);
    else {
      const { asAt, entries } = parseOfsted(readOds(bytes.bytes));
      const byCode = new Map(england.filter((c) => c.gss).map((c) => [c.gss!, c]));
      const councils: NonNullable<RegulatorsState["ofsted"]>["councils"] = {};
      for (const e of entries) {
        // The area code first; the name where the register still holds a code from before a boundary change.
        const c = byCode.get(e.code) ?? socialCare(e.name);
        if (!c) {
          ctx.warn(`Ofsted: no one council matches "${e.name}" (${e.code})`);
          ctx.count("ofsted unmatched");
          continue;
        }
        councils[c.id] = { judgement: e.judgement, rating: e.rating, inspected: e.inspected, published: e.published, url: e.url };
      }
      if (!shrunk(ctx, "Ofsted", Object.keys(before.ofsted?.councils ?? {}).length, Object.keys(councils).length) && Object.keys(councils).length) next.ofsted = { readAt: now, asAt, page: OFSTED_PAGE, councils };
      else if (!Object.keys(councils).length) ctx.warn("Ofsted: no judgements read from the spreadsheet; keeping what was held");
      ctx.count("ofsted judgements", Object.keys(councils).length);
    }

    await ctx.setState("regulators", next);
  },
};
