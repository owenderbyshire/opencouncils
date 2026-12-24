/**
 * How each council's services in England are doing, by the Government's own figures
 * (data/curated/service-figures-england.ts), for the campaigns tool on Edau UK. Kept as one `pipeline_state` entry,
 * "council-services-england". A file that can't be read, or has changed shape, keeps the figures held with the day they
 * were read. Runs weekly, or with --force. --dry reads everything and stores nothing.
 *
 *   pnpm pipeline council-services-england [--force] [--dry] [--print]
 */
import { ENGLAND_PAGES, ENGLAND_POPULATION, ENGLISH_SPENDING_LINES, ONS_LOCAL, SCHOOL_INDICATORS } from "../../data/curated/service-figures-england";
import { fetchBytes, fetchJson, fetchText } from "../lib/http";
import { PartialFailure, type Job } from "../lib/job";
import { readXlsx } from "../lib/xlsx";
import { parseOds, type Sheet } from "../sources/ods";
import {
  careSatisfaction,
  ENGLAND,
  govukFiles,
  homelessnessEnded,
  homelessnessFiles,
  householdWaste,
  landlords,
  localStatistic,
  onsEdition,
  onsFile,
  population,
  roadCondition,
  spendingPerPerson,
  temporaryHousing,
  Unread,
  type EnglandFigure,
  type GovukFile,
} from "../sources/service-figures-england";

const WEEK = 6 * 24 * 60 * 60 * 1000;
const ONS = "https://www.ons.gov.uk";

export type ReadEnglandFigure = EnglandFigure & { readAt: string };
export interface EnglandServicesState {
  updatedAt: string;
  /** Official figures and national surveys, by the measure's or the survey's key. */
  figures: Record<string, ReadEnglandFigure>;
  /** Pounds for each person, by the spending line's key. */
  spending: Record<string, ReadEnglandFigure>;
}

async function json(url: string): Promise<unknown> {
  const r = await fetchJson(url, { fresh: true, timeoutMs: 60_000 });
  if (!r.ok) throw new Unread(`${url}: ${r.error}`);
  return r.data;
}

const filesOn = async (page: string): Promise<GovukFile[]> => govukFiles(await json(page.replace("https://www.gov.uk/", "https://www.gov.uk/api/content/")));

async function sheets(url: string | undefined, what: string): Promise<Sheet[]> {
  if (!url) throw new Unread(`the page has no file for ${what}`);
  const r = await fetchBytes(url);
  if (!r.ok) throw new Unread(`${url}: ${r.error}`);
  return /\.xlsx(\?|$)/i.test(url) ? readXlsx(r.bytes) : parseOds(r.bytes);
}

/** The first file whose address matches. */
const file = (files: GovukFile[], name: RegExp) => files.find((f) => name.test(f.url))?.url;

