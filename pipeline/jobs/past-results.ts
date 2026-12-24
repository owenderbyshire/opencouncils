/**
 * How the councils and wards voting on the next election day voted from 2006 to 2021, before the results the
 * `ward-results` job reads. England, Scotland and Wales come from an academic archive
 * (pipeline/sources/results-archive.ts, CC BY-SA). It leaves out Northern Ireland, whose election of 2 May 2019 comes
 * from Democracy Club's export (CC BY): the only one there before 2022 that either holds.
 *
 * Kept as one `pipeline_state` entry for each council, "past-results:<council id>": party by party, without candidates'
 * names. A ward keeps only results held since the map it votes on next began, so `ward-results` goes first.
 *
 * Run by hand, and again only when a council's wards or map change: results this old don't.
 *
 *   pnpm pipeline past-results [--file saved-archive.csv] [--dry]   (--dry reads and counts, and stores nothing)
 */
import { readFileSync } from "node:fs";
import { REGISTER } from "../../data/curated/councils";
import { councilElections, pastResults, wardKey, type ElectionTotals, type PastResult } from "../../src/lib/past-results";
import { daySummary, refusals } from "../lib/democracy-club";
import type { Job, JobContext } from "../lib/job";
import { argString } from "../lib/util";
import { parseResultsCsv, PAUSED, readExport } from "../sources/dc-results";
import { ordinaryDays, parseArchive, readArchive, type CouncilDays } from "../sources/results-archive";
import type { ElectionDayState } from "./election-day";
import { slugOf, type CouncilWardResults } from "./ward-results";

export const NORTHERN_IRELAND_DAY = "2019-05-02";
/** The archive's name for a council that has changed its own since. */
const FORMER_IDS: Record<string, string> = { "folkestone-and-hythe": "shepway" };

export interface CouncilPastResults {
  readAt: string;
  /** By ward id, newest first. */
  wards: Record<string, PastResult[]>;
  /** The whole council's seats on each election day, newest first. */
  elections: ElectionTotals[];
}

/** A council's first election can come up to a year before the council itself. An earlier one was for another council by the same name. */
export const countsFrom = (start: string | null) => start && `${Number(start.slice(0, 4)) - 1}${start.slice(4)}`;

/** One council's record from its election days. `next` is what `ward-results` holds: the wards voting next and the map they vote on. */
export function councilPastResults(days: CouncilDays, next: Pick<CouncilWardResults, "wards" | "newWards" | "boundaries"> | null, readAt: string): CouncilPastResults {
  const start = next?.boundaries?.start;
  const sameMap = start ? [...days].filter(([date]) => date >= start).sort(([a], [b]) => b.localeCompare(a)) : [];
  const wards: CouncilPastResults["wards"] = {};
  for (const id of next ? [...next.wards.map((w) => w.ward), ...next.newWards] : []) {
    const results = pastResults(sameMap.flatMap(([, held]) => held.get(wardKey(id)) ?? []));
    if (results.length) wards[id] = results;
  }
  return { readAt, wards, elections: councilElections([...days.values()]) };
}

/** The name each party goes by now, by its id: Democracy Club's, from the results held since 2022. */
export function partyNames(held: Pick<CouncilWardResults, "wards" | "earlier">[]): Map<string, string> {
  const ofWards = held.flatMap((h) => h.wards.flatMap((w) => w.candidates));
  const ofEarlier = held.flatMap((h) => Object.values(h.earlier ?? {}).flatMap((list) => list.flatMap((r) => r.parties)));
  return new Map([...ofEarlier, ...ofWards].map((p) => [p.partyId, p.party]));
}

/** For a trial run's log: how many of each day's wards are, by name, on the map the council votes on next. All of them should be from the day it began. */
function onTheMap(days: CouncilDays, next: CouncilWardResults | null): string {
  const names = new Set([...(next?.wards.map((w) => w.ward) ?? []), ...(next?.newWards ?? [])].map(wardKey));
  const seen = [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, held]) => `${date} ${[...held.keys()].filter((k) => names.has(k)).length}/${held.size}`);
  return `map of ${next?.boundaries?.start ?? "unknown date"}, ${names.size} wards; on it by name ${seen.join(", ")}`;
}

