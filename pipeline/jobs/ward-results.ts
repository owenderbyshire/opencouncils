/**
 * The last result in every ward that votes on the next election day, from
 * Democracy Club's open results export (pipeline/sources/dc-results.ts).
 * Needs the "election-day" list first. Each council's wards are kept as one
 * `pipeline_state` entry, "ward-results:<council id>", with a summary under
 * "ward-results". A ward voting next time with no ordinary result under the
 * same id since 2022 (new or renamed by a boundary review) is listed in
 * `newWards`, never matched by guesswork.
 *
 * Scottish wards' first-preference votes come from a second open file
 * (pipeline/sources/scottish-votes.ts), joined by candidate id.
 *
 * Results since 2022 don't change, so a failed read keeps what is held. In the
 * nightly run it reads again only when the summary is a week old:
 *
 *   pnpm pipeline ward-results [--force] [--dir saved-exports] [--council cardiff] [--dry]   (--dry reads and counts, and stores nothing)
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fetchText } from "../lib/http";
import type { Job } from "../lib/job";
import { argString } from "../lib/util";

/** How often the nightly run reads the results again. */
export const READ_EVERY_DAYS = 7;
/** The waits between files, and between councils' boundaries: Democracy Club blocked a faster read on 23 December 2026. */
const WAIT_MS = 15_000;
const COUNCIL_WAIT_MS = 2_000;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
import { latestByWard, parseResultsCsv, readExport, RESULT_DAYS, withRefusal, withScottishVotes, type WardByElectionsState, type WardResult } from "../sources/dc-results";
import { parseScottishVotes, SCOTTISH_VOTES_DAY, SCOTTISH_VOTES_URL, type ScottishWardVotes } from "../sources/scottish-votes";
import { REGISTER } from "../../data/curated/councils";
import { ELECTION_DAY } from "../../data/curated/elections";
import { readDivisionSet, type DivisionSet } from "../sources/every-election";
import type { ElectionDayState } from "./election-day";

export interface CouncilWardResults {
  /** Every Election's id of the coming election, "local.cardiff.2027-05-06". */
  election: string;
  readAt: string;
  /** The wards voting next time that have a result, in the coming ballot's order where known. */
  wards: WardResult[];
  /** Wards voting next time with no ordinary result under the same id since 2022. */
  newWards: string[];
  /**
   * The ward boundaries in force on election day, with each ward's GSS code (for joining census
   * figures). Null when Every Election could not be read. Boundaries that started after a ward's
   * last result mean that result was won on different boundaries.
   */
  boundaries: Omit<DivisionSet, "codes"> | null;
  codes: Record<string, string>;
}

export interface WardResultsSummary {
  readAt: string;
  /** The election days read and the rows each gave. */
  days: Record<string, number>;
  councils: number;
  wards: number;
  newWards: number;
}

/** A council's slug in Every Election's ids: "local.cardiff.2027-05-06" → "cardiff". */
export const slugOf = (election: string) => election.split(".")[1] ?? "";

/** Matches each coming ballot to the ward's last result; wards with none are listed apart. */
export function councilResults(election: string, ballots: string[] | undefined, held: Map<string, WardResult> | undefined, readAt: string, set: DivisionSet | null = null): CouncilWardResults {
  const known = held ?? new Map<string, WardResult>();
  const order = ballots?.length ? ballots : [...known.keys()].sort();
  const wards: WardResult[] = [];
  const newWards: string[] = [];
  for (const id of order) {
    const w = known.get(id);
    if (w) wards.push(w);
    else newWards.push(id);
  }
  const { codes = {}, ...boundaries } = set ?? {};
  return { election, readAt, wards, newWards, boundaries: set ? (boundaries as Omit<DivisionSet, "codes">) : null, codes };
}

