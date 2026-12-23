import { describe, expect, it } from "vitest";
import { councilGuide, type GuideApp } from "@/lib/planning-guide";

describe("what the planning guide is given", () => {
  const app = (n: number, description: string, more: Partial<GuideApp> = {}): GuideApp => ({ reference: `EX/${n}/26`, description, type: null, state: "Rejected", start: "2026-07-01", decided: "2026-08-20", decision: "Refused", ward: "Example Ward", address: `${n} Example Lane`, url: `https://example.org/${n}`, ...more });
  const g = councilGuide(
    [app(1, "Two storey rear extension"), app(2, "Erection of 12 dwellings"), app(3, "Side extension"), app(4, "Listed building consent for work inside", { type: "Heritage" }), app(5, "Erection of 3 dwellings")],
    Object.fromEntries([1, 2, 3, 4].map((n) => [`EX/${n}/26`, { reasons: ["The proposal would harm the appearance of the street, beside 47 Example Lane."] }])),
    "2026-12-15",
    new Set(["EX/3/26"]),
  );
  it("shows a home project with its address, its record and the council's words as written", () => {
    expect(g.homeRefusals).toEqual([
      { t: "extension", d: "Two storey rear extension", a: "1 Example Lane", ref: "EX/1/26", on: "2026-08-20", w: "Example", u: "https://example.org/1", k: ["character"], l: [], r: ["The proposal would harm the appearance of the street, beside 47 Example Lane."] },
    ]);
  });
  it("lists other refusals that have a reason", () => {
    expect(g.refusals.map((r) => r.ref)).toEqual(["EX/2/26", "EX/4/26"]);
  });
  it("leaves out a record taken off at someone's request, and still counts it", () => {
    expect(g.homes).toMatchObject({ refused: 2, read: 2 });
    expect(g.others).toMatchObject({ refused: 3, read: 2 });
  });
});
