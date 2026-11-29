import type Stripe from "stripe";
import { BRIEFINGS_PAID } from "./config";

/** Credits can be bought: the switch is on and Stripe is set up (key and webhook secret in Vercel). */
export const BRIEFING_PAYMENTS = BRIEFINGS_PAID && Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);

/** Metadata `kind` on a briefing credits Checkout, beside `site`. */
export const CREDITS_KIND = "briefing-credits";

/** Reads a paid Checkout session as a purchase of briefing credits, or null if it isn't one. */
export function purchaseOf(s: Pick<Stripe.Checkout.Session, "id" | "mode" | "payment_status" | "metadata" | "amount_total">, site: string) {
  const m = s.metadata ?? {};
  const credits = Number(m.credits ?? 0);
  if (s.mode !== "payment" || s.payment_status !== "paid" || m.site !== site || m.kind !== CREDITS_KIND || !m.subscriberId) return null;
  if (!Number.isInteger(credits) || credits < 1 || credits > 6) return null;
  return { session: s.id, subscriberId: m.subscriberId, credits, amountPence: s.amount_total ?? 0 };
}
