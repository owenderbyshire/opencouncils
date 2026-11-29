/**
 * Paid council monitors, as the pipeline sees them. Both helpers return
 * empty sets while MONITORS_PAID is off, so jobs behave as before.
 */
import { monitors } from "../../src/db/schema";
import { MONITORS_PAID, monitorLive, monitoredCouncils, type MonitorState } from "../../src/lib/monitors/access";
import type { JobContext } from "./job";

async function states(ctx: JobContext): Promise<Array<MonitorState & { subscriberId: string }>> {
  const rows = await ctx.db
    .select({
      subscriberId: monitors.subscriberId,
      plan: monitors.plan,
      status: monitors.status,
      councils: monitors.councils,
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
