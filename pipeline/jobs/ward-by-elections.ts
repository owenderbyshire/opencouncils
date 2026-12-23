/**
 * Every council by-election in the UK since May 2022, with its votes and winner. Every Election lists them and Democracy
 * Club's open results export holds the results (CC BY), the same sources as `ward-results`. Kept in `pipeline_state` under
 * "ward-by-elections" by polling day; src/data/wards.ts adds them to the ward they were held in.
 *
 * On 23 December 2026 a trial that read 237 days in two and a half minutes was blocked by Democracy Club's firewall. So the
 * job waits between days and reads a few days a night (Owen, 23 December 2026: 20 a night). A refusal is kept in the state
 * and stops every later run, until someone runs it by hand with --force.
 *
 * A past day's results are read once. Days in the last RECENT_DAYS are read again each time, because results are typed in
 * over the following weeks. A day that can't be read keeps what is held and is tried again next time.
 *
 *   pnpm pipeline ward-by-elections [--force] [--all] [--dry]   (--all reads every day again; --dry stores nothing)
 */
import { REGISTER } from "../../data/curated/councils";
import { fetchText } from "../lib/http";
import { PartialFailure, type Job } from "../lib/job";
import { exportUrl, parseByElectionsCsv, type WardResult } from "../sources/dc-results";
import { readByElectionDays } from "../sources/every-election";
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

export interface WardByElectionsState {
  readAt: string;
  /** Past days not yet read. */
  left?: number;
  /** When the source refused us. The job does not ask again by itself after that. */
  refusedAt?: string;
  /** By polling day: how many by-elections were listed, and those with a result. `council` is our id. */
  days: Record<string, { listed: number; results: (WardResult & { council: string })[] }>;
}

/** The days to read: those not held, those recent enough to change, and with `all` every one. */
export function daysToRead(listed: string[], held: WardByElectionsState["days"], today: string, all = false): string[] {
  const recent = new Date(Date.parse(today) - RECENT_DAYS * 86_400_000).toISOString().slice(0, 10);
  return listed.filter((d) => d >= BY_ELECTIONS_FROM && d <= today && (all || !held[d] || d >= recent)).sort();
}

/** Why tonight's run should not read, or null when it should. */
export function reasonToWait(held: Pick<WardByElectionsState, "readAt" | "left" | "refusedAt"> | null | undefined, now: number): string | null {
  if (held?.refusedAt) return `the source refused us on ${held.refusedAt}; not asking again (--force to ask by hand)`;
  if (!held || held.left !== 0) return null;
  return now - Date.parse(held.readAt) < READ_EVERY_DAYS * 86_400_000 ? `read ${held.readAt}; next read after ${READ_EVERY_DAYS} days (--force to read now)` : null;
}

export const wardByElectionsJob: Job = {
  name: "ward-by-elections",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'ward-by-elections'", expr: "(value - 'readAt')::text" }] }],
  description: "Council by-elections across the UK since May 2022, from Democracy Club",
  async run(ctx) {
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
    const listed = new Map<string, string[]>();
    for (let y = Number(BY_ELECTIONS_FROM.slice(0, 4)); y <= Number(today.slice(0, 4)); y += 1) {
      const r = await readByElectionDays(y);
      if (!r.ok) {
        ctx.warn(`${y}: the list of by-elections could not be read (${r.error}); keeping what was held`);
        return;
      }
      for (const [d, ballots] of r.data) listed.set(d, ballots);
    }
    const days = { ...held?.days };
    const problems: string[] = [];
    let refusedAt: string | undefined;
    const unknown = new Set<string>();
    const wanted = daysToRead([...listed.keys()], days, today, ctx.args.all === true)
      .reverse()
      // Days never read come before recent ones read again.
      .sort((a, b) => Number(!!days[a]) - Number(!!days[b]));
    for (const [i, d] of wanted.slice(0, DAYS_A_RUN).entries()) {
      if (i) await new Promise((done) => setTimeout(done, WAIT_MS));
      const r = await fetchText(exportUrl(d), { fresh: true, retries: 0 });
      if (!r.ok) {
        problems.push(`${d}: ${r.error}`);
        if (/HTTP (401|403|429)/.test(r.error)) {
          refusedAt = new Date().toISOString();
          ctx.warn("the source refused: stopping here, and not asking again until someone runs this by hand");
          break;
        }
        continue;
      }
      const results: WardByElectionsState["days"][string]["results"] = [];
      for (const [slug, wards] of parseByElectionsCsv(r.text)) {
        const council = ids.get(slug);
        if (!council) unknown.add(slug);
        else for (const w of wards.values()) results.push({ council, ...w });
      }
      // Results are added to, not taken away: a much shorter reply is a fault at the source.
      if (days[d] && results.length < days[d].results.length) {
        problems.push(`${d}: ${results.length} results, fewer than the ${days[d].results.length} held`);
        continue;
      }
      days[d] = { listed: listed.get(d)?.length ?? 0, results };
      ctx.count("days read");
    }
    if (wanted.length > DAYS_A_RUN) ctx.count("days left for later runs", wanted.length - DAYS_A_RUN);
    const all = Object.values(days);
    const results = all.reduce((n, x) => n + x.results.length, 0);
    ctx.count("by-elections listed", all.reduce((n, x) => n + x.listed, 0));
    ctx.count("by-elections with a result", results);
    if (unknown.size) ctx.log(`councils not in our register (abolished, or under another name): ${[...unknown].sort().join(", ")}`);
    if (!results) throw new Error("no by-election results found: the source may have changed");
    if (!dry) await ctx.setState("ward-by-elections", { readAt: new Date().toISOString(), left: [...listed.keys()].filter((d) => d >= BY_ELECTIONS_FROM && d <= today && !days[d]).length, refusedAt, days } satisfies WardByElectionsState);
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
