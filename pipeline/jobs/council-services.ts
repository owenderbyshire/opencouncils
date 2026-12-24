/**
 * How each council's services are doing, by the Welsh Government's own figures (data/curated/service-figures.ts), for
 * the campaigns tool on Edau UK. Kept as one `pipeline_state` entry, "council-services". Wales only so far. A table
 * that can't be read, or has changed shape, keeps the figures held with the day they were read. Runs weekly, or with
 * --force.
 *
 *   pnpm pipeline council-services [--force] [--print]
 */
import { WELSH_MEASURES, WELSH_POPULATION, WELSH_SPENDING, WELSH_SPENDING_LINES, type Table, type WelshMeasure } from "../../data/curated/service-figures";
import { PartialFailure, type Job } from "../lib/job";
import { addTables, forEvery, latestFigure, readTable, shareOf, type HeldFigure, type Values } from "../sources/service-figures";
import { statsWalesRows, type CsvRecord } from "../sources/statswales";

const WEEK = 6 * 24 * 60 * 60 * 1000;

export type ReadFigure = HeldFigure & { readAt: string };
export interface CouncilServicesState {
  updatedAt: string;
  /** By the measure's key. */
  figures: Record<string, ReadFigure>;
  /** Pounds for each person, by the spending line's key. */
  spending: Record<string, ReadFigure>;
}

/** Stops the figure in hand, never the ones after it. */
class Unread extends Error {}

async function rowsOf(t: Table): Promise<CsvRecord[]> {
  const r = await statsWalesRows(t.dataset, t.filters);
  if (!r.ok) throw new Unread(r.error);
  return r.rows;
}

function valuesOf(rows: CsvRecord[], t: Table): Values {
  const r = readTable(rows, t);
  if (!r.ok) throw new Unread(r.error);
  return r.values;
}

/** The rows of a table that carry one code in a column. */
const only = (rows: CsvRecord[], column: string, code: string) => rows.filter((r) => r[`${column}_reference`] === code);

async function readMeasure({ read }: WelshMeasure, population: () => Values): Promise<Values> {
  if (read.how === "share") {
    const rows = await rowsOf(read.table);
    const [some, all] = [read.top, read.of].map((code) => valuesOf(only(rows, read.column, code), read.table));
    return shareOf(some, all);
  }
  if (read.how === "per-10000") return forEvery(10_000, valuesOf(await rowsOf(read.table), read.table), population());
  const councils = valuesOf(await rowsOf(read.councils), read.councils);
  return read.wales ? new Map([...councils, ...valuesOf(await rowsOf(read.wales), read.wales)]) : councils;
}

export const councilServicesJob: Job = {
  name: "council-services",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'council-services'", expr: "value::text" }] }],
  description: "Schools, social care, housing, waste and spending by council in Wales, from the Welsh Government's tables",
  async run(ctx) {
    const held = await ctx.getState<CouncilServicesState>("council-services");
    if (!ctx.args.force && held && Date.now() - Date.parse(held.updatedAt) < WEEK) return ctx.log(`read ${held.updatedAt.slice(0, 10)}; next after a week (or pass --force)`);
    const readAt = new Date().toISOString();
    const next: CouncilServicesState = { updatedAt: readAt, figures: { ...held?.figures }, spending: { ...held?.spending } };
    const problems: string[] = [];
    const attempt = async (name: string, work: () => Promise<void> | void) => {
      try {
        await work();
      } catch (e) {
        if (!(e instanceof Unread)) throw e;
        problems.push(`${name}: ${e.message}`);
      }
    };
    const keep = (into: Record<string, ReadFigure>, key: string, figure: HeldFigure | null) => {
      if (!figure) throw new Unread("no period with a figure for Wales and enough councils");
      into[key] = { ...figure, readAt };
      const gaps = Object.keys(figure.councils).filter((id) => figure.councils[id][0] === null);
      ctx.count("figures");
      ctx.log(`${key}: ${figure.period}, Wales ${figure.wales[0]?.toFixed(1)}${gaps.length ? `; none for ${gaps.join(", ")}` : ""}`);
    };

    let people: Values | null = null;
    await attempt("population", async () => void (people = valuesOf(await rowsOf(WELSH_POPULATION), WELSH_POPULATION)));
    const population = () => {
      if (!people) throw new Unread("the population wasn't read");
      return people;
    };
    for (const m of WELSH_MEASURES) await attempt(m.key, async () => keep(next.figures, m.key, latestFigure(await readMeasure(m, population), m.period)));

    // One table of every council's accounts, in thousands of pounds, serves every line of spending.
    let accounts: CsvRecord[] = [];
    await attempt("spending", async () => void (accounts = await rowsOf(WELSH_SPENDING)));
    if (accounts.length)
      for (const s of WELSH_SPENDING_LINES)
        await attempt(s.key, () => {
          const lines = s.lines.map((code) => valuesOf(only(accounts, "Service", code), WELSH_SPENDING));
          keep(next.spending, s.key, latestFigure(forEvery(1000, addTables(lines), population()), "year"));
        });

    if (ctx.args.print === true) ctx.log(JSON.stringify(next));
    await ctx.setState("council-services", next);
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
