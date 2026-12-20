/**
 * What households pay each council this year (pipeline/sources/council-tax.ts),
 * kept as one `pipeline_state` entry, "council-tax". Each nation is read by
 * itself, once a week: the tables come out once a year. A read that fails, or
 * comes back much shorter than what is held, keeps what it had.
 *
 *   pnpm pipeline council-tax [--force]
 */
import { REGISTER, type RegisterEntry } from "../../data/curated/councils";
import { councilMatcher } from "../lib/council-names";
import { fetchBytes, fetchJson, fetchText } from "../lib/http";
import type { Job } from "../lib/job";
import { readOds } from "../lib/ods";
import { readXlsx } from "../lib/xlsx";
import { ENGLAND_API, ENGLAND_PAGE, NI_RATES, WALES_PAGE, englandFile, parseEngland, parseNiRates, parseWales, walesFile } from "../sources/council-tax";

export interface CouncilTaxState {
  /** England: Band D for the year, by council id. `area` is the whole bill where the council sends the bills; `own` is the part the council sets. */
  england: { readAt: string; year: string; page: string; average: number | null; councils: Record<string, { area: number | null; own: number | null; ownChange: number | null }> } | null;
  /** Wales: the whole average Band D bill in each council's area, the council's own part and the bill's rise on the year before in per cent. */
  wales?: { readAt: string; year: string; page: string; average: number | null; councils: Record<string, { area: number; own: number | null; areaChange: number | null }> } | null;
  /** Northern Ireland: each council's domestic district rate and the regional rate, in pounds per pound of capital value. */
  ni: { readAt: string; year: string | null; page: string; councils: Record<string, { district: number; regional: number }> } | null;
}

const WEEK = 6 * 24 * 60 * 60 * 1000;
const recent = (held: { readAt: string; page: string } | null, page: string) => !!held && held.page === page && Date.now() - Date.parse(held.readAt) < WEEK;

export const councilTaxJob: Job = {
  name: "council-tax",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'council-tax'", expr: "value::text" }] }],
  description: "Band D council tax in England and Wales and district rates in Northern Ireland, from each government's own tables",
  async run(ctx) {
    const before = (await ctx.getState<CouncilTaxState>("council-tax")) ?? { england: null, ni: null };
    const next: CouncilTaxState = { ...before };
    const now = new Date().toISOString();
    const force = ctx.args.force === true;
    const current = REGISTER.filter((c) => c.current && c.kind !== "combined");

    if (!force && recent(before.england, ENGLAND_PAGE)) ctx.count("england read this week");
    else {
      // The spreadsheet's address comes from gov.uk's record of the statistics page.
      const page = await fetchJson(ENGLAND_API, { fresh: true });
      const file = page.ok ? englandFile(page.data) : null;
      const bytes = file ? await fetchBytes(file) : null;
      if (!page.ok || !file || !bytes?.ok) ctx.warn(`England: ${!page.ok ? page.error : !file ? "no spreadsheet of tables 1 to 9 on the statistics page" : bytes && !bytes.ok ? bytes.error : "not read"}; keeping what was held`);
      else {
        const got = parseEngland(readOds(bytes.bytes));
        const england = current.filter((c) => c.nation === "England");
        const byCode = new Map(england.filter((c) => c.gss).map((c) => [c.gss!, c]));
        // The name is the fallback where the register still holds a code from before a boundary change. A county and a district can share a name.
        const county = councilMatcher(england.filter((c) => c.kind === "county"));
        const billing = councilMatcher(england.filter((c) => c.kind !== "county"));
        const councils: NonNullable<CouncilTaxState["england"]>["councils"] = {};
        for (const r of got.rows) {
          // The Greater London Authority has a row; it has no page here.
          if (r.code.startsWith("E12")) continue;
          const c: RegisterEntry | null = byCode.get(r.code) ?? (r.code.startsWith("E10") ? county(r.name) : billing(r.name));
          if (!c) {
            ctx.warn(`England: no one council matches "${r.name}" (${r.code})`);
            ctx.count("england unmatched");
            continue;
          }
          if (r.area === null && r.own === null) continue;
          councils[c.id] = { area: r.area, own: r.own, ownChange: r.ownChange };
        }
        const had = Object.keys(before.england?.councils ?? {}).length;
        const n = Object.keys(councils).length;
        if (!got.year || !n) ctx.warn("England: the tables were not found in the spreadsheet; keeping what was held");
        else if (n < had / 2) ctx.warn(`England: only ${n} councils came back where ${had} were held; keeping what was held`);
        else next.england = { readAt: now, year: got.year, page: ENGLAND_PAGE, average: got.average, councils };
        ctx.count("england councils", n);
      }
    }

    if (!force && recent(before.wales ?? null, WALES_PAGE)) ctx.count("wales read this week");
    else {
      // The spreadsheet's address comes from the Welsh Government's statistics page.
      const page = await fetchText(WALES_PAGE, { fresh: true });
      const file = page.ok ? walesFile(page.text) : null;
      const bytes = file ? await fetchBytes(file) : null;
      if (!page.ok || !file || !bytes?.ok) ctx.warn(`Wales: ${!page.ok ? page.error : !file ? "no spreadsheet on the statistics page" : bytes && !bytes.ok ? bytes.error : "not read"}; keeping what was held`);
      else {
        const got = parseWales(readXlsx(bytes.bytes));
        const match = councilMatcher(current.filter((c) => c.nation === "Wales"));
        const councils: NonNullable<CouncilTaxState["wales"]>["councils"] = {};
        for (const r of got.rows) {
          const c = match(r.name);
          if (!c) {
            ctx.warn(`Wales: no one council matches "${r.name}"`);
            ctx.count("wales unmatched");
            continue;
          }
          councils[c.id] = { area: r.area, own: r.own, areaChange: r.areaChange };
        }
        const had = Object.keys(before.wales?.councils ?? {}).length;
        const n = Object.keys(councils).length;
        if (!got.year || !n) ctx.warn("Wales: the tables were not found in the spreadsheet; keeping what was held");
        else if (n < had / 2) ctx.warn(`Wales: only ${n} councils came back where ${had} were held; keeping what was held`);
        else next.wales = { readAt: now, year: got.year, page: WALES_PAGE, average: got.average, councils };
        ctx.count("wales councils", n);
      }
    }

    if (!force && recent(before.ni, NI_RATES)) ctx.count("northern ireland read this week");
    else {
      const page = await fetchText(NI_RATES, { fresh: true });
      if (!page.ok) ctx.warn(`Northern Ireland: ${page.error}; keeping what was held`);
      else {
        const got = parseNiRates(page.text);
        const match = councilMatcher(current.filter((c) => c.nation === "Northern Ireland"));
        const councils: NonNullable<CouncilTaxState["ni"]>["councils"] = {};
        for (const r of got.rows) {
          const c = match(r.name);
          if (!c) {
            ctx.warn(`Northern Ireland: no one council matches "${r.name}"`);
            ctx.count("northern ireland unmatched");
            continue;
          }
          councils[c.id] = { district: r.district, regional: r.regional };
        }
        const had = Object.keys(before.ni?.councils ?? {}).length;
        const n = Object.keys(councils).length;
        if (!n) ctx.warn("Northern Ireland: no rates read from the page; keeping what was held");
        else if (n < had / 2) ctx.warn(`Northern Ireland: only ${n} councils came back where ${had} were held; keeping what was held`);
        else next.ni = { readAt: now, year: got.year, page: NI_RATES, councils };
        ctx.count("northern ireland councils", n);
      }
    }

    await ctx.setState("council-tax", next);
  },
};
