/**
 * Who has a paid council monitor, and what it gives them.
 *
 * Off unless MONITORS_PAID=1 (in Vercel and as a GitHub Actions variable).
 * While it is off nothing changes: same-day alerts stay open to every reader
 * who asks for them and summaries are shared across councils as before.
 *
 * With it on:
 *   - same-day alerts go only to readers with a monitor (the Saturday email stays free);
 *   - the summaries job writes the monitored councils' meetings first, inside the same monthly cap.
 *
 * Kept free of database and server imports so the pipeline, the website and
 * the tests can all use it.
 */
import { monitorPlan } from "./plans";

export const MONITORS_PAID = process.env.MONITORS_PAID === "1";

/** A failed renewal keeps the monitor this long while Stripe tries the card again. */
export const PAST_DUE_GRACE_DAYS = 7;

export type MonitorStatus = "active" | "past_due" | "cancelled" | "granted";

export type MonitorState = {
  plan: string;
  status: string;
  councils: readonly string[];
  /** ISO moment, or null for no end. */
  paidUntil: string | null;
};

/** Whether a monitor gives its holder the paid features at `now`. */
export function monitorLive(m: MonitorState, now: Date): boolean {
  if (!monitorPlan(m.plan)) return false;
  const until = m.paidUntil ? Date.parse(m.paidUntil) : null;
  if (until !== null && Number.isNaN(until)) return false;
  const t = now.getTime();
  switch (m.status) {
    case "active":
    case "granted":
      return until === null || t < until;
    case "cancelled":
      // Paid to the end of the period they cancelled in.
      return until !== null && t < until;
    case "past_due":
      return until !== null && t < until + PAST_DUE_GRACE_DAYS * 86_400_000;
    default:
      return false;
  }
}

/** The councils a live monitor covers, cut to its plan's limit. */
export function monitoredCouncils(m: MonitorState, now: Date): string[] {
  const plan = monitorPlan(m.plan);
  if (!plan || !monitorLive(m, now)) return [];
  return [...new Set(m.councils)].slice(0, plan.councils);
}
