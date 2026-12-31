/**
 * When to ask who sits on which committee. A council's site answers for one councillor at a time, so it takes a page for
 * each of them, and it seldom changes. A council is asked about everyone at once, on its turn (turns.ts) and on any night
 * when its councillors, their parties and posts or its committees aren't listed as they were. Asking about a third of
 * them each night would show a committee's old and new members side by side.
 */
import type { CouncillorRow } from "../sources/moderngov";
import { TURN_DAYS } from "./turns";
import { addDays, sha1 } from "./util";

/** What is kept of the last time, under `placesKey`. The site gives `day` as the day a council's Cabinet was read (src/data/cabinets.ts). */
export interface PlacesRead {
  /** The day everyone was last asked about, or null until that has gone well once. */
  day: string | null;
  /** The councillors and committees as they were listed then. */
  lists: string;
  /** Councillors whose committees couldn't be read. They are asked about again the next night. */
  unread: number[];
}

export const placesKey = (council: string) => `committee-places:${council}`;

/** The councillors, with their parties and posts, and the committees they can sit on, as one short code that changes when any of it does. */
export function listsOf(listed: Array<Pick<CouncillorRow, "id" | "partyLabel" | "groupLabel" | "keyPosts">>, committees: Iterable<number>): string {
  const people = [...listed].sort((a, b) => a.id - b.id).map((c) => [c.id, c.partyLabel, c.groupLabel, c.keyPosts]);
  return sha1(JSON.stringify([people, [...committees].sort((a, b) => a - b)]));
}

/** Whether everyone is asked about tonight. A turn that was missed is made up the next night. */
export function everyoneIsDue(last: PlacesRead | null, tonight: { day: string; lists: string; itsTurn: boolean }): boolean {
  return !last?.day || last.lists !== tonight.lists || tonight.itsTurn || last.day <= addDays(tonight.day, -TURN_DAYS);
}
