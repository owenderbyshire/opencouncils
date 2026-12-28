import "server-only";
import Stripe from "stripe";
import { MONITORS_PAID } from "./access";

let client: Stripe | null = null;

/** The Stripe client. Test or live mode follows the key (sk_test_… or sk_live_…). */
export function stripe(): Stripe {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is not set");
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY);
  return client;
}

/** Monitors can be bought: the switch is on and Stripe is set up (key and webhook secret in Vercel). */
export const MONITOR_PAYMENTS = MONITORS_PAID && Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);

/**
 * Cancelling, keeping and the billing page work whenever Stripe is set up, for anyone holding a plan paid through
 * Stripe, whatever their email status and whether or not sales are on (Edau Legal, 27 December 2026): nobody may be
 * left paying with no way to stop.
 */
export const STRIPE_READY = Boolean(process.env.STRIPE_SECRET_KEY);

/**
 * Stripe's billing page setting that lets a buyer cancel at the end of the period paid for, with no plan switching and
 * no pausing ("OpenSenedd plans and Edau Personal"). Named on every billing page we open, because Stripe's default
 * setting allows switching to another product. Not secret; STRIPE_PORTAL_CONFIG overrides it.
 */
export const PORTAL_CONFIG = process.env.STRIPE_PORTAL_CONFIG || "bpc_1UrCfABYdfJUdJjjLAG2awzD";

/**
 * Stripe's payment method setting for monthly plans: cards typed in, with Apple Pay, Google Pay and Link off, so the
 * last step is always Stripe's Subscribe button beside our line (Legal, 27 December 2026: from 1 January a plan sold
 * to a person must end there, and a wallet button skips it). Shared with OpenSenedd's plans; no other checkout uses
 * it. Not secret; STRIPE_PLAN_PAYMENT_CONFIG overrides it. ("Plans: card only" in Stripe). Empty means no plan is sold.
 */
export const PLAN_PAYMENT_CONFIG = process.env.STRIPE_PLAN_PAYMENT_CONFIG || "pmc_1UrNWXBYdfJUdJjjYJtXQB5D";

/** What a monthly plan's Checkout asks Stripe for: the card-only setting, and Link hidden on this page too. */
export function planPaymentMethods(config = PLAN_PAYMENT_CONFIG) {
  if (!config) return null;
  return { payment_method_configuration: config, wallet_options: { link: { display: "never" as const } } };
}

/** Whether a subscription is set to stop: our button sets cancel_at_period_end, Stripe's billing page may set cancel_at. */
export function isCancelling(sub: { cancel_at_period_end?: boolean | null; cancel_at?: number | null }): boolean {
  return Boolean(sub.cancel_at_period_end) || sub.cancel_at != null;
}
