/**
 * Dates for the 14-day right to cancel. Free of server imports so they can be tested on their own.
 */

/** The UK calendar day of a moment, as YYYY-MM-DD. */
export function ukDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(d);
}

/** The last day of the 14 days to cancel, counted from the UK day of purchase, as YYYY-MM-DD. */
export function cancelUntil(paidAt: Date): string {
  const d = new Date(`${ukDay(paidAt)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 14);
  return d.toISOString().slice(0, 10);
}

/** Whether the right to cancel still runs on `now` (UK day). */
export function withinRightToCancel(until: string | null | undefined, now: Date): boolean {
  return Boolean(until) && ukDay(now) <= until!;
}
