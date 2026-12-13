/**
 * Fills in each council's meeting history back five years, to November 2021,
 * so the regular schedule never has to. Runs every six hours from its own
 * schedule and reads as many councils as fit in its time (four hours unless
 * --minutes says otherwise), ten side by side, each a year at a time,
 * newest first. A council's progress is kept as the earliest date read, so a
 * run that stops for the clock carries on where it left off.
 *
 * Past meetings are read without their reports (Owen, 13 December 2026): the
 * agenda, minutes, recorded decisions, attendance and the links to the papers
 * are kept, and no report is downloaded. The summaries job leaves a meeting
 * read this way alone (pipeline/lib/history-marks.ts), so no summary is written from
 * minutes whose reports were never read.
 *
 * A council the pipeline reaches only through the website's relay
 * (src/lib/relay-hosts.ts) is read a quarter at a time instead, one quarter
 * a run for each such council, so years of meetings never go through the
 * relay at once: five years take about twenty runs.
 *
 * A window still being read ten minutes after the run's time is spent stops
 * asking for meetings: what it read is kept, the window is not counted, and
 * the next run reads the rest of it (measured 13 December 2026: a year of a
 * large council on a slow site took 18 minutes, most took 3).
 *
 * A council whose calendar or meetings could not be read (its site refused,
 * or was down), or that has no committees held so there is no calendar to
 * ask for, keeps its place and is tried again on the next run. After
 * three such runs it is set aside: the schedule stops asking its site, each
 * run's log names it, and its history stays a gap until someone runs
 * --council for it.
 *
 *   pnpm pipeline history [--council cardiff] [--minutes 240]
 */
import { sql } from "drizzle-orm";
import { ACTIVE_COUNCILS } from "../../data/curated/councils";
import { PIPELINE_RELAY_HOSTS } from "../../src/lib/relay-hosts";
import { historyReadBefore, noReportsKey } from "../lib/history-marks";
import { PartialFailure, type Job, type JobContext } from "../lib/job";
import { addDays, argNumber, mapLimit, today } from "../lib/util";
import { meetingDetailsJob, meetingsJob, StoppedForTime } from "./meetings";

export const HISTORY_FROM = "2021-11-01";
/** Progress marker. Renamed when HISTORY_FROM moved back from May 2022, so every council is read again. */
const DONE_KEY = "history-done-2021-11";
/** How much of a relayed council's history one run reads. */
export const RELAY_WINDOW_DAYS = 92;
/** How much of any other council's history is read before its progress is kept and the clock is looked at. */
export const WINDOW_DAYS = 366;
/** Councils read side by side. Each is its own site, and any one site is still asked at most two things at once (pipeline/lib/http.ts). */
export const HISTORY_AT_ONCE = 10;
/** Minutes a run keeps starting windows. The workflow stops a run at 340 minutes; one window takes a few minutes. */
export const HISTORY_MINUTES = 240;
/** Minutes a window already being read may run on after the run's time is spent, before it stops asking for meetings. */
export const HISTORY_GRACE_MINUTES = 10;
/** Runs in a row a council's window may fail before the council is set aside. */
export const HISTORY_TRIES = 3;
const triesKey = (council: string) => `history-tries-${council}`;
/** Councils set aside, each with the window that could not be read and why. */
export const ASIDE_KEY = "history-set-aside";
/** The earliest date read for a council. The key keeps its first name, from when only relayed councils had one. */
const reachedKey = (council: string) => `history-relay-${council}`;
/** Whether the pipeline reaches this council's ModernGov site only through the relay. */
export function throughRelay(c: { moderngovBase?: string | null }): boolean {
  try {
    return Boolean(c.moderngovBase) && PIPELINE_RELAY_HOSTS.has(new URL(c.moderngovBase!).host);
  } catch {
    return false;
  }
}

/** The next window to read, ending the day before the earliest date read, or null when the history reaches HISTORY_FROM. */
export function nextWindow(reached: string, days: number, from = HISTORY_FROM): { from: string; to: string } | null {
  if (reached <= from) return null;
  const start = addDays(reached, -days);
  return { from: start < from ? from : start, to: addDays(reached, -1) };
}

/** The next quarter of a relayed council's history. */
export function nextRelayWindow(reached: string, from = HISTORY_FROM, days = RELAY_WINDOW_DAYS): { from: string; to: string } | null {
  return nextWindow(reached, days, from);
}

/**
 * What reading one window came to. `failed` says why it was not read (more than a quarter of the calendars or of the
 * meetings could not be fetched). `outOfTime` says the clock stopped it part way: what was read is kept and the window
 * is read again, which is no fault of the council's site.
 */
