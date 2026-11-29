import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { briefingCredits, briefingOrders } from "@/db/schema";

export interface BriefingAccount {
  credits: number;
  /** What briefings have spent this month, across every reader, for the cap. */
  spentPence: number;
  orders: Array<{ id: string; kind: string; subject: string; status: string; createdAt: string; emailedAt: string | null }>;
}

/** One reader's credits and recent orders, for the page linked from their emails. Never cached: it's personal. */
export async function getBriefingAccount(subscriberId: string): Promise<BriefingAccount> {
  const db = getDb();
  const [[bal], orders, [spent]] = await Promise.all([
    db.select({ n: sql<number>`coalesce(sum(${briefingCredits.delta}), 0)::int` }).from(briefingCredits).where(eq(briefingCredits.subscriberId, subscriberId)),
    db
      .select({ id: briefingOrders.id, kind: briefingOrders.kind, subject: briefingOrders.subject, status: briefingOrders.status, createdAt: briefingOrders.createdAt, emailedAt: briefingOrders.emailedAt })
      .from(briefingOrders)
      .where(eq(briefingOrders.subscriberId, subscriberId))
      .orderBy(desc(briefingOrders.createdAt))
      .limit(10),
    db.execute<{ pence: number }>(sql`select coalesce(sum(cost_pence), 0)::float8 as pence from briefing_orders where finished_at >= date_trunc('month', now())`),
  ]);
  return {
    credits: Number(bal?.n ?? 0),
    spentPence: Number(spent?.pence ?? 0),
    orders: orders.map((o) => ({ ...o, createdAt: o.createdAt.toISOString(), emailedAt: o.emailedAt ? o.emailedAt.toISOString() : null })),
  };
}
