import { NextResponse } from "next/server";
import { recordStep, requestSource, sourceMetadata } from "@/data/acquisition";
import { afterResponse } from "@/lib/after-response";
import { sendConversion } from "@/lib/conversion-events";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { subscribers } from "@/db/schema";
import { isPack, PACKS } from "@/lib/briefings/config";
import { BRIEFING_PAYMENTS, CREDITS_KIND } from "@/lib/briefings/stripe";
import { NEW_SALES_OFF } from "@/lib/sales";
import { stripe } from "@/lib/monitors/stripe";
import { STRIPE_SITE } from "@/lib/monitors/sync";
import { monitorForm } from "../../monitor/form";

/**
 * Starts a Stripe Checkout for briefing credits: one for £10 or six for £50
 * (src/lib/briefings/config.ts). A one-off payment with an inline price; the
 * webhook adds the credits. Only while BRIEFINGS_PAID=1 and Stripe is set up.
 */
export async function POST(req: Request) {
  const { form, locale, reader, back } = await monitorForm(req, "briefing");
  if (!BRIEFING_PAYMENTS || NEW_SALES_OFF) return back("payments");
  if (!reader) return back();
  const pack = form.get("pack");
  if (!isPack(pack)) return back("pack");
  if (form.get("terms") !== "yes") return back("terms");
  const [row] = await getDb().select({ email: subscribers.email }).from(subscribers).where(eq(subscribers.id, reader.id));
  if (!row) return back();
  const { credits, pence } = PACKS[pack];
  const source = await requestSource();
  const ua = req.headers.get("user-agent");
  const meta = { site: STRIPE_SITE, lang: locale, kind: CREDITS_KIND, subscriberId: reader.id, credits: String(credits), ...sourceMetadata(source) };
  const page = back().headers.get("location")!.replace(/#briefings$/, "");
  const s = await stripe().checkout.sessions.create({
    mode: "payment",
    allowed_payment_method_types: ["card"],
    submit_type: "pay",
    // In pounds, as the page says.
    adaptive_pricing: { enabled: false },
    customer_email: row.email,
    client_reference_id: reader.id,
    metadata: meta,
    payment_intent_data: { metadata: meta },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "gbp",
          unit_amount: pence,
          product_data: { name: credits === 1 ? "OpenCouncils briefing: one credit" : `OpenCouncils briefings: ${credits} credits` },
        },
      },
    ],
    locale: locale === "cy" ? "auto" : "en-GB",
    success_url: `${page}&briefing=bought#briefings`,
    cancel_url: `${page}&briefing=stopped#briefings`,
  });
  afterResponse(async () => {
    if (await recordStep("checkout", "briefings", s.id, source)) await sendConversion("Checkout", source, ua);
  });
  return NextResponse.redirect(s.url!, 303);
}
