import { monitorMessages } from "@/i18n/messages/monitors";
import { LIVE_COUNCILS, councilShort } from "@/lib/councils";
import { topicName } from "@/lib/topics";
import { canSend, sendEmail } from "@/lib/email/send";
import { monitorStartedEmail } from "@/lib/monitors/email";
import { stripe } from "@/lib/monitors/stripe";
import { STRIPE_SITE, syncSubscription, type Synced } from "@/lib/monitors/sync";
import { getDb } from "@/db";
import { briefingCredits } from "@/db/schema";
import { purchaseOf } from "@/lib/briefings/stripe";

/**
 * Stripe webhook for council monitors and briefing credits. Set the endpoint
 * in Stripe to /api/stripe/webhook with the events checkout.session.completed,
 * customer.subscription.updated and customer.subscription.deleted, and put its
 * signing secret in STRIPE_WEBHOOK_SECRET. Events for anything that isn't
 * OpenCouncils' (metadata site "opencouncils") are ignored.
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
  let synced: Synced | null = null;
  if (event.type === "checkout.session.completed") {
    const s = event.data.object;
    const bought = purchaseOf(s, STRIPE_SITE);
    if (bought) {
      // The session is unique in the ledger, so a repeated event adds nothing.
      await getDb()
        .insert(briefingCredits)
        .values({ subscriberId: bought.subscriberId, delta: bought.credits, reason: "purchase", stripeSession: bought.session, amountPence: bought.amountPence })
        .onConflictDoNothing();
    }
    if (s.mode === "subscription" && s.subscription)
      synced = await syncSubscription(await stripe().subscriptions.retrieve(typeof s.subscription === "string" ? s.subscription : s.subscription.id));
  } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    synced = await syncSubscription(event.data.object);
  }
  if (synced?.started && canSend()) {
    const locale = synced.lang === "cy" ? "cy" : "en";
    const names = [
      ...synced.councils.map((id) => {
        const c = LIVE_COUNCILS.find((x) => x.id === id);
        return c ? councilShort(locale, c) : id;
      }),
      ...synced.topics.map((slug) => monitorMessages[locale].topicAcross.replace("{topic}", topicName(locale, slug))),
    ];
    const sent = await sendEmail({ to: synced.email, ...monitorStartedEmail(locale, synced.subscriberId, names) });
    // No address in the log: the subscriber id is enough to look into it.
    if (!sent.ok) console.error(`monitor started email for ${synced.subscriberId}: ${sent.error}`);
  }
  return Response.json({ received: true });
}
