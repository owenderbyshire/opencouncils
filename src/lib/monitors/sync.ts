import "server-only";
import { eq } from "drizzle-orm";
import type Stripe from "stripe";
import { getDb } from "@/db";
import { monitors, subscribers } from "@/db/schema";
import { LIVE_COUNCILS } from "@/lib/councils";
import { TOPICS } from "@/lib/topics";
import { monitorPlan } from "./plans";
import { councilsFromMeta, paidUntilFrom, statusFromStripe } from "./stripe-status";
import { cancelUntil } from "./rights";
import { isCancelling } from "./stripe";

/** Stripe metadata `site` on every OpenCouncils checkout, so a shared Stripe account's other sites' events are ignored. */
export const STRIPE_SITE = "opencouncils";

const KNOWN = new Set(LIVE_COUNCILS.map((c) => c.id));
const KNOWN_TOPICS = new Set(TOPICS.map((t) => t.slug));

export type Synced = { subscriberId: string; email: string; lang: string; councils: string[]; topics: string[]; started: boolean };

/**
 * Keeps a reader's monitor in step with their Stripe subscription. The
 * councils come from Checkout's metadata the first time; after that the
 * reader changes them on /follow and Stripe's updates leave them alone.
 * Returns null for a subscription that isn't an OpenCouncils monitor.
 */
export async function syncSubscription(sub: Stripe.Subscription): Promise<Synced | null> {
  const meta = sub.metadata ?? {};
  if (meta.site !== STRIPE_SITE) return null;
  const plan = monitorPlan(meta.plan);
  const subscriberId = meta.subscriberId;
  if (!plan || !subscriberId) return null;
  const db = getDb();
  const [reader] = await db
    .select({ email: subscribers.email, lang: subscribers.lang })
    .from(subscribers)
    .where(eq(subscribers.id, subscriberId));
  if (!reader) return null;
  const [held] = await db
    .select({ councils: monitors.councils, topics: monitors.topics, sub: monitors.stripeSubscriptionId, status: monitors.status, source: monitors.source })
    .from(monitors)
    .where(eq(monitors.subscriberId, subscriberId));
  const sameSub = held?.sub === sub.id;
  const status = statusFromStripe(sub.status);
  // A hand-given monitor is never replaced by a subscription, and a late event
  // from an older subscription never replaces a newer one. A monitor included
  // with an Edau UK plan gives way to one the reader buys here.
  if (held && !sameSub && ((held.status === "granted" && held.source !== "edau") || status !== "active")) return null;
  const councils = sameSub ? held.councils.slice(0, plan.councils) : councilsFromMeta(meta.councils, KNOWN, plan.councils);
  const topics = sameSub ? held.topics.slice(0, plan.topics) : councilsFromMeta(meta.topics, KNOWN_TOPICS, plan.topics);
  const values = {
    plan: plan.id,
    councils,
    topics,
    status,
    stripeCustomerId: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    stripeSubscriptionId: sub.id,
    paidUntil: paidUntilFrom(sub.items.data, sub.trial_end),
    cancelling: isCancelling(sub),
    // Counted from the day the subscription started, which is when the first payment went through.
    rightToCancelUntil: cancelUntil(new Date(sub.start_date * 1000)),
    source: null,
    updatedAt: new Date(),
  };
  await db
    .insert(monitors)
    .values({ subscriberId, ...values })
    .onConflictDoUpdate({ target: monitors.subscriberId, set: values });
  const started = !sameSub && status === "active";
  // A council monitor promises same-day alerts, and the alerts job sends them only to readers who asked for them,
  // so buying one turns them on (Edau Legal, 27 December 2026). A topic watch sends its own without it.
  if (started && plan.councils > 0) await db.update(subscribers).set({ instant: true }).where(eq(subscribers.id, subscriberId));
  return { subscriberId, email: reader.email, lang: reader.lang, councils, topics, started };
}
