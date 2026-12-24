import type { ukMessages } from "@/i18n/messages/uk";

/** What we hold of a council's own records: its meetings with what was decided, its meetings alone, or none. */
export type RecordsHeld = "decisions" | "meetings" | "none";

export interface HeldCounts {
  total: number;
  /** Councils whose meetings we hold. */
  meetings: number;
  /** Those whose minutes we can read, which is where decisions come from. */
  decisions: number;
}

export function countHeld(held: RecordsHeld[]): HeldCounts {
  return {
    total: held.length,
    meetings: held.filter((h) => h !== "none").length,
    decisions: held.filter((h) => h === "decisions").length,
  };
}

/**
 * What a list of councils says about the records behind it. A council can have full pages here and none of its own
 * records, or its meetings and no decisions, so the list counts what is held and never the pages.
 */
export function heldWords(t: (typeof ukMessages)["en"]["index"]["held"], { total, meetings, decisions }: HeldCounts, number: (n: number) => string): string {
  if (!meetings) return total === 1 ? t.none.one : t.none.many;
  const set = decisions === meetings ? t.decisions : t.meetings;
  const rest = total - meetings;
  return [
    rest ? (meetings === 1 ? set.someOne : set.someMany) : total === 1 ? set.allOne : set.allMany,
    decisions === meetings ? null : decisions > 1 ? t.decidedAt : decisions ? t.decidedAtOne : t.decidedNone,
    rest ? (rest === 1 ? t.restOne : t.restMany) : null,
  ]
    .filter((s) => s !== null)
    .join(" ")
    .replace("{meetings}", number(meetings))
    .replace("{decisions}", number(decisions))
    .replace("{rest}", number(rest));
}