/** Northern Ireland's councils on that one day, by Democracy Club's id. Empty when it could not be read. */
async function northernIreland(ctx: JobContext, dry: boolean): Promise<Map<string, CouncilDays>> {
  if (PAUSED) {
    ctx.log(`${PAUSED}; keeping what is held for Northern Ireland`);
    return new Map();
  }
  const { refusedAt, refused } = await refusals(ctx, dry);
  if (refusedAt) {
    ctx.warn(`Democracy Club refused us on ${refusedAt}; keeping what is held for Northern Ireland`);
    return new Map();
  }
  const r = await readExport(NORTHERN_IRELAND_DAY);
  if (!r.ok) {
    ctx.warn(`${NORTHERN_IRELAND_DAY}: could not be read (${r.error}); keeping what is held for Northern Ireland`);
    if (r.refused) await refused();
    return new Map();
  }
  const day = parseResultsCsv(r.text);
  ctx.log(daySummary(NORTHERN_IRELAND_DAY, day));
  return new Map([...day].map(([council, wards]) => [council, new Map([[NORTHERN_IRELAND_DAY, new Map([...wards].map(([id, w]) => [wardKey(id), w]))]])]));
}

export const pastResultsJob: Job = {
  name: "past-results",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key like 'past-results:%'", expr: "(value - 'readAt')::text" }] }],
  description: "Council results from 2006 to 2021 for the councils voting next time, from an open archive (by hand)",
  async run(ctx) {
    const day = await ctx.getState<ElectionDayState>("election-day");
    if (!day || !Object.keys(day.councils).length) {
      ctx.warn("no election-day list held yet: run election-day first");
      return;
    }
    const file = argString(ctx.args, "file");
    const dry = ctx.args.dry === true;
    const read = file ? { ok: true as const, text: readFileSync(file, "utf8") } : await readArchive();
    if (!read.ok) {
      ctx.warn(`the archive could not be read (${read.error}); keeping what is held`);
      return;
    }
    const next = new Map<string, CouncilWardResults | null>();
    for (const id of Object.keys(day.councils)) next.set(id, await ctx.getState<CouncilWardResults>(`ward-results:${id}`));
    const archive = parseArchive(read.text, partyNames([...next.values()].filter((h) => h !== null)));
    const inNorthernIreland = new Set(REGISTER.filter((c) => c.nation === "Northern Ireland").map((c) => c.id));
    const starts = new Map(REGISTER.map((c) => [c.id, c.startDate]));
    const ni = file ? new Map<string, CouncilDays>() : await northernIreland(ctx, dry);

    const readAt = new Date().toISOString();
    const perDay = new Map<string, { councils: number; totals: number; seats: number }>();
    for (const [id, e] of Object.entries(day.councils)) {
      const slug = slugOf(e.id);
      const days = inNorthernIreland.has(id) ? (ni.get(slug) ?? new Map()) : ordinaryDays(archive, [id, slug, FORMER_IDS[id] ?? id], countsFrom(starts.get(id) ?? null));
      if (!days.size) {
        ctx.log(`${id}: nothing before 2022`);
        ctx.count("councils with nothing before 2022");
        continue;
      }
      const held = councilPastResults(days, next.get(id) ?? null, readAt);
      if (!dry) await ctx.setState(`past-results:${id}`, held);
      else ctx.log(`${id}: ${onTheMap(days, next.get(id) ?? null)}`);
      for (const date of days.keys()) {
        const n = perDay.get(date) ?? { councils: 0, totals: 0, seats: 0 };
        const total = held.elections.find((x) => x.date === date);
        perDay.set(date, { councils: n.councils + 1, totals: n.totals + (total ? 1 : 0), seats: n.seats + (total?.seats ?? 0) });
        if (!total) ctx.log(`${id}: ${date} left out, a winner is missing`);
      }
      ctx.count("councils");
      ctx.count("wards with a result", Object.keys(held.wards).length);
      ctx.count("ward results", Object.values(held.wards).reduce((n, list) => n + list.length, 0));
      ctx.count("council election days with every winner named", held.elections.length);
    }
    for (const [date, n] of [...perDay].sort(([a], [b]) => a.localeCompare(b))) ctx.log(`${date}: ${n.councils} councils, ${n.totals} with every winner named, ${n.seats} seats`);
  },
};
