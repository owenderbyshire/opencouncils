import { describe, expect, it } from "vitest";
import { councilGuide, fitToShow, wardName, type GuideApp } from "./planning-guide";

const app = (n: number, x: Partial<GuideApp>): GuideApp => ({ reference: `PA/${n}`, description: "Single storey rear extension to the house", type: "Full", state: "Permitted", start: "2026-07-01", decided: "2026-08-20", decision: "Approve", ward: null, address: null, url: null, ...x });

describe("a register that leaves out decision dates", () => {
  const apps = [...Array(12)].map((_, i) => app(i, { decided: null })).concat(app(20, { state: "Rejected", decision: "Refuse", decided: null }));
  const g = councilGuide(apps, { "PA/20": { reasons: ["It would harm the character of the street scene."] } }, "2026-12-23");
  it("still counts and shows its refusals", () => {
    expect(g.homes).toMatchObject({ refused: 1, read: 1 });
    expect(g.homeRefusals[0].on).toBeUndefined();
  });
  it("gives no typical time", () => expect(g.themes.extension).toMatchObject({ approved: 12, refused: 1, speedBase: 0, median: null }));
});

it("counts \"Not Lawful\" as a refusal even where an old record says permitted", () => {
  expect(councilGuide([app(1, { decision: "Not Lawful" })], {}, "2026-12-23").homes.refused).toBe(1);
});

it("tidies ward names and a pointer left at the start of a reason", () => {
  expect(["Hallam Fields (Historical)", "Whitegate/Whitegate", "Coedpoeth/Coed-poeth", "Abbey Ward", null].map(wardName)).toEqual(["Hallam Fields", "Whitegate", "Coedpoeth/Coed-poeth", "Abbey", ""]);
  const g = councilGuide([app(1, { state: "Rejected", decision: "Refuse" })], { "PA/1": { reasons: ["are set out in Part 3 below. Part 3: Reason(s) for Refusal Planning permission granted consent for less."] } }, "2026-12-23");
  expect(g.homeRefusals[0].r).toEqual(["Planning permission granted consent for less."]);
});

describe("councils read from UK PlanIt", () => {
  it("shows their refusals without a reason, and says it has none", () => {
    const g = councilGuide([app(1, { state: "Rejected", decision: "Refuse" }), app(2, {}), app(3, { state: "Undecided", decided: null, decision: null })], null, "2026-12-23");
    expect(g).toMatchObject({ why: false, homes: { refused: 1, read: 0 }, themes: { extension: { received: 3, approved: 1, refused: 1, waiting: 1 } } });
    expect(g.homeRefusals).toMatchObject([{ ref: "PA/1", k: [], r: [] }]);
  });
  // Figures held on 23 December 2026.
  it("lets in only whole and current records", () => {
    const fit = (received: number, outcome: number, official: number | null, checked: number | null = null) => fitToShow({ received, outcome, official, checked });
    expect(fit(371, 302, null)).toBe("yes"); // Highland
    expect(fit(107, 67, 69)).toBe("yes"); // Bridgend, slow but rising with age
    expect(fit(671, 27, null)).toBe("out of date"); // Edinburgh
    expect(fit(300, 149, null)).toBe("out of date"); // Glasgow
    expect(fit(300, 149, null, 120)).toBe("yes"); // the same, had PlanIt just looked at the rest
    expect(fit(59, 46, 159)).toBe("part missing"); // Cumberland
    expect(fit(12, 0, 71)).toBe("too few"); // Ceredigion
  });
});
