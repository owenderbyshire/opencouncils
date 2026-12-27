import { describe, expect, it } from "vitest";
import { chargedAgain, monitorLive, monitoredCouncils, PAST_DUE_GRACE_DAYS } from "./access";
import { summaryOrder } from "../../../pipeline/jobs/summaries";

const now = new Date("2026-12-01T12:00:00Z");
const later = "2026-12-20T00:00:00.000Z";
const earlier = "2026-11-20T00:00:00.000Z";

describe("monitorLive", () => {
  it("is off by default", async () => {
    const { MONITORS_PAID } = await import("./access");
    expect(MONITORS_PAID).toBe(process.env.MONITORS_PAID === "1");
  });

  it("counts an active or granted monitor until it ends", () => {
    expect(monitorLive({ plan: "one", status: "active", councils: ["kent"], paidUntil: later }, now)).toBe(true);
    expect(monitorLive({ plan: "one", status: "active", councils: ["kent"], paidUntil: earlier }, now)).toBe(false);
    expect(monitorLive({ plan: "five", status: "granted", councils: [], paidUntil: null }, now)).toBe(true);
  });

  it("keeps a cancelled monitor to the end of its paid period, never without an end", () => {
    expect(monitorLive({ plan: "one", status: "cancelled", councils: [], paidUntil: later }, now)).toBe(true);
    expect(monitorLive({ plan: "one", status: "cancelled", councils: [], paidUntil: null }, now)).toBe(false);
  });

  it("gives a failed renewal a short grace", () => {
    const justLapsed = new Date(now.getTime() - 86_400_000).toISOString();
    const longLapsed = new Date(now.getTime() - (PAST_DUE_GRACE_DAYS + 1) * 86_400_000).toISOString();
    expect(monitorLive({ plan: "one", status: "past_due", councils: [], paidUntil: justLapsed }, now)).toBe(true);
    expect(monitorLive({ plan: "one", status: "past_due", councils: [], paidUntil: longLapsed }, now)).toBe(false);
  });

  it("refuses unknown plans and statuses", () => {
    expect(monitorLive({ plan: "gold", status: "active", councils: [], paidUntil: null }, now)).toBe(false);
    expect(monitorLive({ plan: "one", status: "paused", councils: [], paidUntil: null }, now)).toBe(false);
  });
});

describe("chargedAgain", () => {
  const paid = { status: "active", stripeSubscriptionId: "sub_1", cancelling: false };
  it("holds for a plan paid through Stripe that nobody has cancelled", () => {
    expect(chargedAgain(paid)).toBe(true);
    expect(chargedAgain({ ...paid, status: "past_due" })).toBe(true);
  });
  it("does not for one that is ending or has ended, or that comes with an Edau UK plan", () => {
    for (const m of [null, { ...paid, cancelling: true }, { ...paid, status: "cancelled" }, { ...paid, status: "granted" }, { ...paid, status: "granted", stripeSubscriptionId: null }])
      expect(chargedAgain(m)).toBe(false);
  });
});

describe("monitoredCouncils", () => {
  it("cuts the list to the plan's limit and drops repeats", () => {
    expect(monitoredCouncils({ plan: "one", status: "active", councils: ["kent", "kent", "leeds"], paidUntil: null }, now)).toEqual(["kent"]);
    expect(
      monitoredCouncils({ plan: "five", status: "active", councils: ["a", "b", "a", "c", "d", "e", "f"], paidUntil: null }, now),
    ).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("is empty for a monitor that has lapsed", () => {
    expect(monitoredCouncils({ plan: "five", status: "active", councils: ["kent"], paidUntil: earlier }, now)).toEqual([]);
  });
});

describe("summaryOrder", () => {
  it("puts monitored councils first, then the fewest summaries", () => {
    const councils = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
    const held = new Map([["a", 1], ["b", 50], ["c", 5], ["d", 0]]);
    expect(summaryOrder(councils, held, new Set()).map((c) => c.id)).toEqual(["d", "a", "c", "b"]);
    expect(summaryOrder(councils, held, new Set(["b"])).map((c) => c.id)).toEqual(["b", "d", "a", "c"]);
  });
});

describe("what the sign-up says of same-day alerts", async () => {
  const { alertsNeedMonitor } = await import("./access");
  it("offers them free until monitors are on sale or the pipeline has begun to hold them back", () => {
    expect(alertsNeedMonitor(false, false, true)).toBe(false);
    expect(alertsNeedMonitor(true, false, false)).toBe(false);
    expect(alertsNeedMonitor(true, true, false)).toBe(true);
    expect(alertsNeedMonitor(true, false, true)).toBe(true);
  });
});

describe("early same-day alerts", async () => {
  const { earlyAlertsUntil, earlyAlertsFree } = await import("./access");
  it("runs three calendar months", () => {
    expect(earlyAlertsUntil(new Date("2027-01-15T09:00:00Z")).toISOString()).toBe("2027-04-15T09:00:00.000Z");
    expect(earlyAlertsUntil(new Date("2026-11-30T09:00:00Z")).toISOString()).toBe("2027-02-28T09:00:00.000Z");
  });
  it("covers only listed readers, until the end date", () => {
    const early = { from: "2027-01-15T09:00:00.000Z", until: "2027-04-15T09:00:00.000Z", ids: ["a"] };
    expect(earlyAlertsFree(early, "a", new Date("2027-03-01T00:00:00Z"))).toBe(true);
    expect(earlyAlertsFree(early, "b", new Date("2027-03-01T00:00:00Z"))).toBe(false);
    expect(earlyAlertsFree(early, "a", new Date("2027-04-16T00:00:00Z"))).toBe(false);
    expect(earlyAlertsFree(null, "a", new Date("2027-03-01T00:00:00Z"))).toBe(false);
  });
});

describe("topic watch", async () => {
  const { watchedTopics, monitoredCouncils } = await import("./access");
  it("follows one subject and no councils", () => {
    const m = { plan: "topic", status: "active", councils: ["kent"], topics: ["housing", "schools"], paidUntil: null };
    expect(watchedTopics(m, now)).toEqual(["housing"]);
    expect(monitoredCouncils(m, now)).toEqual([]);
  });
  it("gives council plans no topics", () => {
    expect(watchedTopics({ plan: "five", status: "active", councils: [], topics: ["housing"], paidUntil: null }, now)).toEqual([]);
  });
});
