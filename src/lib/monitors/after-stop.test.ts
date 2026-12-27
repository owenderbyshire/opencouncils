import { beforeEach, describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ monitor: null as Record<string, unknown> | null, credits: 0, broken: false }));
const mails = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("@/data/monitors", () => ({
  getMonitor: async () => {
    if (held.broken) throw new Error("Failed query: someone@example.test");
    return held.monitor;
  },
}));
vi.mock("@/data/briefings", () => ({ getBriefingAccount: async () => ({ credits: held.credits, spentPence: 0, orders: [] }) }));
vi.mock("./plan-send", () => ({ sendStillRunning: mails.send }));
for (const k of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "EMAIL_TOKEN_SECRET"]) process.env[k] = "made-up";
process.env.BRIEFINGS_PAID = "1";

const { pageAfterStop, tellAfterOneClick } = await import("./after-stop");
const { emailToken } = await import("@/lib/email/token");
const { stillRunningEmail } = await import("./plan-email");

const plan = { subscriberId: "r1", plan: "one", status: "active", stripeSubscriptionId: "sub_1", cancelling: false };
const own = `u=r1&t=${emailToken("manage", "r1")}&stopped=1`;

beforeEach(() => {
  Object.assign(held, { monitor: null, credits: 0, broken: false });
  mails.send.mockReset();
});

describe("after our own stop button", () => {
  it("goes to the plain page for someone who has bought nothing, or whose plan has ended", async () => {
    expect(await pageAfterStop("r1")).toBe("stopped=1");
    held.monitor = { ...plan, status: "cancelled" };
    expect(await pageAfterStop("r1")).toBe("stopped=1");
    held.monitor = { ...plan, status: "granted", stripeSubscriptionId: null };
    expect(await pageAfterStop("r1")).toBe("stopped=1");
  });
  it("goes to their own page for someone still paying, or with credits to use", async () => {
    held.monitor = plan;
    expect(await pageAfterStop("r1")).toBe(own);
    held.monitor = { ...plan, status: "past_due" };
    expect(await pageAfterStop("r1")).toBe(own);
    held.monitor = null;
    held.credits = 2;
    expect(await pageAfterStop("r1")).toBe(own);
  });
  it("still says the emails have stopped when the rest can't be read, and logs no address", async () => {
    held.broken = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await pageAfterStop("r1")).toBe("stopped=1");
    expect(JSON.stringify(log.mock.calls)).not.toContain("example.test");
    log.mockRestore();
  });
});

describe("after a mail program's stop button", () => {
  it("writes only to someone whose plan will be charged again", async () => {
    await tellAfterOneClick("r1");
    held.monitor = { ...plan, cancelling: true };
    await tellAfterOneClick("r1");
    expect(mails.send).not.toHaveBeenCalled();
    held.monitor = plan;
    await tellAfterOneClick("r1");
    expect(mails.send).toHaveBeenCalledOnce();
  });
  it("says which plan and how to cancel it", () => {
    const e = stillRunningEmail("en", { plan: "topic", manage: "https://www.opencouncils.com/follow?u=r1#monitor" });
    expect(e.subject).toBe("Your OpenCouncils topic watch is still running");
    expect(e.text).toContain("That doesn't cancel your topic watch: it is still running and being paid for. To cancel it, use this link: https://www.opencouncils.com/follow?u=r1#monitor");
    expect(`${e.text}${e.html}`).not.toMatch(/\{\w+\}/);
  });
});
