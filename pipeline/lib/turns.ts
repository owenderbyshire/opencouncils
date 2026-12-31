/**
 * What councils' sites are asked for one night in three, because it seldom changes: who sits on which committee, the pages
 * of the Cabinet's posts, the list of committees in Welsh, and the calendars of committees that aren't meeting. Until
 * January 2027 it was asked for every night, and made up more than half of the 115 or so pages a council that a night took.
 *
 * Each council and committee has a turn of its own, so that every night has about a third of the work.
 */
import type { JobContext } from "./job";
import { sha1 } from "./util";

/** Nights from one turn to the next. */
export const TURN_DAYS = 3;

/** Days since 1970. */
export const dayNumber = (day: string): number => Math.floor(Date.parse(day) / 86_400_000);

/** Whether a day is the turn of a committee, by its number, or of a council's site, by its address: two councils that share a site then have the same. */
export const itsTurn = (of: number | string, day: string): boolean => (dayNumber(day) + (typeof of === "number" ? of : parseInt(sha1(of).slice(0, 8), 16))) % TURN_DAYS === 0;

/** What a run by hand says to read. It reads all of that, whoever's turn it is. */
const SAYS_WHAT_TO_READ = ["council", "from", "to", "meeting", "limit", "force"];

export const saysWhatToRead = (args: JobContext["args"]): boolean => SAYS_WHAT_TO_READ.some((a) => args[a] !== undefined);
