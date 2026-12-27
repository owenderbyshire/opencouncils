/**
 * Who has a paid council monitor, and what it gives them.
 *
 * Off unless MONITORS_PAID=1 (in Vercel and as a GitHub Actions variable).
 * While it is off nothing changes: same-day alerts stay open to every reader
 * who asks for them and summaries are shared across councils as before.
 *
 * With it on:
 *   - same-day alerts go only to readers with a monitor (the Saturday email stays free);
 *   - a topic watch adds same-day alerts and planned decisions on one subject across every council;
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
  /** Subjects a topic watch follows across every council. */
  topics?: readonly string[];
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

/** Whether Stripe still takes payment for this monitor, even past its grace days: a subscription it hasn't ended, not one given for free. */
export function stripeRunning<M extends { status: string; stripeSubscriptionId: string | null }>(m: M | null): m is M & { stripeSubscriptionId: string } {
  return Boolean(m?.stripeSubscriptionId && m.status !== "cancelled" && m.status !== "granted");
}

/**
 * Whether Stripe will charge for this monitor again: one that is running and that nobody has cancelled. Only then do we
 * say that a plan "is still running and being paid for" (Edau Legal, 27 December 2026).
 */
export function chargedAgain<M extends { status: string; stripeSubscriptionId: string | null; cancelling: boolean }>(m: M | null): m is M & { stripeSubscriptionId: string } {
  return stripeRunning(m) && !m.cancelling;
}

/** The subjects a live topic watch follows across every council, cut to its plan's limit. */
export function watchedTopics(m: MonitorState, now: Date): string[] {
  const plan = monitorPlan(m.plan);
  if (!plan || !monitorLive(m, now)) return [];
  return [...new Set(m.topics ?? [])].slice(0, plan.topics);
}

/** The councils a live monitor covers, cut to its plan's limit. */
export function monitoredCouncils(m: MonitorState, now: Date): string[] {
  const plan = monitorPlan(m.plan);
  if (!plan || !monitorLive(m, now)) return [];
  return [...new Set(m.councils)].slice(0, plan.councils);
}

/**
 * Readers who already had same-day alerts when monitors were switched on keep
 * them free for three months (Owen, 29 November 2026). The pipeline records
 * who they were on its first run with the switch on (pipeline/lib/monitors.ts).
 */
export const EARLY_ALERTS_FREE_MONTHS = 3;

export type EarlyAlerts = { from: string; until: string; ids: string[] };

/** Where the pipeline keeps that record (pipeline_state). */
export const EARLY_ALERTS_KEY = "monitors:early-alerts";

/**
 * Whether same-day alerts need a council monitor: once monitors are on sale, and from the pipeline's first run with
 * them switched on, when it stops sending alerts to everyone who asks. Until then the sign-up offers them free.
 */
export function alertsNeedMonitor(on: boolean, onSale: boolean, recorded: boolean): boolean {
  return on && (onSale || recorded);
}

/** The same day of the month, three months on (the month's last day where it is shorter). */
export function earlyAlertsUntil(from: Date): Date {
  const y = from.getUTCFullYear();
  const m = from.getUTCMonth() + EARLY_ALERTS_FREE_MONTHS;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(from.getUTCDate(), lastDay), from.getUTCHours(), from.getUTCMinutes()));
}

/** Whether a reader still has free same-day alerts from the early list. */
export function earlyAlertsFree(early: EarlyAlerts | null, id: string, now: Date): boolean {
  return Boolean(early && now.getTime() < Date.parse(early.until) && early.ids.includes(id));
}
