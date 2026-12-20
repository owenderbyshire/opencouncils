/**
 * What the regulators and the Government have published about each council
 * (pipeline/sources/regulators.ts), kept as one `pipeline_state` entry,
 * "regulators". Each source is read by itself: one that fails, or comes back
 * much shorter than what is held, keeps what it had.
 *
 *   pnpm pipeline regulators
 */
import { REGISTER } from "../../data/curated/councils";
import { councilMatcher } from "../lib/council-names";
import { fetchBytes, fetchJson } from "../lib/http";
import { readOds } from "../lib/ods";
import type { Job, JobContext } from "../lib/job";
import { BEST_VALUE, INTERVENTIONS, OFSTED_API, OFSTED_PAGE, ofstedFile, parseBestValue, parseInterventions, parseOfsted, readCqc, type Intervention, type Notice, type OfstedEntry, type Rating } from "../sources/regulators";

export interface RegulatorsState {
  /** The Care Quality Commission's rating of each council's adult social care, by council id. */
  cqc: { readAt: string; councils: Record<string, { rating: Rating; url: string }> } | null;
  /** Best Value Notices in force, by council id, newest first. */
  bestValue: { readAt: string; councils: Record<string, Omit<Notice, "name">[]> } | null;
  /** Councils under statutory intervention or inspection by the Government now, by council id. */
  interventions?: { readAt: string; councils: Record<string, Omit<Intervention, "name">> } | null;
  /** Ofsted's latest judgement of each council's children's services, by council id, as at the day its yearly list gives. */
  ofsted?: { readAt: string; asAt: string | null; page: string; councils: Record<string, Omit<OfstedEntry, "code" | "name">> } | null;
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
    const socialCare = councilMatcher(england.filter((c) => c.kind !== "district" && c.kind !== "combined"));
    const anyEnglish = councilMatcher(england);

    const cqc = await readCqc();
    if (!cqc.ok) ctx.warn(`CQC: ${cqc.error}; keeping what was held`);
    else {
      const councils: NonNullable<RegulatorsState["cqc"]>["councils"] = {};
      for (const e of cqc.entries) {
        const c = socialCare(e.name);
        if (!c) {
          ctx.warn(`CQC: no one council matches "${e.name}"`);
          ctx.count("cqc unmatched");
          continue;
        }
        councils[c.id] = { rating: e.rating, url: e.url };
      }
      if (!shrunk(ctx, "CQC", Object.keys(before.cqc?.councils ?? {}).length, Object.keys(councils).length)) next.cqc = { readAt: now, councils };
      ctx.count("cqc ratings", Object.keys(councils).length);
    }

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
