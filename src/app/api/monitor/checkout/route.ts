import { NextResponse } from "next/server";
import { recordStep, requestSource, sourceMetadata } from "@/data/acquisition";
import { afterResponse } from "@/lib/after-response";
import { sendConversion } from "@/lib/conversion-events";
import { getMonitor } from "@/data/monitors";
import { getDb } from "@/db";
import { subscribers } from "@/db/schema";
import { eq } from "drizzle-orm";
import { monitorLive } from "@/lib/monitors/access";
import { monitorPlan } from "@/lib/monitors/plans";
import { MONITOR_PAYMENTS, planPaymentMethods, stripe } from "@/lib/monitors/stripe";
import { NEW_SALES_OFF } from "@/lib/sales";
import { STRIPE_SITE } from "@/lib/monitors/sync";
import { TOPICS } from "@/lib/topics";
import { saleTermsMessages } from "@/i18n/messages/sale-terms";
import { formatMoney } from "@/i18n/format";
import { monitorForm } from "../form";

/**
 * Starts a Stripe Checkout for a council monitor (£25 a month for one
 * council, £50 for up to five; src/lib/monitors/plans.ts). Inline prices, so
 * nothing needs setting up in Stripe beyond the key and the webhook. Only
 * while MONITORS_PAID=1 and Stripe is set up.
 */
export async function POST(req: Request) {
  const { form, locale, reader, back, councils } = await monitorForm(req);
  // A plan is sold only through the card-only setting: never with a wallet button that skips Subscribe.
  const methods = planPaymentMethods();
  if (!MONITOR_PAYMENTS || NEW_SALES_OFF || !methods) return back("payments");
  if (!reader) return back();
  const plan = monitorPlan(form.get("plan"));
  if (!plan) return back("councils");
  if (form.get("terms") !== "yes") return back("terms");
  const topic = String(form.get("topic") ?? "");
  const topics = plan.topics && TOPICS.some((t) => t.slug === topic) ? [topic] : [];
  if (plan.topics ? !topics.length : !councils.length || councils.length > plan.councils) return back(plan.topics ? "topic" : "councils");
  const held = await getMonitor(reader.id);
  if (held && monitorLive(held, new Date())) return back("held");

  const [row] = await getDb().select({ email: subscribers.email }).from(subscribers).where(eq(subscribers.id, reader.id));
  if (!row) return back();
  const source = await requestSource();
  const ua = req.headers.get("user-agent");
  const meta = { ...sourceMetadata(source), site: STRIPE_SITE, lang: locale, subscriberId: reader.id, plan: plan.id, councils: plan.topics ? "" : councils.join(","), topics: topics.join(",") };
  const page = back().headers.get("location")!.replace(/#monitor$/, "");
  const line = saleTermsMessages[locale].stripeMonth.replace("{price}", formatMoney(locale, plan.pricePence / 100, plan.pricePence % 100 === 0 ? 0 : 2));
  const s = await stripe().checkout.sessions.create({
    mode: "subscription",
    ...methods,
    customer_email: row.email,
    client_reference_id: reader.id,
    metadata: meta,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "gbp",
          unit_amount: plan.pricePence,
          recurring: { interval: "month" },
          product_data: {
            name: plan.id === "one" ? "OpenCouncils monitor: one council" : plan.id === "five" ? "OpenCouncils monitor: up to five councils" : "OpenCouncils topic watch: one subject, every council we read",
          },
        },
      },
    ],
    subscription_data: { metadata: meta },
    submit_type: "subscribe",
    // In pounds, as the page says. No code box, so the facts box, the line and the welcome email always show the price paid.
    adaptive_pricing: { enabled: false },
    custom_text: { submit: { message: line } },
    locale: locale === "cy" ? "auto" : "en-GB",
    success_url: `${page}&monitor=started#monitor`,
    cancel_url: `${page}&monitor=stopped#monitor`,
  });
  afterResponse(async () => {
    if (await recordStep("checkout", "monitor", s.id, source)) await sendConversion("Checkout", source, ua);
  });
  return NextResponse.redirect(s.url!, 303);
}
