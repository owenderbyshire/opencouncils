/**
 * Every council by-election in the UK since May 2022, with its votes and winner. Every Election lists them and Democracy
 * Club's open results export holds the results (CC BY), the same sources as `ward-results`. Kept in `pipeline_state` under
 * "ward-by-elections" by polling day; src/data/wards.ts adds them to the ward they were held in.
 *
 * On 23 December 2026 a trial that read 237 days in two and a half minutes was blocked by Democracy Club's firewall. So the
 * job waits between days and reads a few days a night (Owen, 23 December 2026: 20 a night). A refusal, or a web page where
 * the data should be, is kept in the state and stops every later run, until someone runs it by hand with --force.
 *
 * Paused since 24 December 2026, --force or not: see PAUSED in dc-results.ts.
 *
 * A past day's results are read once. Days in the last RECENT_DAYS are read again each time, because results are typed in
 * over the following weeks. A day that can't be read keeps what is held and is tried again next time.
 *
 * When a candidate dies, the ward's vote is put off and held some weeks after the rest of the council's. Those votes are
 * read here too, before anything else, and `ward-results` puts each with the election day it was put off from.
 *
 *   pnpm pipeline ward-by-elections [--force] [--all] [--dry]   (--all reads every day again; --dry stores nothing)
 */
import { REGISTER } from "../../data/curated/councils";
import { PartialFailure, type Job } from "../lib/job";
import { ballotParts, parseByElectionsCsv, parsePutOffCsv, PAUSED, readExport, withRefusal, type WardByElectionsState } from "../sources/dc-results";
import { readLaterBallots } from "../sources/every-election";
import { slugOf } from "./ward-results";
import type { ElectionDayState } from "./election-day";

/** The day after the first ordinary results held (dc-results.ts). */
export const BY_ELECTIONS_FROM = "2022-05-06";
const RECENT_DAYS = 60;
/** Days read in one run, and the wait between them. */
const DAYS_A_RUN = 20;
const WAIT_MS = 15_000;
/** How often the job looks again once every past day is held. Until then it reads some each night. */
const READ_EVERY_DAYS = 7;

type Days = WardByElectionsState["days"];
/** By polling day, the ballots listed. */
type Listed = Map<string, string[]>;

/** The votes put off to a day: its ordinary ballots. */
const putOffTo = (listed: Listed, day: string) => (listed.get(day) ?? []).filter(ballotParts);

/** The past days not read yet, or read before their votes put off were looked for. */
export const unread = (listed: Listed, held: Days, today: string) =>
  [...listed.keys()].filter((d) => d >= BY_ELECTIONS_FROM && d <= today && (!held[d] || (putOffTo(listed, d).length > 0 && held[d].putOff === undefined)));

/**
 * The days to read, in the order to read them: those not read yet, starting with any that a vote was put off to; then
 * those recent enough to have changed, or with `all` every other one. Newest first in each.
 */
export function daysToRead(listed: Listed, held: Days, today: string, all = false): string[] {
  const recent = new Date(Date.parse(today) - RECENT_DAYS * 86_400_000).toISOString().slice(0, 10);
  const first = new Set(unread(listed, held, today));
  const order = (d: string) => (!first.has(d) ? 2 : putOffTo(listed, d).length ? 0 : 1);
  return [...listed.keys()]
    .filter((d) => first.has(d) || (d >= BY_ELECTIONS_FROM && d <= today && (all || d >= recent)))
    .sort((a, b) => order(a) - order(b) || b.localeCompare(a));
}

/** Why tonight's run should not read, or null when it should. */
export function reasonToWait(held: Pick<WardByElectionsState, "readAt" | "left" | "refusedAt"> | null | undefined, now: number): string | null {
  if (held?.refusedAt) return `the source refused us on ${held.refusedAt}; not asking again (--force to ask by hand)`;
  if (!held || held.left !== 0) return null;
  return now - Date.parse(held.readAt) < READ_EVERY_DAYS * 86_400_000 ? `read ${held.readAt}; next read after ${READ_EVERY_DAYS} days (--force to read now)` : null;
}

const REFUSED = "the source refused: stopping here, and not asking again until someone runs this by hand";

