/**
 * What a council's own word for a meeting's status says: whether it goes ahead on the day it is listed under, where it
 * moved to or from, and what kind of meeting it is. ModernGov gives a word and often a note after it: "Confirmed; Budget
 * Meeting", "Moved; to 18 February 2027", "New; Moved from 20 January 2027". No imports: the pipeline and the website
 * both use this file.
 */

/**
 * The status a meeting carries once the council has deleted it from its own
 * calendar (ModernGov's word). It is also marked cancelled, so it is left out
 * wherever cancelled meetings are, and it is left out of the meeting lists,
 * where a cancelled meeting still shows, and out of the open data API (agreed
 * with Edau, which drops a meeting it no longer sees). The record is kept.
 */
export const REMOVED_STATUS = "Deleted";

/** The kinds of meeting councils note beside the status, in the order they are looked for. */
export const MEETING_TYPES = ["extraordinary", "special", "budget", "annual", "additional", "reserve"] as const;
export type MeetingType = (typeof MEETING_TYPES)[number];

export interface MeetingStanding {
  /**
   * "moved-to" and "moved-from" name the other day. "moved" is a meeting the council marks as moved without saying which
   * of the two this entry is: of 14 looked at in December 2026, most were the new date.
   */
  kind: "on" | "provisional" | "cancelled" | "postponed" | "withdrawn" | "moved-to" | "moved-from" | "moved";
  /** The other day, as an ISO date. */
  day: string | null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\b";
const DAY = `(?:the\\s+)?(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day,?\\s+)?(\\d{1,2})(?:(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\.?(?:\\s+(\\d{4}))?|[/.](\\d{1,2})[/.](\\d{4}|\\d{2}))(?![\\d:])`;

const iso = (year: number, month: number, day: number): string | null => {
  const at = new Date(Date.UTC(year, month - 1, day));
  return at.getUTCMonth() === month - 1 && at.getUTCDate() === day ? at.toISOString().slice(0, 10) : null;
};

/** The day a note names. Where it gives no year, the one that brings it nearest to the meeting. */
function dayIn(words: string, before: string, meeting: string): string | null {
  const m = new RegExp(`${before}${DAY}`, "i").exec(words);
  if (!m) return null;
  const month = m[2] ? MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1 : Number(m[4]);
  if (!month || month > 12) return null;
  if (m[3] || m[5]) return iso(Number(m[3] ?? m[5]) + (m[5]?.length === 2 ? 2000 : 0), month, Number(m[1]));
  const near = Date.parse(meeting);
  const year = Number(meeting.slice(0, 4));
  return (
    [year - 1, year, year + 1]
      .map((y) => iso(y, month, Number(m[1])))
      .filter((d): d is string => d !== null)
      .sort((a, b) => Math.abs(Date.parse(a) - near) - Math.abs(Date.parse(b) - near))[0] ?? null
  );
}

/** How a meeting stands on the day it is listed under, from the council's word for it. */
export function standingOf(status: string | null | undefined, date: string): MeetingStanding {
  const words = (status ?? "").replace(/\s+/g, " ").trim();
  const plain = (kind: MeetingStanding["kind"]): MeetingStanding => ({ kind, day: null });
  if (/cancel/i.test(words)) return plain("cancelled");
  if (/postpon/i.test(words)) return plain("postponed");
  if (/^withdrawn\b|\babandoned\b/i.test(words)) return plain("withdrawn");
  if (/\b(?:moved|re-?scheduled|re-?arranged)\b/i.test(words)) {
    const from = dayIn(words, "\\bfrom\\s+", date);
    if (from) return from === date ? plain("moved") : { kind: "moved-from", day: from };
    // "to 18 February", "now on 17th March", "Rescheduled - 26 January". A note that names this very day is the new entry's.
    const to = dayIn(words, "\\b", date);
    return !to || to === date ? plain("moved") : { kind: "moved-to", day: to };
  }
  return plain(/^provisional\b|;\s*provisional\b/i.test(words) ? "provisional" : "on");
}

const NOT_THAT_DAY = new Set<MeetingStanding["kind"]>(["cancelled", "postponed", "withdrawn", "moved-to"]);

/** False when the council's word for it says that a meeting won't be held on the day it is listed under. */
export const goesAhead = (status: string | null | undefined, date: string): boolean => !NOT_THAT_DAY.has(standingOf(status, date).kind);

const TYPES: Record<MeetingType, RegExp> = {
  extraordinary: /\bextra-?ordinary\b/i,
  special: /\bspecial\b/i,
  budget: /\bbudget\b|\btax setting\b/i,
  annual: /\bannual\b|\bagm\b|\bmayor[- ]making\b/i,
  additional: /\badditional\b/i,
  reserve: /\breserved? for\b|\burgent items only\b|\bif (?:required|needed)\b/i,
};

/** The kind of meeting the council's note says it is, where it is one that councils often note and the name doesn't already say it. */
export function typeOfMeeting(status: string | null | undefined, name: string): MeetingType | null {
  const note = (status ?? "").split(";").slice(1).join(";");
  return MEETING_TYPES.find((t) => TYPES[t].test(note) && !TYPES[t].test(name)) ?? null;
}