export const wardResultsJob: Job = {
  name: "ward-results",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'ward-results'", expr: "value::text" }] }],
  description: "The last result in each ward voting next time, from Democracy Club",
  async run(ctx) {
    const day = await ctx.getState<ElectionDayState>("election-day");
    if (!day || !Object.keys(day.councils).length) {
      ctx.warn("no election-day list held yet: run election-day first");
      return;
    }
    const only = argString(ctx.args, "council");
    const dir = argString(ctx.args, "dir");
    const dry = ctx.args.dry === true;
    const force = ctx.args.force === true || dry;
    const held = await ctx.getState<WardResultsSummary>("ward-results");
    if (!force && !only && !dir && held && Date.now() - Date.parse(held.readAt) < READ_EVERY_DAYS * 86_400_000) {
      ctx.log(`read ${held.readAt}; next read after ${READ_EVERY_DAYS} days (--force to read now)`);
      return;
    }
    // The by-elections job reads the same source, and its state holds a refusal to either: neither asks again by itself after one.
    const shared = await ctx.getState<WardByElectionsState>("ward-by-elections");
    if (shared?.refusedAt && !dir && ctx.args.force !== true) {
      ctx.warn(`the source refused us on ${shared.refusedAt}; keeping what was held`);
      return;
    }
    const refusedNow = async () => {
      if (!dry) await ctx.setState("ward-by-elections", withRefusal(shared, new Date().toISOString()));
    };
    const entries = Object.entries(day.councils).filter(([id]) => !only || id === only);
    const slugs = new Set(entries.map(([, e]) => slugOf(e.id)));

    const days: ReturnType<typeof parseResultsCsv>[] = [];
    const counts: Record<string, number> = {};
    for (const date of RESULT_DAYS) {
      let text: string;
      if (dir) text = readFileSync(path.join(dir, `results-${date}.csv`), "utf8");
      else {
        if (days.length) await wait(WAIT_MS);
        const r = await readExport(date);
        if (!r.ok) {
          ctx.warn(`${date}: could not be read (${r.error}); keeping what was held`);
          if (r.refused) await refusedNow();
          return;
        }
        text = r.text;
      }
      const parsed = parseResultsCsv(text);
      let n = 0;
      for (const wards of parsed.values()) n += wards.size;
      if (n === 0) {
        ctx.warn(`${date}: no ward results in the reply; keeping what was held`);
        return;
      }
      counts[date] = n;
      days.push(parsed);
    }

    // Scotland's vote counts. A failed read stops the run, so counts already held are never lost.
    let scottish = new Map<string, ScottishWardVotes>();
    if (!dir) {
      const r = await fetchText(SCOTTISH_VOTES_URL, { fresh: true });
      if (r.ok) scottish = parseScottishVotes(r.text);
      if (scottish.size < 2000) {
        ctx.warn(`Scottish vote counts: ${r.ok ? `only ${scottish.size} candidates` : r.error}; keeping what was held`);
        return;
      }
    }
    const nations = new Map(REGISTER.map((c) => [c.id, c.nation]));

    const latest = latestByWard(days, slugs);
    const readAt = new Date().toISOString();
    let wards = 0;
    let fresh = 0;
    let asked = 0;
    for (const [id, e] of entries) {
      let set: DivisionSet | null = null;
      if (e.organisation && !dir) {
        if (asked++) await wait(COUNCIL_WAIT_MS);
        const r = await readDivisionSet(e.organisation, ELECTION_DAY);
        if (r.ok) set = r.data;
        else {
          ctx.warn(`${id}: ward boundaries could not be read (${r.error}); keeping those held`);
          if (r.refused) return refusedNow();
          const before = await ctx.getState<CouncilWardResults>(`ward-results:${id}`);
          if (before?.boundaries) set = { ...before.boundaries, codes: before.codes };
        }
      }
      const c = councilResults(e.id, e.ballots, latest.get(slugOf(e.id)), readAt, set);
      const nation = nations.get(id);
      if (nation === "Scotland" || nation === "Northern Ireland") {
        c.wards = c.wards.map((w) => ({ ...(w.date === SCOTTISH_VOTES_DAY ? withScottishVotes(w, scottish) : w), stv: true }));
        if (nation === "Scotland") {
          ctx.count("Scottish wards with votes", c.wards.filter((w) => w.votesFrom).length);
          ctx.count("Scottish wards without votes", c.wards.filter((w) => !w.votesFrom).length);
        }
      }
      if (!c.wards.length) {
        ctx.warn(`${id}: no results found for ${e.id}`);
        ctx.count("councils without results");
        continue;
      }
      if (!dry) await ctx.setState(`ward-results:${id}`, c);
      else if (nation === "Scotland") for (const w of c.wards.filter((x) => !x.votesFrom)) ctx.log(`${id}: ${w.ward} has no votes; candidates ${w.candidates.map((x) => `${x.id} ${x.name}${scottish.has(x.id ?? "") ? "" : " (not in the file)"}`).join(", ")}`);
      if (nation === "Scotland") ctx.count("Scottish wards with a deciding stage", c.wards.filter((w) => w.decidingStage).length);
      wards += c.wards.length;
      fresh += c.newWards.length;
      ctx.count("councils");
    }
    if (!only && !dry) await ctx.setState("ward-results", { readAt, days: counts, councils: entries.length, wards, newWards: fresh } satisfies WardResultsSummary);
    ctx.count("wards with a result", wards);
    ctx.count("wards new since their last result", fresh);
  },
};
