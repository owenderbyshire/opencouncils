import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";
import { EDAU_UK_WEEK_SIGNUP } from "../src/lib/edau-uk";

/*
 * The payment and billing buttons (council monitors, topic watch, briefings) are plain forms that post to this site,
 * and the site answers with a redirect to Stripe's own page: Checkout to pay, the customer portal to change a card,
 * see invoices or cancel. A browser follows a form's redirect only to a host the Content-Security-Policy's
 * form-action names. A host left out fails silently: the button does nothing and the page shows no error.
 */

/** The hosts the policy lets a form post or be redirected to, as next.config.ts sends them on every page. */
async function formAction(): Promise<string[]> {
  const rules = await nextConfig.headers!();
  const sent = rules.filter((r) => r.source === "/:path*").flatMap((r) => r.headers);
  const policy = sent.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
  const directive = policy
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.startsWith("form-action "));
  return directive ? directive.split(/\s+/).slice(1) : [];
}

const source = (file: string) => readFileSync(path.resolve(import.meta.dirname, "..", file), "utf8");

describe("the payment forms and the content security policy", () => {
  it("lets the payment buttons' answers reach Stripe's checkout", async () => {
    // The checkout routes answer with the Checkout Session's address, which Stripe serves from checkout.stripe.com.
    expect(source("src/app/api/monitor/checkout/route.ts")).toContain("NextResponse.redirect(s.url!, 303)");
    expect(source("src/app/api/briefing/checkout/route.ts")).toContain("NextResponse.redirect(s.url!, 303)");
    expect(await formAction()).toContain("https://checkout.stripe.com");
  });

  it("lets the billing button's answer reach Stripe's customer portal", async () => {
    // The route answers with the portal session's address, which Stripe serves from billing.stripe.com.
    expect(source("src/app/api/monitor/billing/route.ts")).toContain("NextResponse.redirect(portal.url, 303)");
    expect(await formAction()).toContain("https://billing.stripe.com");
  });

  it("lets the footer's Monday email form post to Edau UK", async () => {
    expect(source("src/components/edau-uk-band.tsx")).toContain("action={EDAU_UK_WEEK_SIGNUP}");
    expect(EDAU_UK_WEEK_SIGNUP).toBe("https://edau.uk/api/week-email/subscribe");
    expect(await formAction()).toContain("https://edau.uk");
  });

  it("lets forms reach this site, those two Stripe pages and Edau UK, and nowhere else", async () => {
    expect(await formAction()).toEqual(["'self'", "https://checkout.stripe.com", "https://billing.stripe.com", "https://edau.uk"]);
  });
});
