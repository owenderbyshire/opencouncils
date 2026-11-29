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
