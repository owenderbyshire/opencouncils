import { addDays } from "@/lib/forward-plan";

/**
 * How many days back the home page and Latest business look for decisions.
 * Councils hardly meet over Christmas and in August, and their minutes come
 * out weeks after a meeting, so a fortnight can hold next to nothing: they
 * then look back further, and the heading says how far.
 */
export const SPELLS = [14, 28, 42] as const;
export type Spell = (typeof SPELLS)[number];

/** Decisions from fewer councils than this say little about the whole country. */
const ENOUGH_COUNCILS = 30;

/** The shortest spell in which enough councils decided something, or the longest. `newest` holds each council's latest decision. */
export function spellFor(newest: string[], today: string): Spell {
  return SPELLS.find((days) => newest.filter((date) => date > addDays(today, -days)).length >= ENOUGH_COUNCILS) ?? SPELLS[SPELLS.length - 1];
}
