import { describe, expect, it, vi } from "vitest";
import { councilsFromMeta, paidUntilFrom, statusFromStripe } from "./stripe-status";
import { MONITOR_PLANS } from "./plans";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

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

describe("monitor started email", () => {
  it("names the councils and links to the signed page", async () => {
    process.env.EMAIL_TOKEN_SECRET = "test-secret";
    const { monitorStartedEmail } = await import("./email");
    const e = monitorStartedEmail("en", "abc", ["Kent", "Leeds <x>"]);
    expect(e.subject).toContain("OpenCouncils");
    expect(e.text).toContain("- Kent");
    expect(e.text).toMatch(/\/follow\?u=abc&t=[\w-]+#monitor/);
    expect(e.html).toContain("Leeds &#60;x&#62;");
    expect(e.html).not.toContain("<x>");
  });
});
