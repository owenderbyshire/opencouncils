import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { monitors, subscribers } from "@/db/schema";
import { ukToday } from "@/i18n/format";
import { planChanges, type Member } from "@/lib/edau-members";
import { MONITOR_PLANS } from "@/lib/monitors/plans";

/**
 * Applies Edau UK's member list (src/lib/edau-members.ts has the rules). Returns how many readers here matched and how
 * many Edau monitors ended. Not cached: it writes.
 */
export async function applyEdauMembers(secret: string, members: Member[]): Promise<{ matched: number; ended: number }> {
  const db = getDb();
  const now = new Date();
  const readers = await db
    .select({ id: subscribers.id, email: subscribers.email, status: subscribers.status, councils: subscribers.councils })
    .from(subscribers)
    .where(eq(subscribers.status, "active"));
  const held = (
    await db
      .select({ subscriberId: monitors.subscriberId, source: monitors.source, status: monitors.status, paidUntil: monitors.paidUntil })
      .from(monitors)
  ).map((h) => ({ ...h, paidUntil: h.paidUntil ? h.paidUntil.toISOString() : null }));
  const { grants, ends } = planChanges(secret, members, readers, held, ukToday(now), now, {
    one: MONITOR_PLANS.one.councils,
    five: MONITOR_PLANS.five.councils,
  });
  for (const g of grants) {
    // The end of the day the member's plan is paid to (Edau adds its grace days before sending).
    const paidUntil = new Date(`${g.until}T23:59:59Z`);
    await db
      .insert(monitors)
      .values({ subscriberId: g.subscriberId, plan: g.plan, councils: g.councils, status: "granted", source: "edau", paidUntil, updatedAt: now })
      .onConflictDoUpdate({
        target: monitors.subscriberId,
        set: {
          plan: g.plan,
          // An Edau monitor keeps the councils its reader chose, cut to the plan's limit; one that came after an ended
          // subscription starts on the councils the reader follows.
          councils: sql`case when ${monitors.source} = 'edau' and cardinality(${monitors.councils}) > 0
            then ${monitors.councils}[1:${sql.raw(String(MONITOR_PLANS[g.plan].councils))}]
            else excluded.councils end`,
          status: "granted",
          source: "edau",
          paidUntil,
          stripeSubscriptionId: null,
          updatedAt: now,
        },
        // Never over a running monitor from Stripe or a hand grant, even if one appeared since the read above.
        setWhere: sql`${monitors.source} = 'edau'
          or ${monitors.status} = 'cancelled' and (${monitors.paidUntil} is null or ${monitors.paidUntil} <= now())
          or ${monitors.status} <> 'granted' and ${monitors.paidUntil} is not null and ${monitors.paidUntil} + interval '7 days' <= now()`,
      });
  }
  if (ends.length) {
    await db
      .update(monitors)
      .set({ status: "cancelled", paidUntil: now, updatedAt: now })
      .where(and(inArray(monitors.subscriberId, ends), eq(monitors.source, "edau")));
  }
  return { matched: grants.length, ended: ends.length };
}