export const wardByElectionsJob: Job = {
  name: "ward-by-elections",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'ward-by-elections'", expr: "(value - 'readAt')::text" }] }],
  description: "Council by-elections across the UK since May 2022, from Democracy Club",
  async run(ctx) {
    if (PAUSED) {
      ctx.log(`${PAUSED}; keeping what is held`);
      return;
    }
    const dry = ctx.args.dry === true;
    const held = await ctx.getState<WardByElectionsState>("ward-by-elections");
    const wait = ctx.args.force === true ? null : reasonToWait(held, Date.now());
    if (wait) {
      ctx.log(wait);
      return;
    }
    // Our id for each council, by the name Democracy Club's ballots use.
    const day = await ctx.getState<ElectionDayState>("election-day");
    const ids = new Map(Object.entries(day?.councils ?? {}).map(([id, e]) => [slugOf(e.id), id]));
    for (const c of REGISTER) if (!ids.has(c.id)) ids.set(c.id, c.id);

    const today = new Date().toISOString().slice(0, 10);
    const listed: Listed = new Map();
    for (let y = Number(BY_ELECTIONS_FROM.slice(0, 4)); y <= Number(today.slice(0, 4)); y += 1) {
      const r = await readLaterBallots(y);
      if (!r.ok) {
        ctx.warn(`${y}: the list of by-elections could not be read (${r.error}); keeping what was held`);
        if (r.refused) {
          ctx.warn(REFUSED);
          if (!dry) await ctx.setState("ward-by-elections", withRefusal(held, new Date().toISOString()));
        }
        return;
      }
      for (const [d, ballots] of r.data) listed.set(d, ballots);
    }
    const days = { ...held?.days };
    const problems: string[] = [];
    let refusedAt: string | undefined;
    const unknown = new Set<string>();
    const wanted = daysToRead(listed, days, today, ctx.args.all === true);
    for (const [i, d] of wanted.slice(0, DAYS_A_RUN).entries()) {
      if (i) await new Promise((done) => setTimeout(done, WAIT_MS));
      const r = await readExport(d);
      if (!r.ok) {
        problems.push(`${d}: ${r.error}`);
        if (r.refused) {
          refusedAt = new Date().toISOString();
          ctx.warn(REFUSED);
          break;
        }
        continue;
      }
      const putOff = putOffTo(listed, d);
      const results: Days[string]["results"] = [];
      for (const [slug, wards] of [...parseByElectionsCsv(r.text), ...(putOff.length ? parsePutOffCsv(r.text) : [])]) {
        const council = ids.get(slug);
        if (!council) unknown.add(slug);
        else for (const w of wards.values()) results.push({ council, ...w });
      }
      // Results are added to, not taken away: a much shorter reply is a fault at the source.
      if (days[d] && results.length < days[d].results.length) {
        problems.push(`${d}: ${results.length} results, fewer than the ${days[d].results.length} held`);
        continue;
      }
      days[d] = { listed: listed.get(d)!.length - putOff.length, results, ...(putOff.length ? { putOff: putOff.length } : {}) };
      if (putOff.length) ctx.log(`votes put off to ${d}: ${putOff.map((b) => `${b}${results.some((w) => w.ballot === b) ? "" : " (no result yet)"}`).join(", ")}`);
      ctx.count("days read");
    }
    if (wanted.length > DAYS_A_RUN) ctx.count("days left for later runs", wanted.length - DAYS_A_RUN);
    const all = Object.values(days);
    const results = all.flatMap((x) => x.results);
    const putOff = results.filter((w) => w.putOff);
    ctx.count("by-elections listed", all.reduce((n, x) => n + x.listed, 0));
    ctx.count("by-elections with a result", results.length - putOff.length);
    ctx.count("votes put off, with a result", putOff.length);
    if (unknown.size) ctx.log(`councils not in our register (abolished, or under another name): ${[...unknown].sort().join(", ")}`);
    if (!results.length && !refusedAt) throw new Error("no by-election results found: the source may have changed");
    if (!dry) await ctx.setState("ward-by-elections", { readAt: new Date().toISOString(), left: unread(listed, days, today).length, refusedAt, days } satisfies WardByElectionsState);
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