export const councilServicesEnglandJob: Job = {
  name: "council-services-england",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'council-services-england'", expr: "value::text" }] }],
  description: "Schools, roads, waste, housing, social care and spending by council in England, from the Government's tables",
  async run(ctx) {
    const held = await ctx.getState<EnglandServicesState>("council-services-england");
    const dry = ctx.args.dry === true;
    if (!ctx.args.force && !dry && held && Date.now() - Date.parse(held.updatedAt) < WEEK) return ctx.log(`read ${held.updatedAt.slice(0, 10)}; next after a week (or pass --force)`);
    const readAt = new Date().toISOString();
    const next: EnglandServicesState = { updatedAt: readAt, figures: { ...held?.figures }, spending: { ...held?.spending } };
    const problems: string[] = [];
    const attempt = async (name: string, work: () => Promise<void> | void) => {
      try {
        await work();
      } catch (e) {
        if (!(e instanceof Unread)) throw e;
        problems.push(`${name}: ${e.message}`);
      }
    };
    const keep = (key: string, read: () => EnglandFigure, into = next.figures) =>
      attempt(key, () => {
        const figure = read();
        into[key] = { ...figure, readAt };
        const all = Object.entries(figure.councils);
        const gaps = all.filter(([, v]) => v.now === null).map(([id]) => id);
        const beside = Object.entries(figure.beside).map(([k, [now]]) => `${k} ${now?.toFixed(1)}`).join(", ");
        ctx.count("figures");
        ctx.log(`${key}: ${figure.period}, ${beside}; ${all.length - gaps.length} councils${gaps.length ? `; none for ${gaps.join(", ")}` : ""}`);
      });

    for (const [key, name] of Object.entries(SCHOOL_INDICATORS))
      await attempt(key, async () => {
        const r = await fetchText(`${ONS_LOCAL}/api/v1/data/${name}.csv?geo=utla,${ENGLAND}&time=all`, { accept: "text/csv, */*", fresh: true });
        if (!r.ok) throw new Unread(`${r.url}: ${r.error}`);
        await keep(key, () => localStatistic(r.text));
      });

    await attempt("roads", async () => {
      const files = await filesOn(ENGLAND_PAGES.roads);
      await attempt("A, B and C roads", async () => {
        const main = await sheets(file(files, /\/rdc0120\.ods$/i), "A, B and C roads");
        await keep("roads-a", () => roadCondition(main, "RDC0120_A_Road_and_Motorway"));
        await keep("roads-bc", () => roadCondition(main, "RDC0120_B_and_C_Road"));
      });
      await attempt("smaller roads", async () => {
        const minor = await sheets(file(files, /\/rdc0130\.ods$/i), "smaller roads");
        await keep("roads-minor", () => roadCondition(minor, "RDC0130"));
      });
    });

    await attempt("waste", async () => {
      const waste = await sheets(file(await filesOn(ENGLAND_PAGES.waste), /\/LA_and_Regional_Spreadsheet_[^/]*\.ods$/i), "waste");
      await keep("recycling", () => householdWaste(waste, "recycled"));
      await keep("rubbish-per-home", () => householdWaste(waste, "left"));
    });

    await attempt("homelessness", async () => {
      const files = homelessnessFiles(await filesOn(ENGLAND_PAGES.homelessness));
      const { year, yearBefore, quarter, quarterBefore } = files;
      // Last year's file adds the figure to compare with. Without it, this year's still stands.
      const earlier = async (f: typeof year) => {
        let read: Sheet[] | null = null;
        if (f) await attempt(`homelessness, ${f.period}`, async () => void (read = await sheets(f.url, "homelessness")));
        return read;
      };
      if (year) {
        const [now, then] = [await sheets(year.url, "homelessness"), await earlier(yearBefore)];
        await keep("homelessness-prevented", () => homelessnessEnded(now, then, "P1", year.period, yearBefore?.period ?? null));
        await keep("homelessness-relieved", () => homelessnessEnded(now, then, "R1", year.period, yearBefore?.period ?? null));
      } else problems.push("homelessness: no year's tables on the page");
      if (quarter) {
        const [now, then] = [await sheets(quarter.url, "temporary housing"), await earlier(quarterBefore)];
        await keep("temporary-accommodation", () => temporaryHousing(now, then, quarter.period, quarterBefore?.period ?? null));
      } else problems.push("homelessness: no quarter's tables on the page");
    });

    await attempt("social care", async () => {
      const care = await sheets(file(await filesOn(ENGLAND_PAGES.care), /time-series-data\.ods$/i), "social care");
      await keep("care-users", () => careSatisfaction(care, "Table_1d"));
      await keep("carers", () => careSatisfaction(care, "Table_1e"));
    });

    await attempt("council landlords", async () => {
      const given = /-(\d{4})(\d{2})$/.exec(ENGLAND_PAGES.tenants);
      if (!given) throw new Unread("the page's address has no year");
      const homes = await sheets(file(await filesOn(ENGLAND_PAGES.tenants), /Full_Dataset[^/]*\.xlsx$/i), "council landlords");
      const read = (what: "satisfied" | "not-decent") => () => {
        const { unmatched, ...figure } = landlords(homes, what, `${given[1]}-${given[2]}`);
        if (unmatched.length) ctx.warn(`no one council matches ${unmatched.map((n) => `"${n}"`).join(", ")}`);
        return figure;
      };
      await keep("tenants", read("satisfied"));
      await keep("homes-not-decent", read("not-decent"));
    });

    await attempt("spending", async () => {
      const edition = onsEdition(await json(`${ONS}${ENGLAND_POPULATION}/data`));
      const name = edition ? onsFile(await json(`${ONS}${edition}/data`)) : null;
      if (!name) throw new Unread("the ONS's page has no file of population estimates");
      const people = population(await sheets(`${ONS}/file?uri=${edition}/${name}`, "population"));
      const files = await filesOn(ENGLAND_PAGES.spending);
      for (const form of ["RSX", "RO2", "RO5"] as const)
        await attempt(form, async () => {
          const sheet = (await sheets(file(files, new RegExp(`/${form}_LA_Data_[^/]*\\.ods$`)), form)).find((s) => new RegExp(`^${form}_LA_Data_\\d{6}$`).test(s.name));
          if (!sheet) throw new Unread("no sheet of councils");
          for (const l of ENGLISH_SPENDING_LINES.filter((x) => x.form === form)) await keep(l.key, () => spendingPerPerson(sheet, l.tier, l.lines, people), next.spending);
        });
    });

    if (ctx.args.print === true) ctx.log(JSON.stringify(next));
    if (dry) ctx.log("dry run: nothing stored");
    else await ctx.setState("council-services-england", next);
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
