/**
 * Every council by-election in the UK since May 2022, with its votes and winner. Every Election lists them and Democracy
 * Club's open results export holds the results (CC BY), the same sources as `ward-results`. Kept in `pipeline_state` under
 * "ward-by-elections" by polling day; src/data/wards.ts adds them to the ward they were held in.
 *
 * On 23 December 2026 a trial that read 237 days in two and a half minutes was blocked by Democracy Club's firewall. So the
 * job waits between days and reads a few days a night (Owen, 23 December 2026: 20 a night). A refusal, or a web page where
 * the data should be, is kept in the state and stops every later run, until someone runs it by hand with --force.
 *
 * A past day's results are read once. Days in the last RECENT_DAYS are read again each time, because results are typed in
 * over the following weeks. A day that can't be read keeps what is held and is tried again next time.
 *
 * When a candidate dies, the ward's vote is put off and held some weeks after the rest of the council's. Those votes are
 * read here too, before anything else, and `ward-results` puts each with the election day it was put off from.
 *
 * The same list has the by-elections still to come. Those are kept under "coming-by-elections", so that a ward with one is
 * told of it (src/components/next-election.tsx).
 *
 *   pnpm pipeline ward-by-elections [--force] [--all] [--dry]   (--all reads every day again; --dry stores nothing)
 */
import { REGISTER } from "../../data/curated/councils";
import { BY_ELECTIONS_FROM } from "../../src/lib/by-elections";
import { readHeldBack, toStore } from "../../src/lib/held-back";
import { PartialFailure, type Job } from "../lib/job";
import { ballotParts, byElectionParts, parseByElectionsCsv, parsePutOffCsv, readExport, withRefusal, type ComingByElections, type WardByElectionsState } from "../sources/dc-results";
import { readLaterBallots } from "../sources/every-election";
import { slugOf } from "./ward-results";
import type { ElectionDayState } from "./election-day";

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

/** The by-elections on a day still to come, soonest first, at the councils we know. `ids` has our id for each council by the name in its ballots. */
export const stillToCome = (listed: Listed, ids: Map<string, string>, today: string): ComingByElections["list"] =>
  [...listed]
    .filter(([date]) => date >= today)
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([date, ballots]) =>
      ballots.flatMap((b) => {
        const of = byElectionParts(b);
        const council = of && ids.get(of.council);
        return council ? [{ council, ward: of.ward, date }] : [];
      }),
    );

/** Why tonight's run should not read, or null when it should. */
export function reasonToWait(held: Pick<WardByElectionsState, "readAt" | "left" | "refusedAt"> | null | undefined, now: number): string | null {
  if (held?.refusedAt) return `the source refused us on ${held.refusedAt}; not asking again (--force to ask by hand)`;
  if (!held || held.left !== 0) return null;
  return now - Date.parse(held.readAt) < READ_EVERY_DAYS * 86_400_000 ? `read ${held.readAt}; next read after ${READ_EVERY_DAYS} days (--force to read now)` : null;
}

const REFUSED = "the source refused: stopping here, and not asking again until someone runs this by hand";

export const wardByElectionsJob: Job = {
  name: "ward-by-elections",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key in ('ward-by-elections', 'coming-by-elections')", expr: "key || (value - 'readAt')::text" }] }],
  description: "Council by-elections across the UK since May 2022, from Democracy Club",
  async run(ctx) {
    const dry = ctx.args.dry === true;
    const heldBack = readHeldBack(process.env.RESULTS_HELD_BACK);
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
    // From October also next year's, which has the by-elections of January.
    const ahead = new Date(Date.parse(today) + 90 * 86_400_000).toISOString().slice(0, 4);
    for (let y = Number(BY_ELECTIONS_FROM.slice(0, 4)); y <= Number(ahead); y += 1) {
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
    const coming = stillToCome(listed, ids, today);
    ctx.count("by-elections to come", coming.length);
    const unknown = new Set<string>();
    for (const [d, ballots] of listed) if (d >= today) for (const of of ballots.map(byElectionParts)) if (of && !ids.has(of.council)) unknown.add(of.council);
    if (!dry) await ctx.setState("coming-by-elections", { readAt: new Date().toISOString(), list: coming } satisfies ComingByElections);
    const days = { ...held?.days };
    const problems: string[] = [];
    let refusedAt: string | undefined;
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
        else for (const w of wards.values()) results.push(toStore({ council, ...w }, council, heldBack));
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
    const still = unread(listed, days, today).sort();
    if (!dry) await ctx.setState("ward-by-elections", { readAt: new Date().toISOString(), left: still.length, newestUnread: still.at(-1), refusedAt, days } satisfies WardByElectionsState);
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
