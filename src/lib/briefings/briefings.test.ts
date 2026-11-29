import { describe, expect, it, vi } from "vitest";
import { isPack, newOrderId, ORDER_ID, PACKS, underCap } from "./config";
import { briefingEmail, briefingFailedEmail, type BriefingContent } from "./content";
import { purchaseOf } from "./stripe";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

describe("briefing config", () => {
  it("prices one credit at £10 and six at £50", () => {
    expect(PACKS.one).toEqual({ credits: 1, pence: 1000 });
    expect(PACKS.six).toEqual({ credits: 6, pence: 5000 });
    expect(isPack("six")).toBe(true);
    expect(isPack("toString")).toBe(false);
    expect(isPack(6)).toBe(false);
  });

  it("makes order ids the job accepts", () => {
    for (let i = 0; i < 20; i++) expect(newOrderId()).toMatch(ORDER_ID);
    expect(ORDER_ID.test("B1234abcd")).toBe(false);
    expect(ORDER_ID.test("B1234ABCD; rm")).toBe(false);
  });

  it("stops new orders a pound short of the cap", () => {
    expect(underCap(0, 20)).toBe(true);
    expect(underCap(1900, 20)).toBe(true);
    expect(underCap(1901, 20)).toBe(false);
  });
});

describe("credit purchases", () => {
  const paid = { id: "cs_1", mode: "payment" as const, payment_status: "paid" as const, amount_total: 5000, metadata: { site: "opencouncils", kind: "briefing-credits", subscriberId: "s1", credits: "6" } };
  it("reads a paid OpenCouncils credits checkout", () => {
    expect(purchaseOf(paid, "opencouncils")).toEqual({ session: "cs_1", subscriberId: "s1", credits: 6, amountPence: 5000 });
  });
  it("ignores other sites, monitors, unpaid sessions and odd credit counts", () => {
    expect(purchaseOf({ ...paid, metadata: { ...paid.metadata, site: "opensenedd" } }, "opencouncils")).toBeNull();
    expect(purchaseOf({ ...paid, mode: "subscription" }, "opencouncils")).toBeNull();
    expect(purchaseOf({ ...paid, payment_status: "unpaid" }, "opencouncils")).toBeNull();
    expect(purchaseOf({ ...paid, metadata: { ...paid.metadata, credits: "60" } }, "opencouncils")).toBeNull();
    expect(purchaseOf({ ...paid, metadata: { ...paid.metadata, credits: "1.5" } }, "opencouncils")).toBeNull();
    expect(purchaseOf({ ...paid, metadata: { ...paid.metadata, kind: "" } }, "opencouncils")).toBeNull();
  });
});

const content: BriefingContent = {
  kind: "council",
  subject: "Cardiff Council",
  question: "What about <school> transport?",
  from: "2026-09-01",
  to: "2026-11-30",
  until: "2027-01-25",
  summary: { text: "The Cabinet agreed a new transport plan this autumn.", sources: ["r2"] },
  decided: [{ text: "Cabinet agreed the school transport policy on 12 October.", sources: ["r2", "r1"] }],
  coming: [{ text: "Full Council will set the budget in January.", sources: ["p1"] }],
  answer: [],
  sources: [
    { id: "r2", kind: "record", title: "School transport policy", url: "https://opencouncils.uk/cardiff/meetings/2", date: "2026-10-12", council: "cardiff" },
    { id: "r1", kind: "record", title: "Transport plan", url: "https://opencouncils.uk/cardiff/meetings/1", date: "2026-10-01", council: "cardiff" },
    { id: "p1", kind: "planned", title: "Planned decision: budget", url: null, date: "2027-01-20", council: "cardiff" },
  ],
};

describe("briefing email", () => {
  const e = briefingEmail(content, "B0000ABCD", "https://example.test/follow#briefings");
  it("numbers the sources in the order listed and escapes the reader's question", () => {
    expect(e.subject).toBe("Your briefing: Cardiff Council");
    expect(e.text).toContain("Cabinet agreed the school transport policy on 12 October. [1, 2]");
    expect(e.text).toContain("Full Council will set the budget in January. [3]");
    expect(e.html).toContain("What about &#60;school&#62; transport?");
    expect(e.html).not.toContain("<school>");
  });
  it("says so when the records don't answer the question", () => {
    expect(e.text).toContain("The records we hold don't answer this.");
    expect(e.text).toContain("Reference B0000ABCD");
    expect(e.html).not.toMatch(/—/);
  });
  it("tells the reader their credit is back when a briefing fails", () => {
    expect(briefingFailedEmail("Cardiff Council", "B0000ABCD", "https://example.test").text).toContain("Your credit has been returned");
  });
});
