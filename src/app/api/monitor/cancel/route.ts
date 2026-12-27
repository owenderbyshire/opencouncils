import { getMonitor } from "@/data/monitors";
import { STRIPE_READY, stripe } from "@/lib/monitors/stripe";
import { syncSubscription } from "@/lib/monitors/sync";
import { monitorForm } from "../form";

/**
 * Our own Cancel button (and Keep, to undo it before the plan ends) for a monitor or topic watch paid through Stripe.
 * Cancelling stops the next payment; the plan runs to the end of the month paid for. Works for anyone holding one,
 * whatever their email status and whether or not sales are on. The email confirming it goes from the webhook, which sees
 * this change and any made on Stripe's billing page alike.
 */
export async function POST(req: Request) {
  const { form, holder, back } = await monitorForm(req);
  if (!STRIPE_READY || !holder) return back();
  const held = await getMonitor(holder.id);
  const id = held?.stripeSubscriptionId;
  if (!id) return back();
  const keep = form.get("keep") === "1";
  try {
    // Keep clears both ways a stop can be set (ours, or a cancel_at date from Stripe's billing page). Stripe takes one
    // of the two fields per request, so a second call clears cancel_at when it is still set.
    let sub = await stripe().subscriptions.update(id, { cancel_at_period_end: !keep });
    if (keep && sub.cancel_at != null) sub = await stripe().subscriptions.update(id, { cancel_at: "" });
    await syncSubscription(sub);
  } catch (e) {
    // Stripe's ids only, never the address.
    console.error(`monitor: cancel or keep on ${id} failed: ${e instanceof Error ? e.message : String(e)}`);
    return back("cancelError");
  }
  return back(keep ? "kept" : "cancelled");
}