export type WindowResult = { failed: string | null; outOfTime?: boolean };

/** What the history run needs from outside itself, so its order and its clock can be tested without a council's site. */
export interface HistoryDeps {
  councils: Array<{ id: string; moderngovBase?: string | null }>;
  /** Councils whose history is already held (for example from a manual backfill). */
  held: () => Promise<Set<string>>;
  /** Where the regular runs' reading starts: the first date of the latest unbroken stretch of meetings read, or null when none is. */
  earliestRead: (council: string) => Promise<string | null>;
  /** How many active committees are held for a council: its calendar is asked for committee by committee, so none means nothing can be asked. */
  committees: (council: string) => Promise<number>;
  /** Reads one window; `stopAt` is the moment (in milliseconds) after which it asks for no more meetings. */
  read: (council: string, from: string, to: string, stopAt: number) => Promise<WindowResult>;
  now: () => number;
  today: () => string;
}

/** Runs the calendar and the details for one council over one window, without downloading reports. */
async function readWindow(ctx: JobContext, council: string, from: string, to: string, stopAt: number): Promise<WindowResult> {
  // Its own copy of the arguments, so councils read side by side never see each other's.
  // A past meeting has no page held by the website yet, so the lists alone are refreshed: one tag for each of thousands
  // of meetings would be sent for nothing.
  const own: JobContext = { ...ctx, args: { ...ctx.args, council, from, to, "skip-reports": true, "stop-at": String(stopAt) }, touched: new Set<string>() };
  try {
    for (const job of [meetingsJob, meetingDetailsJob]) {
      try {
        await job.run(own);
      } catch (err) {
        if (err instanceof StoppedForTime) return { failed: null, outOfTime: true };
        if (err instanceof PartialFailure) return { failed: err.message };
        throw err;
      }
    }
    return { failed: null };
  } finally {
    if (own.touched.size) for (const tag of ["meetings", "councillors"]) ctx.touched.add(tag);
  }
}

