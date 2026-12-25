/**
 * past-decisions: decisions at meetings already read that the reading of the day passed over. Until the end of 2026 a
 * decision was found only where a minute said "RESOLVED" or "AGREED", and those a council publishes on their own,
 * before its minutes, weren't read at all.
 *
 * 1. Each council's minutes are gone through once with today's reader (pipeline/lib/decided.ts). Its site is asked
 *    for nothing. A decision already held keeps its wording: only what is missing is added.
 * 2. Meetings the nightly reading has finished with, whose decisions were published and for which we hold neither
 *    those nor any minutes, are asked for again, newest first, a few a night and without their reports. A site whose
 *    robots.txt closes the records is asked for nothing: the councils read all the same (AGENTS.md) are read each
 *    night and no more.
 *
 * Once both are through for a council, later runs find nothing to do there.
 *
 *   pnpm pipeline past-decisions [--council cardiff] [--dry]
 *
 * --dry counts what each step would do, stores nothing and asks no site for anything.
 */
import { sql } from "drizzle-orm";
import { ACTIVE_COUNCILS, type CouncilConfig } from "../../data/curated/councils";
import { decisions } from "../../src/db/schema";
import { webServiceUrl } from "../../src/lib/official-urls";
import { recordCouncilsFor } from "../lib/councils";
import { decisionOf } from "../lib/decided";
import { eachCouncil } from "../lib/each-council";
import { PartialFailure, type Job, type JobContext } from "../lib/job";
import { permission, ROBOTS_OVERRIDE_HOSTS } from "../lib/robots";
import { addDays, chunk, today } from "../lib/util";
import { meetingDetailsJob, SETTLED_DAYS } from "./meetings";

/** Change this when decided.ts learns another way to say a decision: every council's minutes are then gone through again. */
const READER = "2026-12-25";
/** Minutes gone through at a time. */
const BATCH = 2000;
/** Older meetings asked for again each night, at each council. */
export const OLDER_A_NIGHT = 40;

/** How far a council has got: the reader its minutes were last gone through with, and the oldest meeting asked for again. */
interface Progress {
  minutes?: string;
  older?: { date: string; id: number } | "done";
}

const progressKey = (council: string) => `past-decisions-${council}`;

type Missing = { id: number; meetingId: number; title: string; minutes: string };

/** Adds the decisions that today's reader finds in the minutes held, for items with none. Returns how many. */
async function fromMinutes(ctx: JobContext, council: string, dry: boolean): Promise<number> {
  let found = 0;
  for (let after = 0; ; ) {
    const rows = await ctx.db.execute<Missing>(sql`
      select a.id, a.meeting_id as "meetingId", a.title, a.minutes
      from agenda_items a
      join meetings m on m.council_id = a.council_id and m.id = a.meeting_id and not m.cancelled
      where a.council_id = ${council} and a.id > ${after} and a.minutes is not null and not a.is_restricted
        and not exists (select 1 from decisions d where d.council_id = a.council_id and d.agenda_item_id = a.id)
      order by a.id limit ${BATCH}`);
    const add = rows.flatMap((r) => {
      const text = decisionOf({ title: r.title, minutes: r.minutes, decision: null });
      return text ? [{ councilId: council, meetingId: r.meetingId, agendaItemId: r.id, text }] : [];
    });
    if (!dry) for (const part of chunk(add, 500)) await ctx.db.insert(decisions).values(part).onConflictDoNothing();
    found += add.length;
    if (rows.length < BATCH) return found;
    after = rows[rows.length - 1].id;
  }
}

type Older = { id: number; date: string };

/** Meetings the nightly reading has finished with, whose decisions were published and of which we hold no decision and no minutes. */
const olderThan = (council: string, before: { date: string; id: number }) => sql`
  from meetings m
  where m.council_id = ${council} and not m.cancelled and m.decisions_published
    and (m.date, m.id) < (${before.date}::date, ${before.id}::int)
    and not exists (select 1 from decisions d where d.council_id = m.council_id and d.meeting_id = m.id)
    and not exists (select 1 from agenda_items a where a.council_id = m.council_id and a.meeting_id = m.id and a.minutes is not null)`;

/** Asks for the next few of those again. Returns where to carry on from the next night. */
async function olderMeetings(ctx: JobContext, council: CouncilConfig, before: { date: string; id: number }): Promise<Progress["older"]> {
  const next = await ctx.db.execute<Older>(sql`select m.id, m.date::text as date ${olderThan(council.id, before)} order by m.date desc, m.id desc limit ${OLDER_A_NIGHT}`);
  if (!next.length) return "done";
  const url = webServiceUrl(council.moderngovBase!, "GetMeeting", { lMeetingId: next[0].id });
  if (ROBOTS_OVERRIDE_HOSTS.has(new URL(url).host) || (await permission(url)) !== "allowed") {
    ctx.count("olderLeftAlone");
    return before;
  }
  // Its own arguments and tags: a past meeting's page isn't one to refresh by name, so the lists alone are.
  const own: JobContext = { ...ctx, args: { council: council.id, meeting: next.map((m) => m.id).join(","), "skip-reports": true }, touched: new Set() };
  try {
    await meetingDetailsJob.run(own);
  } catch (err) {
    if (!(err instanceof PartialFailure)) throw err;
    // Most of them unread: the same ones are asked for again the next night.
    ctx.warn(`${council.id}: ${err.message}`);
    return before;
  }
  ctx.count("olderRead", next.length);
  if (own.touched.size) for (const tag of ["meetings", "councillors"]) ctx.touched.add(tag);
  return next.length < OLDER_A_NIGHT ? "done" : next[next.length - 1];
}

export const pastDecisionsJob: Job = {
  name: "past-decisions",
  description: "Decisions at past meetings that were passed over when they were read",
  async run(ctx) {
    const dry = ctx.args.dry === true;
    const asked = new Set(ACTIVE_COUNCILS.map((c) => c.id));
    const settled = { date: addDays(today(), -SETTLED_DAYS), id: 0 };
    await eachCouncil(ctx, recordCouncilsFor(ctx).filter((c) => asked.has(c.id)), async (council) => {
      const progress = (await ctx.getState<Progress>(progressKey(council.id))) ?? {};
      if (dry) {
        const found = progress.minutes === READER ? 0 : await fromMinutes(ctx, council.id, true);
        const from = progress.older ?? settled;
        const [older] = from === "done" ? [{ n: 0 }] : await ctx.db.execute<{ n: number }>(sql`select count(*)::int as n ${olderThan(council.id, from)}`);
        if (found || older.n) ctx.log(`${council.id}: ${found} decisions in the minutes held, ${older.n} older meetings to ask for again`);
        ctx.count("inMinutes", found);
        ctx.count("olderMeetings", older.n);
        return;
      }
      if (progress.minutes !== READER) {
        const added = await fromMinutes(ctx, council.id, false);
        ctx.count("added", added);
        if (added) ctx.touched.add("meetings");
        progress.minutes = READER;
        await ctx.setState(progressKey(council.id), progress);
      }
      if (progress.older === "done") return;
      progress.older = await olderMeetings(ctx, council, progress.older ?? settled);
      await ctx.setState(progressKey(council.id), progress);
    });
  },
};
