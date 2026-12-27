import { NextResponse } from "next/server";
import { getMonitor } from "@/data/monitors";
import { PORTAL_CONFIG, STRIPE_READY, stripe } from "@/lib/monitors/stripe";
import { monitorForm } from "../form";

/**
 * Opens Stripe's billing page for a monitor paid through Stripe: card, invoices, cancel at the end of the month. Works for
 * anyone holding one, whatever their email status, and whether or not sales are on. Names the billing page setting that
 * allows no plan switching (PORTAL_CONFIG).
 */
export async function POST(req: Request) {
  const { locale, holder, back } = await monitorForm(req);
  if (!STRIPE_READY || !holder) return back();
  const held = await getMonitor(holder.id);
  if (!held?.stripeCustomerId) return back();
  const portal = await stripe().billingPortal.sessions.create({
    customer: held.stripeCustomerId,
    configuration: PORTAL_CONFIG,
    return_url: back().headers.get("location")!,
    locale: locale === "cy" ? "auto" : "en-GB",
  });
  return NextResponse.redirect(portal.url, 303);
}
