import { describe, expect, it } from "vitest";
import { CURRENT_COUNCILS } from "../../data/curated/councils";
import { councilCensus } from "./council-census";

const figures = (owned: number) => ({ owned });
const held = {
  councils: { W06000002: { name: "Gwynedd", figures: figures(63.9) }, E08000039: { name: "Sheffield", figures: figures(57.6) }, S12000033: { name: "S12000033", figures: figures(56) } },
  nations: { E92000001: { name: "England", figures: figures(61.3) }, W92000004: { name: "Wales", figures: figures(66.4) }, S92000003: { name: "Scotland", figures: figures(62.6) } },
};

describe("what the census says about each council", () => {
  const rows = councilCensus(CURRENT_COUNCILS, held);
  const row = (id: string) => rows.find((r) => r.council === id);

  it("gives a council's shares beside its nation's, with the day of its census", () => {
    expect(row("gwynedd")).toEqual({ council: "gwynedd", councilName: "Gwynedd Council", nation: "Wales", gss: "W06000002", censusDay: "2021-03-21", census: { owned: 63.9 }, nationCensus: { owned: 66.4 } });
    expect(row("aberdeen-city")).toMatchObject({ censusDay: "2022-03-20", census: { owned: 56 }, nationCensus: { owned: 62.6 } });
  });

  it("matches a council whose code has changed by its name and type", () => {
    expect(CURRENT_COUNCILS.find((c) => c.id === "sheffield")!.gss).not.toBe("E08000039");
    expect(row("sheffield")).toMatchObject({ gss: "E08000039", census: { owned: 57.6 } });
  });

  it("gives nothing where nothing is held, for a county, or in Northern Ireland", () => {
    expect(rows.map((r) => r.council).sort()).toEqual(["aberdeen-city", "gwynedd", "sheffield"]);
    const all = Object.fromEntries(CURRENT_COUNCILS.map((c) => [c.gss ?? c.id, { name: c.short, figures: figures(1) }]));
    const given = new Set(councilCensus(CURRENT_COUNCILS, { ...held, councils: all }).map((r) => r.council));
    for (const c of CURRENT_COUNCILS) expect(given.has(c.id), c.id).toBe(c.nation !== "Northern Ireland" && c.kind !== "county");
  });
});
