import { describe, expect, it } from "vitest";
import { edauPlansIncluded, emailKey, parseMembers, planChanges, planFor, signList, verifyList, type Member } from "./edau-members";

const secret = "s".repeat(40);
const today = "2026-12-15";
const now = new Date("2026-12-15T10:00:00Z");
const limits = { one: 1, five: 5 };
const member = (email: string, tier: Member["tier"] = "personal", until = "2027-01-20"): Member => ({ k: emailKey(secret, email), tier, until });
const reader = (id: string, email: string, councils: string[] = ["leeds", "york"], status = "active") => ({ id, email, status, councils });

describe("Edau UK members on OpenCouncils", () => {
  it("matches the hash Edau makes (same recipe as Edau's src/lib/open-members.ts)", () => {
    expect(emailKey(secret, " Someone@Example.org ")).toBe(emailKey(secret, "someone@example.org"));
    expect(emailKey(secret, "a@b.c")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("checks the signature and its time", () => {
    const body = JSON.stringify({ members: [] });
    const time = String(Math.floor(now.getTime() / 1000));
    const sig = signList(secret, time, body);
    expect(verifyList(secret, time, body, sig, now.getTime())).toBe(true);
    expect(verifyList(secret, time, body + " ", sig, now.getTime())).toBe(false);
    expect(verifyList(secret, time, body, sig, now.getTime() + 11 * 60_000)).toBe(false);
    expect(verifyList("t".repeat(40), time, body, sig, now.getTime())).toBe(false);
  });

  it("refuses a malformed list", () => {
    expect(parseMembers("nope")).toBeNull();
    expect(parseMembers(JSON.stringify({ members: [{ k: "x", tier: "personal", until: "2027-01-01" }] }))).toBeNull();
    expect(parseMembers(JSON.stringify({ members: [member("a@b.c")] }))).toHaveLength(1);
  });

  it("gives Personal one council and Team or Organisation five", () => {
    expect(planFor("personal")).toBe("one");
    expect(planFor("team")).toBe("five");
    expect(planFor("organisation")).toBe("five");
  });

  it("grants confirmed readers who match, starting on the councils they follow", () => {
    const { grants, ends } = planChanges(
      secret,
      [member("a@b.c"), member("t@b.c", "team"), member("p@b.c")],
      [reader("r1", "a@b.c"), reader("r2", "T@b.c"), reader("r3", "p@b.c", ["leeds"], "pending"), reader("r4", "nobody@b.c")],
      [],
      today,
      now,
      limits,
    );
    expect(grants).toEqual([
      { subscriberId: "r1", plan: "one", councils: ["leeds"], until: "2027-01-20" },
      { subscriberId: "r2", plan: "five", councils: ["leeds", "york"], until: "2027-01-20" },
    ]);
    expect(ends).toEqual([]);
  });

  it("never touches a running monitor from Stripe or a hand grant", () => {
    const { grants } = planChanges(
      secret,
      [member("a@b.c"), member("h@b.c")],
      [reader("r1", "a@b.c"), reader("r2", "h@b.c")],
      [
        { subscriberId: "r1", source: null, status: "active", paidUntil: "2027-01-01T00:00:00Z" },
        { subscriberId: "r2", source: null, status: "granted", paidUntil: null },
      ],
      today,
      now,
      limits,
    );
    expect(grants).toEqual([]);
  });

  it("grants over a monitor that has run out, and ends Edau monitors whose member left", () => {
    const { grants, ends } = planChanges(
      secret,
      [member("a@b.c"), member("old@b.c", "personal", "2026-12-14")],
      [reader("r1", "a@b.c"), reader("r2", "old@b.c"), reader("r3", "gone@b.c")],
      [
        { subscriberId: "r1", source: null, status: "cancelled", paidUntil: "2026-12-01T00:00:00Z" },
        { subscriberId: "r2", source: "edau", status: "granted", paidUntil: "2026-12-20T00:00:00Z" },
        { subscriberId: "r3", source: "edau", status: "granted", paidUntil: "2027-01-01T00:00:00Z" },
        { subscriberId: "r9", source: "edau", status: "cancelled", paidUntil: "2026-12-01T00:00:00Z" },
      ],
      today,
      now,
      limits,
    );
    expect(grants.map((g) => g.subscriberId)).toEqual(["r1"]);
    expect(ends).toEqual(["r2", "r3"]);
  });

  it("is off unless monitors, the list and its secret are all on", () => {
    const on = { MONITORS_PAID: "1", EDAU_MEMBERS: "1", EDAU_MEMBERS_SECRET: secret };
    expect(edauPlansIncluded(on)).toBe(true);
    expect(edauPlansIncluded({ ...on, MONITORS_PAID: undefined })).toBe(false);
    expect(edauPlansIncluded({ ...on, EDAU_MEMBERS: "0" })).toBe(false);
    expect(edauPlansIncluded({ ...on, EDAU_MEMBERS_SECRET: "short" })).toBe(false);
  });
});
