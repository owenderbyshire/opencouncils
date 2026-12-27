/**
 * Paid council monitors, as the pipeline sees them. Both helpers return
 * empty sets while MONITORS_PAID is off, so jobs behave as before.
 */
import { monitors } from "../../src/db/schema";
import { EARLY_ALERTS_KEY, earlyAlertsUntil, MONITORS_PAID, monitorLive, monitoredCouncils, watchedTopics, type EarlyAlerts, type MonitorState } from "../../src/lib/monitors/access";
import type { JobContext } from "./job";

async function states(ctx: JobContext): Promise<Array<MonitorState & { subscriberId: string }>> {
  const rows = await ctx.db
    .select({
      subscriberId: monitors.subscriberId,
      plan: monitors.plan,
      status: monitors.status,
      councils: monitors.councils,
      topics: monitors.topics,
      paidUntil: monitors.paidUntil,
    })
    .from(monitors);
  return rows.map((r) => ({ ...r, paidUntil: r.paidUntil ? r.paidUntil.toISOString() : null }));
}

/** Readers whose monitor is live now. */
export async function liveMonitorReaders(ctx: JobContext, now = new Date()): Promise<Set<string>> {
  if (!MONITORS_PAID) return new Set();
  return new Set((await states(ctx)).filter((m) => monitorLive(m, now)).map((m) => m.subscriberId));
}

/** Councils covered by at least one live monitor. */
export async function councilsMonitored(ctx: JobContext, now = new Date()): Promise<Set<string>> {
  if (!MONITORS_PAID) return new Set();
  return new Set((await states(ctx)).flatMap((m) => monitoredCouncils(m, now)));
}

/** For each reader with a live monitor, the councils it covers. */
export async function monitorCouncilsByReader(ctx: JobContext, now = new Date()): Promise<Map<string, string[]>> {
  if (!MONITORS_PAID) return new Map();
  const out = new Map<string, string[]>();
  for (const m of await states(ctx)) {
    const councils = monitoredCouncils(m, now);
    if (councils.length) out.set(m.subscriberId, councils);
  }
  return out;
}

/**
 * The readers who had same-day alerts when monitors were switched on, and
 * until when they keep them free. Recorded once, on the first call with the
 * switch on, from the readers who have alerts at that moment. Null while off.
 */
export async function earlyAlerts(ctx: JobContext, askedNow: string[], now = new Date()): Promise<EarlyAlerts | null> {
  if (!MONITORS_PAID) return null;
  const held = await ctx.getState<EarlyAlerts>(EARLY_ALERTS_KEY);
  if (held) return held;
  const early: EarlyAlerts = { from: now.toISOString(), until: earlyAlertsUntil(now).toISOString(), ids: [...new Set(askedNow)] };
  await ctx.setState(EARLY_ALERTS_KEY, early);
  // The sign-up page stops offering same-day alerts free (src/data/monitors.ts).
  ctx.touched.add("reference");
  ctx.log(`monitors switched on: readers who had same-day alerts keep them free until ${early.until.slice(0, 10)}`);
  return early;
}

/** For each reader with a live topic watch, the subjects it follows across every council. */
export async function watchedTopicsByReader(ctx: JobContext, now = new Date()): Promise<Map<string, string[]>> {
  if (!MONITORS_PAID) return new Map();
  const out = new Map<string, string[]>();
  for (const m of await states(ctx)) {
    const topics = watchedTopics(m, now);
    if (topics.length) out.set(m.subscriberId, topics);
  }
  return out;
}
