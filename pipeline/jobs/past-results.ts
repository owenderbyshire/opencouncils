/**
 * What each ward and council voted for on the ordinary election days from 2016 to 2021, before the results the
 * `ward-results` job reads, from the same open export (Democracy Club, CC BY). Only councils voting on the next election
 * day. Kept as one `pipeline_state` entry for each, "past-results:<council id>": party by party, without candidates'
 * names. src/data/wards.ts shows a ward only the results held on the boundaries it votes on next.
 *
 * Run by hand, once: results this old don't change. Democracy Club's site refused a fast read on 23 December 2026, so
 * it reads five files, 15 seconds apart, and a refusal stops it as it stops the other two jobs.
 *
 *   pnpm pipeline past-results [--dir saved-exports] [--dry]   (--dry reads and counts, and stores nothing)
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { FILE_WAIT_MS, refusals, wait } from "../lib/democracy-club";
import type { Job } from "../lib/job";
import { argString } from "../lib/util";
import { councilElections, pastResults, type ElectionTotals, type PastResult } from "../../src/lib/past-results";
import { parseResultsCsv, readExport, resultsByWard } from "../sources/dc-results";
import type { ElectionDayState } from "./election-day";
import { slugOf } from "./ward-results";

/** Every ordinary council election day the source covers before those `ward-results` reads. None was held in 2020. */
export const EARLIER_DAYS = ["2016-05-05", "2017-05-04", "2018-05-03", "2019-05-02", "2021-05-06"] as const;

export interface CouncilPastResults {
  readAt: string;
  /** By ward id, newest first, whatever boundaries they were held on. */
  wards: Record<string, PastResult[]>;
  /** The whole council's seats on each of those days, newest first. */
  elections: ElectionTotals[];
}

/** One council's results from the files read. `ballots` are the wards voting next: only they are kept. */
export function councilPastResults(days: ReturnType<typeof parseResultsCsv>[], slug: string, ballots: string[] | undefined, readAt: string): CouncilPastResults {
  const byWard = resultsByWard(days, new Set([slug])).get(slug) ?? new Map();
  const wanted = new Set(ballots?.length ? ballots : byWard.keys());
  const wards: CouncilPastResults["wards"] = {};
  for (const [ward, list] of byWard) {
    const results = wanted.has(ward) ? pastResults(list) : [];
    if (results.length) wards[ward] = results;
  }
  return { readAt, wards, elections: councilElections(days, slug) };
}

export const pastResultsJob: Job = {
  name: "past-results",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key like 'past-results:%'", expr: "(value - 'readAt')::text" }] }],
  description: "Council results from 2016 to 2021 in the wards voting next time, from Democracy Club (by hand, once)",
  async run(ctx) {
    const day = await ctx.getState<ElectionDayState>("election-day");
    if (!day || !Object.keys(day.councils).length) {
      ctx.warn("no election-day list held yet: run election-day first");
      return;
    }
    const dir = argString(ctx.args, "dir");
    const dry = ctx.args.dry === true;
    const { refusedAt, refused } = await refusals(ctx, dry);
    if (refusedAt && !dir && ctx.args.force !== true) {
      ctx.warn(`the source refused us on ${refusedAt}; not asking again (--force to ask by hand)`);
      return;
    }
    const days: ReturnType<typeof parseResultsCsv>[] = [];
    for (const [i, date] of EARLIER_DAYS.entries()) {
      let text: string;
      if (dir) text = readFileSync(path.join(dir, `results-${date}.csv`), "utf8");
      else {
        if (i) await wait(FILE_WAIT_MS);
        const r = await readExport(date);
        if (!r.ok) {
          ctx.warn(`${date}: could not be read (${r.error}); nothing stored`);
          if (r.refused) await refused();
          return;
        }
        text = r.text;
      }
      const parsed = parseResultsCsv(text);
      const wards = [...parsed.values()].flatMap((w) => [...w.values()]);
      ctx.log(`${date}: ${wards.length} wards in ${parsed.size} councils, ${wards.filter((w) => w.candidates.every((c) => c.votes !== null)).length} with every vote counted, ${wards.filter((w) => w.candidates.some((c) => c.elected)).length} with a winner named, ${wards.filter((w) => w.uncontested).length} won without a vote`);
      days.push(parsed);
    }
    const readAt = new Date().toISOString();
    for (const [id, e] of Object.entries(day.councils)) {
      const held = councilPastResults(days, slugOf(e.id), e.ballots, readAt);
      if (!Object.keys(held.wards).length && !held.elections.length) {
        ctx.count("councils with nothing before 2022");
        continue;
      }
      if (!dry) await ctx.setState(`past-results:${id}`, held);
      ctx.count("councils");
      ctx.count("wards with a result", Object.keys(held.wards).length);
      ctx.count("council election days with every winner named", held.elections.length);
    }
  },
};
