import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { monitors } from "@/db/schema";
import type { MonitorState } from "@/lib/monitors/access";

export type MonitorRow = MonitorState & { subscriberId: string; stripeCustomerId: string | null; source: string | null };

/** One reader's monitor, for the page linked from their emails. Never cached: it's personal. */
export async function getMonitor(subscriberId: string): Promise<MonitorRow | null> {
  const [m] = await getDb()
    .select({
      subscriberId: monitors.subscriberId,
      plan: monitors.plan,
      status: monitors.status,
      councils: monitors.councils,
      topics: monitors.topics,
      paidUntil: monitors.paidUntil,
      stripeCustomerId: monitors.stripeCustomerId,
      source: monitors.source,
    })
    .from(monitors)
    .where(eq(monitors.subscriberId, subscriberId));
  return m ? { ...m, paidUntil: m.paidUntil ? m.paidUntil.toISOString() : null } : null;
}
