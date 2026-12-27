/**
 * The days that a sentence names. AI-written overviews stay on the site for
 * weeks, so a point about 14 January has to go once that day has passed, and
 * none may speak of a past day as still to come.
 */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH = `(${MONTHS.join("|")})`;
/** "14", "14th", and "29 and 30" or "10 to 14", where the last day counts. */
const DAY = String.raw`(?:\d{1,2}(?:st|nd|rd|th)?(?: ${MONTH})? ?(?:to|and|or|[-–]) ?)?(\d{1,2})(?:st|nd|rd|th)?`;
/** Where each season ends. Winter is left out, because "winter 2026" can mean either year. */
const SEASONS: Record<string, string> = { spring: "05-31", summer: "08-31", autumn: "11-30" };

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (year: number, month: number) => `${year}-${pad(month)}-${pad(new Date(Date.UTC(year, month, 0)).getUTCDate())}`;

/** The year that puts a day or month named without one nearest to `near`. */
function nearestYear(near: string, on: (year: number) => string): number {
  const year = Number(near.slice(0, 4));
  const away = (y: number) => Math.abs(Date.parse(on(y)) - Date.parse(near));
  return [year - 1, year, year + 1].reduce((best, y) => (away(y) < away(best) ? y : best), year);
}

/**
 * Each day named, as "2027-01-14". A month, a season or a loose "early 2027"
 * counts as its last day. A financial year ("2027/28") names no day.
 */
export function daysNamed(text: string, near: string): string[] {
  const days: string[] = [];
  /** Takes out each match, so that "14 January 2027" isn't also read as "January 2027". */
  const take = (pattern: string, read: (m: string[]) => string | null) => {
    text = text.replace(new RegExp(pattern, "g"), (...m) => {
      const day = read(m as string[]);
      if (day) days.push(day);
      return " ; ";
    });
  };
  const month = (name: string) => MONTHS.indexOf(name) + 1;

  take(String.raw`\b${DAY} ${MONTH}(?: (20\d\d))?\b`, ([, , d, m, y]) => {
    const on = (year: number) => `${year}-${pad(month(m))}-${pad(Number(d))}`;
    const day = on(y ? Number(y) : nearestYear(near, on));
    return day <= lastDay(Number(day.slice(0, 4)), month(m)) && Number(d) > 0 ? day : null;
  });
  take(String.raw`\b${MONTH} (20\d\d)\b`, ([, m, y]) => lastDay(Number(y), month(m)));
  take(String.raw`\b(?:in|by|from|until|before|during|early|mid|late|end of) ${MONTH}\b`, ([, m]) => lastDay(nearestYear(near, (y) => lastDay(y, month(m))), month(m)));
  take(String.raw`\b(spring|summer|autumn) (20\d\d)\b`, ([, s, y]) => `${y}-${SEASONS[s]}`);
  take(String.raw`\b(?:in|by|from|until|before|during|early|mid|late|end of)[ -](20\d\d)\b(?! ?[/–-] ?\d)`, ([, y]) => `${y}-12-31`);
  return days;
}

/**
 * Whether a text speaks of a day that has passed as still to come: "is due to
 * be established in autumn 2026", written in December. A source written before
 * the day leads an AI writer into it.
 */
export function speaksOfPastAsToCome(text: string, today: string): boolean {
  // Only what follows in the same clause: "announced on 2 June that councils will get £3m" is right.
  const toCome = /\b(?:will|(?:is|are) (?:now |also |still )?(?:due|set|expected|scheduled|planned|to))\b([^,;]*?)(?=[,;]|\.\s|\.$|$)/g;
  return [...text.matchAll(toCome)].some(([, rest]) => {
    const days = daysNamed(rest, today);
    return days.length > 0 && days.every((d) => d < today);
  });
}
