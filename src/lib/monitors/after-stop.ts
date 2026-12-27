import "server-only";
import { getBriefingAccount } from "@/data/briefings";
import { getMonitor } from "@/data/monitors";
import { BRIEFING_PAYMENTS } from "@/lib/briefings/stripe";
import { emailToken } from "@/lib/email/token";
import { stripeRunning } from "./access";
import { sendStillRunning } from "./plan-send";
import { STRIPE_READY } from "./stripe";

/**
 * Stopping our emails doesn't cancel a plan paid through Stripe, so nobody who does it is left paying without being told
 * (Edau Legal, 27 December 2026). From our own stop button they go to their own page, which shows the plan with its
 * Cancel button, and any briefing credits they hold. A mail program's stop button shows no page, so they get one email.
 */

/** What follows the "?" of the page the stop button leads to. The emails have stopped by now, so a failure here is only logged. */
export async function pageAfterStop(id: string): Promise<string> {
  const plain = "stopped=1";
  if (!STRIPE_READY) return plain;
  try {
    const [monitor, account] = await Promise.all([getMonitor(id), BRIEFING_PAYMENTS ? getBriefingAccount(id) : null]);
    if (!stripeRunning(monitor) && !account?.credits) return plain;
    return `u=${encodeURIComponent(id)}&t=${emailToken("manage", id)}&${plain}`;
  } catch (e) {
    console.error(`stop page: what the reader holds wasn't read: ${e instanceof Error ? e.name : "error"}`);
    return plain;
  }
}

/** For a mail program's stop button: one email when a plan is still being paid for. */
export async function tellAfterOneClick(id: string): Promise<void> {
  if (!STRIPE_READY) return;
  const monitor = await getMonitor(id);
  if (stripeRunning(monitor) && !monitor.cancelling) await sendStillRunning(monitor);
}
