import "server-only";
import { track } from "@vercel/analytics/server";
import { eventProps, type FirstSource } from "./first-source";

/**
 * Custom events on Vercel Web Analytics for the steps that matter to an advert (Owen, 7 December 2026: judge ads by
 * conversions, since most visits are scripts). Sent from the server, where a sign-up, a checkout or a payment is known to
 * have happened, so a script that only loads pages sends none. Each carries the two properties the Pro plan allows: the
 * source and the campaign (`eventProps`), never an address, a name or an account id. Only the browser name (user agent)
 * goes with it: never the request's cookies or network address, which the library would otherwise forward. Sent only by
 * a production deployment; never throws.
 */

export type ConversionEvent = "Sign up" | "Checkout" | "Trial start" | "Paid";

export async function sendConversion(name: ConversionEvent, source: FirstSource | null, userAgent: string | null): Promise<void> {
  if (process.env.VERCEL_ENV !== "production") return;
  try {
    await track(name, eventProps(source), { headers: { "user-agent": userAgent ?? "" } });
  } catch (e) {
    console.error(`conversion event ${name} not sent: ${e instanceof Error ? e.message : String(e)}`);
  }
}
