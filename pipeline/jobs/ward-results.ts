/**
 * The last result in every ward that votes on the next election day, from
 * Democracy Club's open results export (pipeline/sources/dc-results.ts).
 * Needs the "election-day" list first. Each council's wards are kept as one
 * `pipeline_state` entry, "ward-results:<council id>", with a summary under
 * "ward-results". A ward that an order gives another name keeps its results, by
 * a list checked by hand (data/curated/next-wards.ts). Any other ward voting
 * next time with no ordinary result under the same id since 2022 is listed in
 * `newWards`, never matched by guesswork.
 *
 * With each ward go its earlier results since 2022, only those held on the
 * boundaries in force on election day, and with each council the seats every
 * party won on each of those election days.
 *
 * Where the coming ballots are not listed yet, a council that elects all its
 * wards at once is given every ward on its map. Where the map comes without
 * official codes, they are matched by name (pipeline/lib/ward-codes.ts).
 *
 * Scottish wards' first-preference votes come from a second open file
 * (pipeline/sources/scottish-votes.ts), joined by candidate id.
 *
 * When a candidate dies, the ward votes some weeks after the others. The
 * `ward-by-elections` job reads that vote, and it is put here with the election
 * day it was put off from. Until it has been read, that council's seats on the
 * day are left out.
 *
 * Results since 2022 don't change, so a failed read keeps what is held. In the
 * nightly run it reads again only when the summary is a week old, or that list
 * of renamed wards has changed:
 *
 *   pnpm pipeline ward-results [--force] [--dir saved-exports] [--council cardiff] [--dry]   (--dry reads and counts, and stores nothing)
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { COUNCIL_WAIT_MS, daySummary, FILE_WAIT_MS, refusals, wait } from "../lib/democracy-club";
import { CENSUS_WARDS_DAY, codesByName } from "../lib/ward-codes";
import { fetchText } from "../lib/http";
import type { Job } from "../lib/job";
import { argString } from "../lib/util";
import { readHeldBack, toStore } from "../../src/lib/held-back";
import { underNextNames } from "../../src/lib/next-wards";
import { councilElections, electionTotals, pastResults, type ElectionTotals, type PastResult } from "../../src/lib/past-results";
import { addPutOff, parseResultsCsv, readExport, RESULT_DAYS, resultsByWard, withScottishVotes, type WardByElectionsState, type WardResult } from "../sources/dc-results";
import { parseScottishVotes, SCOTTISH_VOTES_DAY, SCOTTISH_VOTES_URL, type ScottishWardVotes } from "../sources/scottish-votes";
import { REGISTER } from "../../data/curated/councils";
import { ELECTION_DAY } from "../../data/curated/elections";
import { NEXT_WARDS_CHECKED } from "../../data/curated/next-wards";
import { firstUsed, readDivisionSet, type DivisionSet } from "../sources/every-election";
import type { ElectionDayState } from "./election-day";
import type { WardProfilesState } from "./ward-profiles";

/** How often the nightly run reads the results again. */
export const READ_EVERY_DAYS = 7;

export interface CouncilWardResults {
  /** Every Election's id of the coming election, "local.cardiff.2027-05-06". */
  election: string;
  readAt: string;
  /** The wards voting next time that have a result, in the coming ballot's order where known. */
  wards: WardResult[];
  /** Wards voting next time with no ordinary result under the same id since 2022, and their names where known. */
  newWards: string[];
  newNames?: Record<string, string>;
  /** False until the coming ballots are listed: the wards here are then the ones on the council's map, or that voted before. */
  ballotsListed?: boolean;
  /**
   * The ward boundaries in force on election day, with each ward's GSS code (for joining census
   * figures). Null when Every Election could not be read. Where they started after a ward's last
   * result, the council's map has changed since; which of its wards moved is not said.
   */
  boundaries: Omit<DivisionSet, "codes" | "names"> | null;
  codes: Record<string, string>;
  /** By ward id, results before its last one on the same boundaries, newest first. Absent in lists stored before 24 December 2026. */
  earlier?: Record<string, PastResult[]>;
  /** The whole council's seats on each ordinary election day read, newest first. */
  elections?: ElectionTotals[];
}

