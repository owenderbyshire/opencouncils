/**
 * Minutes that come out late. About one meeting in seventeen gets its minutes more than ninety days after it met (counted
 * in December 2026), when the nightly reading has stopped asking. So each night the run also asks for a seventh of the
 * older meetings that still have none, until a year after they met (pipeline/jobs/meetings.ts).
 *
 * What it finds goes on a short list that the emails read (pipeline/lib/alerts.ts), because an old meeting whose record
 * changes isn't always news: past-decisions and a run by hand read old meetings again too. The readers of the Vale of
 * Glamorgan (vale.ts) and of Norwich and Warwick (cmis-papers.ts) find late minutes in ways of their own, and put them on
 * the same list.
 */
import type { JobContext } from "./job";
import { addDays, today } from "./util";

/** A meeting without its minutes is asked for each night until this many days after it. */
export const NIGHTLY_DAYS = 90;
/** And then once a week, until it is this old. */
export const LATE_DAYS = 365;

/** Meetings held longer ago than this are listed when their record changes, so none is lost to an email sent once they are past the ninety days. */
const LISTED_FROM_DAYS = 60;
/** How long they stay listed: longer than the weekly email ever looks back. */
const LISTED_FOR_DAYS = 28;

export const LATE_KEY = "late-minutes";

export interface LateMinutes {
  /** The last day each of the week's seven turns was asked for. */
  looked: Record<string, string>;
  /** The day each meeting's record was found changed, by "council:meeting". */
  found: Record<string, string>;
}

/** Which of the seven turns a day has. A meeting's comes on the day that its number divided by seven leaves the same. */
export const turnOf = (day: string): number => Math.floor(Date.parse(day) / 86_400_000) % 7;

/** What a run by hand says to read. What it finds may have been out for months, so it adds nothing to the list. */
const SAYS_WHAT_TO_READ = ["council", "from", "to", "meeting", "limit", "force"];

/** The list, for an ordinary nightly run to add to. */
export async function lateMinutes(ctx: Pick<JobContext, "args" | "getState" | "setState">) {
  if (SAYS_WHAT_TO_READ.some((a) => ctx.args[a] !== undefined)) return null;
  const now = today();
  const turn = turnOf(now);
  const held = await ctx.getState<LateMinutes>(LATE_KEY);
  const list: LateMinutes = {
    looked: { ...held?.looked },
    found: Object.fromEntries(Object.entries(held?.found ?? {}).filter(([, day]) => day >= addDays(now, -LISTED_FOR_DAYS))),
  };
  // The first time a turn comes round, what it finds may have been out for months.
  const askedBefore = list.looked[turn] !== undefined && list.looked[turn] !== now;
  return {
    turn,
    /**
     * A meeting whose record has changed since it was last read. `lookedLately`: whether the last look was recent enough
     * for the change to be new, which for the week's turns is once each has come round before.
     */
    async changed(council: string, meeting: { id: number; date: string }, lookedLately = askedBefore): Promise<void> {
      if (meeting.date >= addDays(now, -LISTED_FROM_DAYS) || meeting.date < addDays(now, -LATE_DAYS)) return;
      if (meeting.date < addDays(now, -NIGHTLY_DAYS) && !lookedLately) return;
      list.found[`${council}:${meeting.id}`] = now;
      await ctx.setState(LATE_KEY, list);
    },
    async done(): Promise<void> {
      list.looked[turn] = now;
      await ctx.setState(LATE_KEY, list);
    },
  };
}
