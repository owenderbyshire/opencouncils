import { NextResponse } from "next/server";
import { getMonitor } from "@/data/monitors";
import { MONITOR_PAYMENTS, stripe } from "@/lib/monitors/stripe";
import { monitorForm } from "../form";

/** Opens Stripe's billing page for a reader's monitor: card, invoices, cancel. */
export async function POST(req: Request) {
  const { locale, reader, back } = await monitorForm(req);
  if (!MONITOR_PAYMENTS) return back("payments");
  if (!reader) return back();
  const held = await getMonitor(reader.id);
  if (!held?.stripeCustomerId) return back();
  const portal = await stripe().billingPortal.sessions.create({
    customer: held.stripeCustomerId,
    return_url: back().headers.get("location")!,
    locale: locale === "cy" ? "auto" : "en-GB",
  });
  return NextResponse.redirect(portal.url, 303);
}
