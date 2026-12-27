import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("@/data/billing-notices", () => ({ sendOnce: vi.fn() }));
vi.mock("@/lib/email/send", () => ({ sendEmail: vi.fn() }));

const { justCancelled } = await import("./plan-send");

describe("a cancellation, as Stripe reports it", () => {
  it("is a change that sets either marker where neither was set", () => {
    expect(justCancelled({ cancel_at_period_end: true, cancel_at: null }, { cancel_at_period_end: false })).toBe(true);
    // Stripe's billing page in the newer billing mode sets cancel_at and leaves cancel_at_period_end false.
    expect(justCancelled({ cancel_at_period_end: false, cancel_at: 1798000000 }, { cancel_at: null })).toBe(true);
  });
  it("is not a renewal, a Keep or a change to something else", () => {
    expect(justCancelled({ cancel_at_period_end: false, cancel_at: null }, { cancel_at_period_end: true })).toBe(false);
    expect(justCancelled({ cancel_at_period_end: true, cancel_at: null }, {})).toBe(false);
    expect(justCancelled({ cancel_at_period_end: true, cancel_at: null }, undefined)).toBe(false);
  });
});
