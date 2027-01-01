/**
 * When to ask who sits on which committee. A council's site answers for one councillor at a time, so asking about everyone
 * takes a page for each of them. Until January 2027 that was close to half of all that a night asked for, and it seldom changes.
 *
 * - Everyone is asked about one night in three.
 * - On the nights between, only these are: whoever holds a post, meaning a place on the Cabinet, a committee's chair or a post
 *   that the council's pages name (pipeline/jobs/executive-posts.ts), and whoever's page couldn't be read the night before. So
 *   a post that changes hands shows the same night. Somebody who joins a Cabinet that nobody leaves, or fills an empty chair,
 *   can show a night or two later, unless the council's list of councillors gives the post too.
 * - When one of them has moved, or the councillors, their parties and posts or the committees aren't listed as they were,
 *   everyone is asked about that night and the next. Asking about some alone would show a post's old and new holder side by
 *   side, and a council can change its pages at different hours.
 */
import type { CouncillorRow } from "../sources/moderngov";
import { addDays, sha1 } from "./util";

/** Nights from one time that everyone is asked about to the next. */
export const TURN_DAYS = 3;

/** What is kept of a council's last night, under `placesKey`. */
export interface PlacesRead {
  /** The day everyone was last asked about. */
  day: string;
  /** The councillors and committees as they were listed (`listsOf`). */
  lists: string;
  /** Whether anything had changed, so that everyone is asked about once more. */
  again: boolean;
  /** Councillors whose page couldn't be read. */
  unread: number[];
}

export const placesKey = (council: string) => `committee-places:${council}`;

/** Whether a day is a council's turn. Each has a turn of its own, so that every night has about a third of the work. */
export const itsTurn = (council: string, day: string): boolean => (Date.parse(day) / 86_400_000 + parseInt(sha1(council).slice(0, 8), 16)) % TURN_DAYS === 0;

/**
 * The councillors, with their parties and posts, and the committees they can sit on, as one short code that changes when any
 * of it does. A few councils write a post beside the name: "Councillor Example Person (Leader)".
 */
export function listsOf(listed: Array<Pick<CouncillorRow, "id" | "name" | "partyLabel" | "groupLabel" | "keyPosts">>, committees: Iterable<number>): string {
  const people = [...listed].sort((a, b) => a.id - b.id).map((c) => [c.id, c.name, c.partyLabel, c.groupLabel, c.keyPosts]);
  return sha1(JSON.stringify([people, [...committees].sort((a, b) => a - b)]));
}

/** Whether everyone is asked about tonight. A turn that was missed is made up the next night. */
export function everyoneIsDue(last: PlacesRead | null, tonight: { council: string; day: string; lists: string }): boolean {
  return !last || last.again || last.lists !== tonight.lists || itsTurn(tonight.council, tonight.day) || last.day <= addDays(tonight.day, -TURN_DAYS);
}

/** Somebody's places as one line, whatever order they come in. A committee given twice counts once, as it does when they are stored. */
export function placesLine(places: Array<{ committeeId: number; roleRaw?: string | null }>): string {
  const roles = new Map<number, string>();
  for (const p of places) if (!roles.has(p.committeeId)) roles.set(p.committeeId, p.roleRaw ?? "");
  return JSON.stringify([...roles].sort((a, b) => a[0] - b[0]));
}
