import "server-only";
import { track } from "@vercel/analytics/server";

/**
 * Custom events on Vercel Web Analytics for a sign-up, a checkout and a payment (Owen, 7 December 2026: count
 * conversions, since most visits are scripts). Sent from the server, where the step is known to have happened, so a script
 * that only loads pages sends none. Each is a name and nothing else: never an address, a person's name or an id. Only the
 * browser name (user agent) goes with it, never the request's cookies or network address, which the library would
 * otherwise forward. Sent only by a production deployment; never throws.
 */

export type ConversionEvent = "Sign up" | "Checkout" | "Paid";

export async function sendConversion(name: ConversionEvent, userAgent: string | null): Promise<void> {
  if (process.env.VERCEL_ENV !== "production") return;
  try {
    await track(name, {}, { headers: { "user-agent": userAgent ?? "" } });
  } catch (e) {
    console.error(`conversion event ${name} not sent: ${e instanceof Error ? e.message : String(e)}`);
  }
}
