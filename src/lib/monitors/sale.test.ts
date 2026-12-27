import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const { cancelUntil, ukDay, withinRightToCancel } = await import("./rights");
const { cancelEmail, creditEmail, refundEmail, termsText, welcomeEmail } = await import("./plan-email");
const { isCancelling } = await import("./stripe");
const { saleTermsMessages } = await import("@/i18n/messages/sale-terms");
const { SITE } = await import("@/lib/site");

describe("the 14-day right to cancel", () => {
  it("counts 14 days from the UK day of purchase", () => {
    expect(cancelUntil(new Date("2026-12-29T10:00:00Z"))).toBe("2027-01-12");
    // 23:30 UK on 31 March (British Summer Time) is still 31 March.
    expect(cancelUntil(new Date("2027-03-31T22:30:00Z"))).toBe("2027-04-14");
    // 00:30 UK on 1 April is 1 April, though it is 31 March in UTC.
    expect(cancelUntil(new Date("2027-03-31T23:30:00Z"))).toBe("2027-04-15");
  });
  it("runs to the end of its last day", () => {
    expect(withinRightToCancel("2027-01-12", new Date("2027-01-12T23:00:00Z"))).toBe(true);
    expect(withinRightToCancel("2027-01-12", new Date("2027-01-13T00:30:00Z"))).toBe(false);
    expect(withinRightToCancel(null, new Date())).toBe(false);
    expect(ukDay(new Date("2027-06-30T23:30:00Z"))).toBe("2027-07-01");
  });
});

describe("a plan set to stop", () => {
  it("is read from either of Stripe's markers", () => {
    expect(isCancelling({ cancel_at_period_end: true, cancel_at: null })).toBe(true);
    expect(isCancelling({ cancel_at_period_end: false, cancel_at: 1798000000 })).toBe(true);
    expect(isCancelling({ cancel_at_period_end: false, cancel_at: null })).toBe(false);
  });
});

describe("the welcome email", () => {
  const e = welcomeEmail("en", {
    plan: "five",
    covers: ["Kent", "Leeds"],
    pricePence: 5000,
    paidAt: new Date("2026-12-29T10:00:00Z"),
    manage: "https://opencouncils.com/follow?u=abc&t=x#monitor",
  });
  it("says what was bought, the price, how to stop and the right to cancel", () => {
    expect(e.text).toContain("up to five councils: Kent, Leeds");
    expect(e.text).toContain("You paid £50 today, and we'll charge £50 every month until you cancel.");
    expect(e.text).toContain("The least you'll pay is £50.");
    expect(e.text).toContain("press Cancel plan on your page: https://opencouncils.com/follow?u=abc&t=x#monitor");
    expect(e.text).toContain("About every six months");
    expect(e.text).toContain("cancel by 12 January 2027");
    expect(e.text).toContain("company number 08107845");
  });
  it("carries the full terms of sale, not only a link", () => {
    expect(e.text).toContain(termsText("en", "monitors"));
    expect(e.text).toContain("If OpenCouncils moves to another company");
    expect(e.text).toContain("https://opencouncils.com/follow/terms#monitors");
    expect(e.html).toContain("Kent, Leeds");
    expect(e.html).not.toMatch(/\{\w+\}/);
    expect(e.text).not.toMatch(/\{\w+\}/);
  });
});

describe("the credits email", () => {
  it("has Legal's words with the count, price and last day, and the briefing terms below", () => {
    const one = creditEmail("en", { credits: 1, amountPence: 1000, paidAt: new Date("2026-12-29T10:00:00Z"), manage: "https://x/#briefings" });
    expect(one.text).toContain("You've bought 1 OpenCouncils briefing credit for £10.");
    expect(one.text).toContain("You can cancel until the end of 12 January 2027");
    expect(one.text).toContain(termsText("en", "briefings"));
    const six = creditEmail("en", { credits: 6, amountPence: 5000, paidAt: new Date("2026-12-29T10:00:00Z"), manage: "https://x/#briefings" });
    expect(six.text).toContain("You've bought 6 OpenCouncils briefing credits for £50.");
    expect(six.text).not.toMatch(/\{\w+\}/);
  });
});

describe("the cancel and refund emails", () => {
  it("say when the plan ends and that nothing more is charged", () => {
    const c = cancelEmail("en", { plan: "topic", endsOn: "2027-01-29", manage: "https://x" });
    expect(c.subject).toBe("You've cancelled your OpenCouncils plan. It ends on 29 January 2027");
    expect(c.text).toContain("cancel your topic watch");
    expect(c.text).toContain("We won't charge you again.");
    const r = refundEmail("en", { plan: "one", endedOn: "2027-01-02", amount: "£25", refundBy: "2027-01-16" });
    expect(r.text).toContain("We'll refund £25 to the card you used by 16 January 2027.");
  });
});

describe("the terms of sale", () => {
  const t = saleTermsMessages.en;
  it("name the seller and give the cancellation form in both parts", () => {
    for (const part of [t.monitors, t.briefings]) {
      const all = part.flatMap((s) => s.p).join("\n");
      expect(all).toContain("Datblygu Cyf, which runs OpenCouncils. It is registered in England and Wales, number 08107845");
      expect(all).toContain("You can use this form, but you don't have to.");
      expect(part.map((s) => s.h)).toContain("If OpenCouncils moves to another company");
    }
  });
  it("refund in full within 14 days, and part months never after", () => {
    const all = t.monitors.flatMap((s) => s.p).join("\n");
    expect(all).toContain("we'll refund everything you paid for that period within 14 days");
    expect(all).toContain("We don't refund part of a month, except as set out below.");
  });
  it("show the plan's own price in the facts box and the tick box", () => {
    expect(t.factsMonth[0]).toBe("We'll charge {price} today, then {price} every month until you cancel.");
    expect(t.tickMonth).toContain("I understand I'll have to pay {price} today and every month until I cancel.");
  });
});

describe("Legal's changes of 27 December 2026", () => {
  const t = saleTermsMessages.en;
  const all = (part: typeof t.monitors) => part.flatMap((s) => s.p).join("\n");
  it("charges each month in advance, not at the start of a calendar month", () => {
    expect(all(t.monitors)).toContain("You pay for each month in advance, by card through Stripe.");
    expect(all(t.monitors)).not.toContain("start of each month");
  });
  it("points both parts to the privacy notice", () => {
    for (const part of [t.monitors, t.briefings]) {
      const info = part.find((s) => s.h === "Your information");
      expect(info?.p).toEqual([`Our privacy notice explains how we use your information: ${SITE.url}/privacy`]);
    }
  });
  it("says briefing orders can pause and credits keep", () => {
    expect(all(t.briefings)).toContain("We sometimes pause new orders until the 1st of the next month. Your credits keep.");
  });
});