export async function runHistory(ctx: JobContext, deps: HistoryDeps): Promise<void> {
  const minutes = argNumber(ctx.args, "minutes");
  const deadline = deps.now() + (minutes && minutes > 0 ? minutes : HISTORY_MINUTES) * 60_000;
  const done = new Set((await ctx.getState<string[]>(DONE_KEY)) ?? []);
  const held = await deps.held();
  for (const id of held) done.add(id);
  const forced = typeof ctx.args.council === "string" ? ctx.args.council : null;
  const problems: string[] = [];
  const aside = (await ctx.getState<Record<string, string>>(ASIDE_KEY)) ?? {};
  // Asking for a council by name gives it a fresh start.
  if (forced && aside[forced]) {
    delete aside[forced];
    await ctx.setState(ASIDE_KEY, aside);
    await ctx.setState(triesKey(forced), 0);
  }
  const wanted = (c: { id: string }) => (forced ? c.id === forced : !aside[c.id]);

  /** One window of one council. Returns whether the council has more to read and may carry on now. */
  const step = async (council: string, days: number): Promise<"more" | "finished" | "stopped"> => {
    // Where the reading has got to: the earliest date read, or where the regular runs' own reading starts, or four weeks back.
    const reached = (await ctx.getState<string>(reachedKey(council))) || (await deps.earliestRead(council)) || addDays(deps.today(), -28);
    const w = nextWindow(reached, days);
    let failed: string | null;
    if ((await deps.committees(council)) === 0) {
      // Nothing can be asked, so nothing counts as read, whatever an earlier run recorded for this council.
      failed = "no committees held, so its calendar cannot be asked";
      if (await ctx.getState<string>(reachedKey(council))) await ctx.setState(reachedKey(council), "");
    } else {
      if (!w) return "finished";
      ctx.log(`${council}: reading meetings from ${w.from} to ${w.to}, without their reports`);
      try {
        const result = await deps.read(council, w.from, w.to, deadline + HISTORY_GRACE_MINUTES * 60_000);
        if (result.outOfTime) {
          ctx.log(`${council}: time spent part way through ${w.from} to ${w.to}; what was read is kept and the next run reads the rest`);
          ctx.count("windowsCutShort");
          return "stopped";
        }
        failed = result.failed;
      } catch (err) {
        failed = (err as Error).message.slice(0, 200);
      }
    }
    if (failed) {
      // Nothing is counted as read, so the next run asks again, up to HISTORY_TRIES runs. After that the council is set
      // aside: its site is not asked again by the schedule, and what is missing stays missing and is named in each run.
      const tries = ((await ctx.getState<number>(triesKey(council))) ?? 0) + 1;
      await ctx.setState(triesKey(council), tries);
      problems.push(`${council}: ${failed}`);
      ctx.count("councilsFailed");
      const span = w ? `${w.from} to ${w.to}` : `back to ${HISTORY_FROM}`;
      if (tries >= HISTORY_TRIES && !forced) {
        aside[council] = `${span}: ${failed}`;
        await ctx.setState(ASIDE_KEY, aside);
        ctx.warn(`${council}: meetings ${w ? "from " : ""}${span} not read on ${tries} runs (${failed}); set aside, its history stays as it is until someone runs --council ${council}`);
      } else ctx.warn(`${council}: meetings ${w ? "from " : ""}${span} not read (${failed}); it keeps its place for the next run`);
      return "stopped";
    }
    if (!w) return "finished";
    if (await ctx.getState<number>(triesKey(council))) await ctx.setState(triesKey(council), 0);
    // The first window read without reports marks where summaries stop for this council.
    if (!(await historyReadBefore(ctx, council))) await ctx.setState(noReportsKey(council), reached);
    await ctx.setState(reachedKey(council), w.from);
    ctx.count("windowsRead");
    return w.from <= HISTORY_FROM ? "finished" : "more";
  };

  // Relayed councils whose history is not yet held: one more quarter each, newest first.
  const relayed = deps.councils.filter((c) => throughRelay(c) && !held.has(c.id) && wanted(c));
  for (const c of relayed) {
    if (deps.now() > deadline) break;
    await step(c.id, RELAY_WINDOW_DAYS);
  }

  // Every other council: a year at a time until its history is in or the run's time is spent.
  const rest = deps.councils.filter((c) => !throughRelay(c) && wanted(c) && (forced || !done.has(c.id)));
  const waiting: string[] = [];
  await mapLimit(rest, HISTORY_AT_ONCE, async (c) => {
    for (;;) {
      if (deps.now() > deadline) {
        waiting.push(c.id);
        return;
      }
      const state = await step(c.id, WINDOW_DAYS);
      if (state === "more") continue;
      if (state === "finished") {
        done.add(c.id);
        await ctx.setState(DONE_KEY, [...done]);
        ctx.log(`${c.id}: history held back to ${HISTORY_FROM}`);
      }
      return;
    }
  });
  ctx.count("councilsDone", done.size);
  const left = Object.keys(aside);
  if (left.length) {
    ctx.count("councilsSetAside", left.length);
    ctx.log(`set aside, history not read: ${left.map((id) => `${id} (${aside[id]})`).join("; ").slice(0, 1500)}`);
  }
  if (waiting.length) ctx.log(`time spent: ${waiting.length} councils wait for the next run`);
  else if (!rest.length && !relayed.length && !left.length) ctx.log("every council's history is in");
  if (problems.length) throw new PartialFailure(`${problems.length} problems: ${problems.slice(0, 5).join("; ")}`);
}

export const historyJob: Job = {
  name: "history",
  description: "Meeting history back to November 2021, without reports, as many councils as fit in the run's time",
  async run(ctx) {
    await runHistory(ctx, {
      councils: ACTIVE_COUNCILS,
      held: async () => {
        const have = await ctx.db.execute<{ council: string }>(sql`
          select council_id as council from meetings where date < ${"2022-03-01"}::date and detail_fetched_at is not null group by council_id having count(*) >= 20
        `);
        return new Set(have.map((r) => r.council));
      },
      earliestRead: async (council) => {
        // One old meeting read on its own (--meeting) must not pass for the start of what is held: the stretch counted
        // is the one that reaches today, with no gap of more than 120 days in it.
        const [row] = await ctx.db.execute<{ d: string | null }>(sql`
          with d as (
            select distinct date from meetings
            where council_id = ${council} and detail_fetched_at is not null and date <= current_date
          ), g as (
            select date, lag(date) over (order by date) as before from d
          )
          select coalesce((select max(date) from g where date - before > 120), (select min(date) from d))::text as d
        `);
        return row?.d ?? null;
      },
      committees: async (council) => {
        const [row] = await ctx.db.execute<{ n: number }>(sql`select count(*)::int as n from committees where council_id = ${council} and active`);
        return Number(row?.n ?? 0);
      },
      read: (council, from, to, stopAt) => readWindow(ctx, council, from, to, stopAt),
      now: () => Date.now(),
      today,
    });
  },
};
