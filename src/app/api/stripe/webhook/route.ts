import { stripe } from "@/lib/monitors/stripe";
import { STRIPE_SITE, syncSubscription, type Synced } from "@/lib/monitors/sync";
import { justCancelled, sendCancelled, sendCreditEmail, sendWelcome } from "@/lib/monitors/plan-send";
import { getDb } from "@/db";
import { briefingCredits } from "@/db/schema";
import { purchaseOf } from "@/lib/briefings/stripe";
import { recordStep, sourceOfMetadata } from "@/data/acquisition";
import { sendConversion } from "@/lib/conversion-events";

/**
 * Stripe webhook for council monitors and briefing credits. Set the endpoint
 * in Stripe to /api/stripe/webhook with the events checkout.session.completed,
 * customer.subscription.updated and customer.subscription.deleted, and put its
 * signing secret in STRIPE_WEBHOOK_SECRET. Events for anything that isn't
 * OpenCouncils' (metadata site "opencouncils") are ignored.
 *
 * The emails the law asks for (after buying, after cancelling) are sent once each. If one can't be sent, the webhook
 * answers with an error and Stripe delivers the event again; everything else it does is safe to repeat.
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const sig = req.headers.get("stripe-signature");
  if (!secret || !sig || !process.env.STRIPE_SECRET_KEY) return new Response("Not configured", { status: 400 });
  const body = await req.text();
  let event;
  try {
    event = stripe().webhooks.constructEvent(body, sig, secret);
  } catch {
    return new Response("Bad signature", { status: 400 });
  }
  try {
    if (event.type === "checkout.session.completed") {
      const s = event.data.object;
      const bought = purchaseOf(s, STRIPE_SITE);
      if (bought) {
        // The session is unique in the ledger, so a repeated event adds nothing.
        await getDb()
          .insert(briefingCredits)
          .values({ subscriberId: bought.subscriberId, delta: bought.credits, reason: "purchase", stripeSession: bought.session, amountPence: bought.amountPence })
          .onConflictDoNothing();
        await sendCreditEmail(s, bought);
      }
      if (s.mode === "subscription" && s.subscription) {
        const sub = await stripe().subscriptions.retrieve(typeof s.subscription === "string" ? s.subscription : s.subscription.id);
        const synced: Synced | null = await syncSubscription(sub);
        if (synced) await sendWelcome(sub, synced);
      }
      // Where the buyer first came from (the `src` the Checkout carried). One row per session, so Stripe's retries add nothing.
      const product = bought ? "briefings" : s.mode === "subscription" && s.metadata?.site === STRIPE_SITE ? "monitor" : null;
      if (product && s.payment_status !== "unpaid") {
        const source = sourceOfMetadata(s.metadata);
        if (await recordStep("paid", product, s.id, source)) await sendConversion("Paid", source, null);
      }
    } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      const sub = event.data.object;
      const synced = await syncSubscription(sub);
      if (synced && event.type === "customer.subscription.updated" && justCancelled(sub, event.data.previous_attributes))
        await sendCancelled(sub, synced, event.id);
    }
  } catch (e) {
    // Stripe's ids only, never an address. Stripe tries again.
    console.error(`stripe webhook ${event.id} (${event.type}) failed: ${e instanceof Error ? e.message : String(e)}`);
    return new Response("Not done, try again", { status: 500 });
  }
  return Response.json({ received: true });
}
