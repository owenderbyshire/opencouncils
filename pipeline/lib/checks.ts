/**
 * Rules the site's figures must keep, for the nightly `checks` job. Each rule
 * is a pure function so it can be tested without a database.
 */
import type { Measure } from "../../data/curated/performance";
import type { Point } from "../jobs/performance";

/** The first calendar year a period label covers: "2025-26" and "2025" give 2025, "2026-10-01" gives 2026. */
export function periodStartYear(period: string): number | null {
  const m = period.match(/^(\d{4})/);
  return m ? Number(m[1]) : null;
}

/**
 * Problems with one measure's figures: a percentage outside 0 to 100, a share
 * outside 0 to 1, a negative count or rate, or a period that hasn't started.
 */
export function measureProblems(
  key: string,
  unit: Measure["unit"],
  series: Record<string, Point[]>,
  today: string,
): string[] {
  const out: string[] = [];
  const year = Number(today.slice(0, 4));
  for (const [area, points] of Object.entries(series)) {
    for (const p of points) {
      if (!Number.isFinite(p.value)) out.push(`${key} ${area} ${p.period}: not a number`);
      else if (unit === "percent" && (p.value < 0 || p.value > 100)) out.push(`${key} ${area} ${p.period}: ${p.value}% is outside 0 to 100`);
      else if (unit === "share" && (p.value < 0 || p.value > 1)) out.push(`${key} ${area} ${p.period}: share ${p.value} is outside 0 to 1`);
      else if ((unit === "count" || unit === "rate") && p.value < 0) out.push(`${key} ${area} ${p.period}: ${p.value} is below zero`);
      const starts = periodStartYear(p.period);
      if (/^\d{4}-\d{2}-\d{2}$/.test(p.period) ? p.period > today : starts !== null && starts > year)
        out.push(`${key} ${area} ${p.period}: the period is in the future`);
    }
  }
  return out;
}

/**
 * Whether the name of a ward or a councillor has picked up what follows it on the council's page: an email address, a
 * postcode or the next label. Some wards were shown with an address after their name until 24 December 2026. A colon
 * alone is no sign of it: Gloucestershire's divisions are named "Cheltenham: All Saints and Oakley".
 */
export function runsOn(name: string): boolean {
  return name.length > 90 || /@|\b(?:address|e-?mail|tel(?:ephone)?|phone|mobile|fax|party|biography) ?:|\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b/i.test(name);
}

/** What to do once the election day, which is set by hand, is over: /elections and its picture would go on saying that councils are due to vote on it. */
export const electionDayOver = (day: string, today: string): string | null =>
  today > day ? `the council elections of ${day} are over: set the next ELECTION_DAY in data/curated/elections.ts, and take the councils that voted off data/curated/also-voting.ts` : null;
