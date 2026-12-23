import { describe, expect, it } from "vitest";
import { councilGuide, type GuideApp } from "./planning-guide";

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