export interface WardResultsSummary {
  readAt: string;
  /** The election days read and the rows each gave. */
  days: Record<string, number>;
  councils: number;
  wards: number;
  newWards: number;
  /** The list of renamed wards that was used (`NEXT_WARDS_CHECKED`). Absent before 28 December 2026. */
  nextWards?: string;
}

/** A council's slug in Every Election's ids: "local.cardiff.2027-05-06" → "cardiff". */
export const slugOf = (election: string) => election.split(".")[1] ?? "";

/** The wards to list for a council: its coming ballots, or until they are listed its map if it elects every ward at once, or the wards on it that have voted. */
function wardsVoting(ballots: string[] | undefined, known: Map<string, WardResult[]>, set: DivisionSet | null): string[] {
  if (ballots?.length) return ballots;
  const voted = [...known.keys()].sort();
  const names = Object.keys(set?.names ?? {});
  if (!names.length) return voted;
  const electionDays = new Set([...known.values()].flat().filter((w) => !w.putOff).map((w) => w.date));
  return electionDays.size > 1 ? voted.filter((id) => names.includes(id)) : names;
}

/** Matches each coming ballot to the ward's results, newest first; wards with none are listed apart. */
export function councilResults(election: string, ballots: string[] | undefined, held: Map<string, WardResult[]> | undefined, readAt: string, set: DivisionSet | null = null): CouncilWardResults {
  const known = held ?? new Map<string, WardResult[]>();
  const wards: WardResult[] = [];
  const newWards: string[] = [];
  const newNames: Record<string, string> = {};
  const earlier: Record<string, PastResult[]> = {};
  for (const id of wardsVoting(ballots, known, set)) {
    const [last, ...before] = known.get(id) ?? [];
    if (!last) {
      newWards.push(id);
      if (set?.names[id]) newNames[id] = set.names[id];
      continue;
    }
    wards.push(last);
    // Boundaries we could not read leave the earlier results out: they may be another ward's by the same name.
    const same = set ? pastResults(before.filter((w) => w.date >= set.start)) : [];
    if (same.length) earlier[id] = same;
  }
  const boundaries = set && { start: set.start, end: set.end, title: set.title, legislation: set.legislation };
  return { election, readAt, wards, newWards, newNames, ballotsListed: !!ballots?.length, boundaries, codes: set?.codes ?? {}, earlier };
}

