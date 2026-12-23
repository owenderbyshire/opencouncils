import { describe, expect, it } from "vitest";
import { councilGuide, type GuideApp } from "@/lib/planning-guide";
import { aboutAHome, mayShow, REMOVED, withoutAddresses } from "@/lib/planning-privacy";

describe("planning guide privacy", () => {
  it("takes streets, house numbers and house names out of the council's words", () => {
    for (const [from, to] of [
      ["proximity to 47 Example Lane, coupled with", `proximity to ${REMOVED}, coupled with`],
      ["listed buildings at 30 High Street and 31 and 33 High Street.", `listed buildings at ${REMOVED}.`],
      ["the occupiers of 12 Westfield contrary to", `the occupiers of ${REMOVED} contrary to`],
      ["harm the living conditions of occupiers of 47. This is", `harm the living conditions of occupiers of ${REMOVED}. This is`],
      ["the garden of Example House, would erode", `the garden of ${REMOVED}, would erode`],
      ["on land at AB12 3CD for", `on land at ${REMOVED} for`],
      ["development along this part of Example Hill. The", `development along this part of ${REMOVED}. The`],
      ["adjacent to Example Hill Road, result", `adjacent to ${REMOVED}, result`],
    ])
      expect(withoutAddresses(from)).toBe(to);
  });
  it("leaves policies, conditions, dates and sizes alone", () => {
    for (const t of [
      "contrary to Policy DM9 of the Epping Forest District Local Plan 2011-2033 and Policies HE4 and HE5 of the National Planning Policy Framework (2026)",
      "Details reserved by Condition 7 Contaminated Land, and Condition 25 Biodiversity Net Gain",
      "Class A, Part 1, Schedule 2 of the Town and Country Planning (General Permitted Development) (England) Order 2015",
      "Erection of 9 dwellings with 18 parking spaces, received on 26 June 2026, within 400 metres of the boundary",
      "Section 72(1) and Section 66(1) of the Listed Buildings and Conservation Areas Act 1990",
      "Replacement Single Dwelling House in the Metropolitan Green Belt",
    ])
      expect(withoutAddresses(t)).toBe(t);
  });
  it("never shows a record about health, family, faith or a named person", () => {
    expect(mayShow("Glazed link for disability access")).toBe(false);
    expect(mayShow("Stationing of a caravan for a Gypsy family")).toBe(false);
    expect(mayShow("Extension for Mr Example")).toBe(false);
    expect(mayShow("Two-storey rear extension")).toBe(true);
  });
  it("knows a condition or amendment about a home", () => {
    expect(aboutAHome("Details of materials for a single storey rear extension")).toBe(true);
    expect(aboutAHome("Erection of 24 flats")).toBe(false);
  });
});

describe("what the planning guide is given", () => {
  const app = (reference: string, description: string, more: Partial<GuideApp> = {}): GuideApp => ({ reference, description, type: null, state: "Rejected", start: "2026-07-01", decided: "2026-08-20", decision: "Refused", ward: "Example Ward", url: `https://example.org/${reference}`, ...more });
  const g = councilGuide(
    [app("EX/1/26", "Two storey rear extension"), app("EX/2/26", "Erection of 12 dwellings"), app("EX/3/26", "Rear extension for disabled access"), app("EX/4/26", "Details of materials for a garage at EX/9/25", { type: "Conditions" }), app("EX/5/26", "Listed building consent for new windows inside", { type: "Heritage" }), app("EX/6/26", "Erection of 3 dwellings")],
    Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`EX/${n}/26`, { reasons: ["The proposal would harm the appearance of the street, beside 47 Example Lane."] }])),
    "2026-12-15",
  );
  it("shows a home project with nothing that leads back to it", () => {
    expect(g.homeRefusals).toEqual([{ t: "extension", d: "Two storey rear extension", month: "2026-08", k: ["character"], l: [], r: [`The proposal would harm the appearance of the street, beside ${REMOVED}.`] }]);
  });
  it("lists schemes with their record, and leaves out homes, listed buildings and refusals with no reason", () => {
    expect(g.refusals.map((r) => r.ref)).toEqual(["EX/2/26"]);
    expect(g.refusals[0]).toMatchObject({ on: "2026-08-20", w: "Example", u: "https://example.org/EX/2/26" });
  });
  it("still counts what it does not show", () => {
    expect(g.homes).toMatchObject({ refused: 2, read: 2 });
    expect(g.others).toMatchObject({ refused: 4, read: 3 });
  });
});
