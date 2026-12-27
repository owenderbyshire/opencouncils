import "server-only";
import { eq } from "drizzle-orm";
import type Stripe from "stripe";
import { sendOnce } from "@/data/billing-notices";
import type { MonitorRow } from "@/data/monitors";
import { getDb } from "@/db";
import { subscribers } from "@/db/schema";
import type { Locale } from "@/i18n/config";
import { monitorMessages } from "@/i18n/messages/monitors";
import { LIVE_COUNCILS, councilShort } from "@/lib/councils";
import { sendEmail } from "@/lib/email/send";
import { topicName } from "@/lib/topics";
import { manageLink } from "./email";
import { cancelEmail, creditEmail, stillRunningEmail, welcomeEmail, type PlainEmail } from "./plan-email";
import { monitorPlan } from "./plans";
import { ukDay } from "./rights";
import { stripe } from "./stripe";
import type { Synced } from "./sync";

/**
 * Sends the emails in plan-email.ts, each once (`sendOnce`). A failed send throws, so the webhook answers with an error
 * and Stripe delivers the event again (it retries for up to three days). Logged by Stripe's ids alone, never the address.
 */

const localeOf = (meta: Record<string, string> | null | undefined): Locale => (meta?.lang === "cy" ? "cy" : "en");

async function once(key: string, to: string, e: PlainEmail, ref: string): Promise<void> {
  const r = await sendOnce(key, async () => {
    const sent = await sendEmail({ to, ...e });
    if (!sent.ok) console.error(`plans: email for ${ref} failed`);
    return sent.ok;
  });
  if (r !== "sent" && r !== "already") throw new Error(`plans: ${key} not sent (${r})`);
}

function names(locale: Locale, synced: Synced): string[] {
  return [
    ...synced.councils.map((id) => {
      const c = LIVE_COUNCILS.find((x) => x.id === id);
      return c ? councilShort(locale, c) : id;
    }),
    ...synced.topics.map((slug) => monitorMessages[locale].topicAcross.replace("{topic}", topicName(locale, slug))),
  ];
}

/** After a paid checkout for a monitor or topic watch: what it covers, the price, how to stop, the right to cancel, the terms. */
export async function sendWelcome(sub: Stripe.Subscription, synced: Synced): Promise<void> {
  const plan = monitorPlan(sub.metadata?.plan);
  if (!plan || sub.status !== "active") return;
  const locale = localeOf(sub.metadata);
  const e = welcomeEmail(locale, {
    plan: plan.id,
    covers: names(locale, synced),
    pricePence: sub.items.data[0]?.price.unit_amount ?? plan.pricePence,
    // The subscription is created when the first payment goes through.
    paidAt: new Date(sub.start_date * 1000),
    manage: manageLink(synced.subscriberId),
  });
  await once(`welcome:${sub.id}`, synced.email, e, sub.id);
}

/** Whether this change to a subscription is someone cancelling it (from our button or Stripe's billing page). */
export function justCancelled(
  sub: Pick<Stripe.Subscription, "cancel_at_period_end" | "cancel_at">,
  before: Partial<Pick<Stripe.Subscription, "cancel_at_period_end" | "cancel_at">> | undefined,
): boolean {
  if (!before) return false;
  const now = Boolean(sub.cancel_at_period_end) || sub.cancel_at != null;
  const was =
    ("cancel_at_period_end" in before ? Boolean(before.cancel_at_period_end) : Boolean(sub.cancel_at_period_end)) ||
    ("cancel_at" in before ? before.cancel_at != null : sub.cancel_at != null);
  return now && !was;
}

/** Within minutes of a cancellation, once per change (`eventId`), so cancelling again after keeping sends again. */
export async function sendCancelled(sub: Stripe.Subscription, synced: Synced, eventId: string): Promise<void> {
  const end = sub.cancel_at ?? Math.max(0, ...sub.items.data.map((i) => i.current_period_end ?? 0));
  if (!end) return;
  const e = cancelEmail(localeOf(sub.metadata), { plan: sub.metadata?.plan ?? "one", endsOn: ukDay(new Date(end * 1000)), manage: manageLink(synced.subscriberId) });
  await once(`cancel:${eventId}`, synced.email, e, sub.id);
}

/** To someone whose mail program stopped our emails: their plan runs on. Once a day at most, however often the button is pressed. */
export async function sendStillRunning(monitor: MonitorRow & { stripeSubscriptionId: string }): Promise<void> {
  const [reader] = await getDb().select({ email: subscribers.email }).from(subscribers).where(eq(subscribers.id, monitor.subscriberId));
  if (!reader) return;
  const e = stillRunningEmail("en", { plan: monitor.plan, manage: manageLink(monitor.subscriberId) });
  await once(`stopped:${monitor.stripeSubscriptionId}:${ukDay(new Date())}`, reader.email, e, monitor.stripeSubscriptionId);
}

/** When the buyer paid: the charge's time, not when Stripe's page opened, which can be the day before. */
async function paidAt(s: Stripe.Checkout.Session): Promise<Date> {
  const pi = typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id;
  if (pi) {
    const intent = await stripe().paymentIntents.retrieve(pi, { expand: ["latest_charge"] });
    const charge = intent.latest_charge;
    if (charge && typeof charge !== "string") return new Date(charge.created * 1000);
  }
  return new Date();
}

/** The purchase email for briefing credits, with the full terms below it, sent once per Checkout to the address Stripe was given. */
export async function sendCreditEmail(s: Stripe.Checkout.Session, p: { subscriberId: string; credits: number; amountPence: number }): Promise<void> {
  const to = s.customer_details?.email ?? s.customer_email;
  if (!to) throw new Error(`plans: no address for ${s.id}`);
  const e = creditEmail(localeOf(s.metadata), {
    credits: p.credits,
    amountPence: p.amountPence,
    paidAt: await paidAt(s),
    manage: manageLink(p.subscriberId).replace(/#monitor$/, "#briefings"),
  });
  await once(`credit-email:${s.id}`, to, e, s.id);
}
