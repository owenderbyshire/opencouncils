import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { monitors } from "@/db/schema";
import type { MonitorState } from "@/lib/monitors/access";

export type MonitorRow = MonitorState & {
  subscriberId: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  source: string | null;
  /** Set to stop at the end of the period paid for. */
  cancelling: boolean;
  /** Last day (UK) of the 14-day right to cancel, YYYY-MM-DD. */
  rightToCancelUntil: string | null;
};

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
      stripeSubscriptionId: monitors.stripeSubscriptionId,
      source: monitors.source,
      cancelling: monitors.cancelling,
      rightToCancelUntil: monitors.rightToCancelUntil,
    })
    .from(monitors)
    .where(eq(monitors.subscriberId, subscriberId));
  return m ? { ...m, paidUntil: m.paidUntil ? m.paidUntil.toISOString() : null } : null;
}