/** The boundaries as last stored, for a night when they can't be read, with the name of every ward stored and not only the new ones: a council whose ballots are not listed yet takes its wards from here. */
export function heldSet(c: CouncilWardResults | null | undefined): DivisionSet | null {
  if (!c?.boundaries) return null;
  return { ...c.boundaries, codes: c.codes, names: { ...Object.fromEntries(c.wards.map((w) => [w.ward, w.name])), ...c.newNames } };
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
    const heldBack = readHeldBack(process.env.RESULTS_HELD_BACK);
    const held = await ctx.getState<WardResultsSummary>("ward-results");
    if (!force && !only && !dir && held && held.nextWards === NEXT_WARDS_CHECKED && Date.now() - Date.parse(held.readAt) < READ_EVERY_DAYS * 86_400_000) {
      ctx.log(`read ${held.readAt}; next read after ${READ_EVERY_DAYS} days (--force to read now)`);
      return;
    }
    const { refusedAt, refused } = await refusals(ctx, dry);
    if (refusedAt && !dir && ctx.args.force !== true) {
      ctx.warn(`the source refused us on ${refusedAt}; keeping what was held`);
      return;
    }
    const entries = Object.entries(day.councils).filter(([id]) => !only || id === only);
    const slugs = new Set(entries.map(([, e]) => slugOf(e.id)));

    const days: ReturnType<typeof parseResultsCsv>[] = [];
    const counts: Record<string, number> = {};
    for (const date of RESULT_DAYS) {
      let text: string;
      if (dir) text = readFileSync(path.join(dir, `results-${date}.csv`), "utf8");
      else {
        if (days.length) await wait(FILE_WAIT_MS);
        const r = await readExport(date);
        if (!r.ok) {
          ctx.warn(`${date}: could not be read (${r.error}); keeping what was held`);
          if (r.refused) await refused();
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
      ctx.log(daySummary(date, parsed));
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

    // Votes put off from an election day go with it.
    const later = Object.values((await ctx.getState<WardByElectionsState>("ward-by-elections"))?.days ?? {}).flatMap((d) => d.results);
    const councilDays = new Map<string, Map<string, Map<string, WardResult>>>();
    for (const [id, e] of entries) {
      const slug = slugOf(e.id);
      const own = new Map(RESULT_DAYS.flatMap((date, i) => (days[i].has(slug) ? [[date, days[i].get(slug)!] as const] : [])));
      const added = addPutOff(own, later.filter((w) => w.council === id).map((w) => [w.ward, w]));
      if (added.length) ctx.log(`${id}: votes put off, now with their election day: ${added.map((w) => `${w.ward} ${w.date}`).join(", ")}`);
      ctx.count("votes put off from an election day", added.length);
      for (const [date, wards] of own) for (const w of wards.values()) if (w.winnersMissing) ctx.log(`${id}: ${w.ward} has no result held for ${date}${electionTotals(wards) ? "" : ", so the council's seats that day are left out"}`);
      councilDays.set(id, own);
    }

    const results = resultsByWard(days, slugs);
    const readAt = new Date().toISOString();
    let wards = 0;
    let fresh = 0;
    let asked = 0;
    let census: WardProfilesState["wards"] | null = null;
    for (const [id, e] of entries) {
      let set: DivisionSet | null = null;
      if (e.organisation && !dir) {
        if (asked++) await wait(COUNCIL_WAIT_MS);
        const r = await readDivisionSet(e.organisation, ELECTION_DAY);
        if (r.ok) set = { ...r.data, start: firstUsed(id, r.data.start) };
        else {
          ctx.warn(`${id}: ward boundaries could not be read (${r.error}); keeping those held`);
          if (r.refused) return refused();
          set = heldSet(await ctx.getState<CouncilWardResults>(`ward-results:${id}`));
        }
        if (set && set.start <= CENSUS_WARDS_DAY && Object.keys(set.codes).length < Object.keys(set.names).length / 2) {
          const found = codesByName(set.names, (census ??= (await ctx.getState<WardProfilesState>("ward-profiles"))?.wards ?? {}), nations.get(id) ?? "");
          ctx.count("ward codes matched by name", Object.keys(found).length);
          set = { ...set, codes: { ...found, ...set.codes } };
        }
      }
      const nation = nations.get(id);
      const scottishDay = nation === "Scotland" ? councilDays.get(id)?.get(SCOTTISH_VOTES_DAY) : undefined;
      if (scottishDay) for (const [ward, w] of scottishDay) scottishDay.set(ward, withScottishVotes(w, scottish));
      const elections = councilElections([...(councilDays.get(id)?.values() ?? [])]);
      const c: CouncilWardResults = { ...councilResults(e.id, e.ballots, underNextNames(id, results.get(slugOf(e.id)) ?? new Map(), set?.names), readAt, set), elections };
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
      if (!dry) await ctx.setState(`ward-results:${id}`, { ...c, wards: c.wards.map((w) => toStore(w, id, heldBack)) } satisfies CouncilWardResults);
      // Run logs are public: how many candidates the votes file lacks, never who.
      else if (nation === "Scotland") for (const w of c.wards.filter((x) => !x.votesFrom)) ctx.log(`${id}: ${w.ward} has no votes; ${w.candidates.filter((x) => !scottish.has(x.id ?? "")).length} of its ${w.candidates.length} candidates are not in the file`);
      if (nation === "Scotland") ctx.count("Scottish wards with a deciding stage", c.wards.filter((w) => w.decidingStage).length);
      wards += c.wards.length;
      fresh += c.newWards.length;
      if (!c.ballotsListed) ctx.count("councils whose ballots are not listed yet");
      ctx.count("wards won without a vote", c.wards.filter((w) => w.uncontested).length);
      ctx.count("wards with an earlier result on the same boundaries", Object.keys(c.earlier ?? {}).length);
      ctx.count("council election days with every winner named", elections.length);
      ctx.count("councils");
    }
    if (!only && !dry) await ctx.setState("ward-results", { readAt, days: counts, councils: entries.length, wards, newWards: fresh, nextWards: NEXT_WARDS_CHECKED } satisfies WardResultsSummary);
    ctx.count("wards with a result", wards);
    ctx.count("wards new since their last result", fresh);
  },
};
