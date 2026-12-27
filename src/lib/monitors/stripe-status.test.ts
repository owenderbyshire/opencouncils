import { describe, expect, it, vi } from "vitest";
import { councilsFromMeta, paidUntilFrom, statusFromStripe } from "./stripe-status";
import { MONITOR_PLANS } from "./plans";
import { planPaymentMethods } from "./stripe";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("server-only", () => ({}));

describe("stripe status", () => {
  it("maps Stripe's statuses onto a monitor's", () => {
    expect(statusFromStripe("active")).toBe("active");
    expect(statusFromStripe("trialing")).toBe("active");
    expect(statusFromStripe("past_due")).toBe("past_due");
    expect(statusFromStripe("unpaid")).toBe("past_due");
    expect(statusFromStripe("canceled")).toBe("cancelled");
    expect(statusFromStripe("incomplete")).toBe("cancelled");
  });

  it("takes the latest period end, or none", () => {
    expect(paidUntilFrom([{ current_period_end: 1_800_000_000 }, { current_period_end: 1_700_000_000 }])?.toISOString()).toBe(
      new Date(1_800_000_000_000).toISOString(),
    );
    expect(paidUntilFrom([])).toBeNull();
  });

  it("keeps only known councils from metadata, within the plan", () => {
    const known = new Set(["kent", "leeds", "york"]);
    expect(councilsFromMeta("kent, leeds,nowhere,kent", known, 5)).toEqual(["kent", "leeds"]);
    expect(councilsFromMeta("kent,leeds", known, 1)).toEqual(["kent"]);
    expect(councilsFromMeta(undefined, known, 5)).toEqual([]);
  });
});

describe("plans", () => {
  it("are the prices Owen agreed", () => {
    expect(MONITOR_PLANS.one).toMatchObject({ councils: 1, pricePence: 2500 });
    expect(MONITOR_PLANS.five).toMatchObject({ councils: 5, pricePence: 5000 });
    expect(MONITOR_PLANS.topic).toMatchObject({ councils: 0, topics: 1 });
  });
});

describe("manage link", () => {
  it("links to the signed page", async () => {
    process.env.EMAIL_TOKEN_SECRET = "test-secret";
    const { manageLink } = await import("./email");
    expect(manageLink("abc")).toMatch(/\/follow\?u=abc&t=[\w-]+#monitor/);
  });
});

describe("card-only plans (Legal, 27 December 2026)", () => {
  it("asks for the card-only setting and hides Link", () => {
    expect(planPaymentMethods("pmc_test")).toEqual({ payment_method_configuration: "pmc_test", wallet_options: { link: { display: "never" } } });
  });
  it("sells no plan without the setting", () => {
    expect(planPaymentMethods("")).toBeNull();
  });
});
