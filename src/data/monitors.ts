import "server-only";
import { eq, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { getDb } from "@/db";
import { monitors } from "@/db/schema";
import { alertsNeedMonitor, EARLY_ALERTS_KEY, MONITORS_PAID, type MonitorState } from "@/lib/monitors/access";
import { MONITOR_PAYMENTS } from "@/lib/monitors/stripe";
import { NEW_SALES_OFF } from "@/lib/sales";
import { rows } from "./db";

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

/** Whether the pipeline has run with monitors switched on. */
async function switchedOn(): Promise<boolean> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const [state] = await rows<{ on: boolean }>(sql`select exists (select from pipeline_state where key = ${EARLY_ALERTS_KEY}) as "on"`);
  return state.on;
}

/** Whether same-day alerts need a council monitor today, for what the sign-up says of them. */
export async function sameDayNeedsMonitor(): Promise<boolean> {
  return alertsNeedMonitor(MONITORS_PAID, MONITOR_PAYMENTS && !NEW_SALES_OFF, MONITORS_PAID && (await switchedOn()));
}
