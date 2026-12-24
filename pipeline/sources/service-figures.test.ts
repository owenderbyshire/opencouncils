import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CURRENT_COUNCILS } from "../../data/curated/councils";
import { WELSH_POPULATION, WELSH_SPENDING, WELSH_SPENDING_LINES } from "../../data/curated/service-figures";
import { addTables, forEvery, latestFigure, readTable, shareOf, STATSWALES_AREAS, WALES, welshArea, yearBefore, type Values } from "./service-figures";
import { csvRecords, type CsvRecord } from "./statswales";

// StatsWales's own replies, cut to two years (24 December 2026).
const real = (name: string) => csvRecords(readFileSync(new URL(`../fixtures/statswales/${name}.csv`, import.meta.url), "utf8"));
const values = (rows: CsvRecord[], table: Parameters<typeof readTable>[1]): Values => {
  const r = readTable(rows, table);
  if (!r.ok) throw new Error(r.error);
  return r.values;
};
const welsh = CURRENT_COUNCILS.filter((c) => c.nation === "Wales").map((c) => c.id).sort();
const population = values(real("population"), WELSH_POPULATION);

describe("the areas in StatsWales's tables", () => {
  it("knows all 22 councils by both sets of codes, and gives nothing for a region or a police force", () => {
    expect(welsh).toHaveLength(22);
    expect(Object.values(STATSWALES_AREAS).sort()).toEqual(welsh);
    // This table has both codes on every row, so one set can be checked against the other.
    const rows = real("child-assessments");
    expect(new Set(rows.map((r) => r["Local Authority_reference"])).size).toBe(23);
    for (const r of rows) expect(welshArea(r["Local Authority_reference"]), r["Local Authority"]).toBe(welshArea(r["Area Code_reference"]));
    expect(["596", "600", "W92000004"].map((c) => welshArea(c))).toEqual([WALES, WALES, WALES]);
    expect(["801", "W15000004", "K02000001", ""].map((c) => welshArea(c))).toEqual([null, null, null, null]);
  });
});

describe("reading a table", () => {
  const table = { area: "Local Authority", period: "Year" };
  const row = (area: string, year: string, value: string): CsvRecord => ({ "Data values": value, "Local Authority_reference": area, Year_reference: year });

  it("refuses one that has changed shape, and one with a breakdown in it", () => {
    expect(readTable([], table)).toEqual({ ok: false, error: "no rows" });
    expect(readTable([{ "Data values": "1", Area_reference: "552", Year_reference: "202425" }], table)).toEqual({ ok: false, error: 'no column "Local Authority_reference"' });
    expect(readTable([row("552", "202425", "10"), row("552", "202425", "4")], table)).toEqual({ ok: false, error: "two rows for cardiff in 202425" });
  });

  it("takes the 22 councils together as Wales in the accounts, not the total with the police in it", () => {
    const lines = real("spending-planning").filter((r) => r.Service_reference === "25");
    expect(readTable(lines, { ...WELSH_SPENDING, wales: undefined })).toEqual({ ok: false, error: "two rows for wales in 202526" });
    expect(values(lines, WELSH_SPENDING).get(WALES)?.get("202526")).toBeCloseTo(4196.737, 2);
  });

  it("treats a cell with words in it as a gap, never as nothing", () => {
    expect(values([row("552", "202425", "Not available"), row("512", "202425", "0"), row("514", "202425", "")], table)).toEqual(new Map([["anglesey", new Map([["202425", 0]])]]));
  });
});

describe("working figures out", () => {
  it("gives the share of children's assessments finished in time", () => {
    const rows = real("child-assessments");
    const [some, all] = ["1011", "411"].map((code) => values(rows.filter((r) => r["Data description_reference"] === code), { area: "Local Authority", period: "Year" }));
    const f = latestFigure(shareOf(some, all), "year")!;
    expect([f.period, f.before]).toEqual(["202425", "202324"]);
    expect(f.wales[0]).toBeCloseTo((100 * 41164) / 48596, 6);
    expect(f.councils.cardiff[0]).toBeCloseTo((100 * 2161) / 2980, 6);
    expect(Object.keys(f.councils)).toEqual(welsh);
    // No assessments at all is no share, not nothing in time.
    expect(shareOf(new Map([["cardiff", new Map([["202425", 0]])]]), new Map([["cardiff", new Map([["202425", 0]])]]))).toEqual(new Map());
  });

  it("adds up the lines of a service and shares them among the people living there", () => {
    const rows = real("spending-planning");
    const lines = WELSH_SPENDING_LINES.find((l) => l.key === "spend-planning")!.lines.map((code) => values(rows.filter((r) => r.Service_reference === code), WELSH_SPENDING));
    const f = latestFigure(forEvery(1000, addTables(lines), population), "year")!;
    // £172,687 + £235,270 + £1,505,545, over the 381,516 people estimated in mid-2025.
    expect(f.councils.cardiff[0]).toBeCloseTo(1_913_501 / 381_516, 4);
    expect([f.period, f.before]).toEqual(["202526", null]);
    // A line that is missing for one council leaves that council out rather than coming up short.
    const short = addTables([lines[0], new Map([...lines[1]].filter(([area]) => area !== "cardiff"))]);
    expect([short.has("cardiff"), short.has("newport")]).toEqual([false, true]);
  });

  it("uses the population for the year, or the latest before it", () => {
    const count = new Map([["cardiff", new Map([["20240930", 382_028], ["20260930", 381_516]])]]);
    expect([...forEvery(10_000, count, population).get("cardiff")!.values()]).toEqual([10_000, 10_000]);
    expect(forEvery(10_000, new Map([["cardiff", new Map([["20230930", 5]])]]), population)).toEqual(new Map());
  });
});

describe("the latest period", () => {
  const every = (period: string, councils = welsh): Values => new Map([WALES, ...councils].map((a) => [a, new Map([["202324", 1], [period, 2]])]));

  it("shows a gap for a council with no figure, never its older one", () => {
    const v = every("202425");
    v.get("powys")!.delete("202425");
    const f = latestFigure(v, "year")!;
    expect(f.period).toBe("202425");
    expect(f.councils.powys).toEqual([null, 1]);
    expect(f.councils.cardiff).toEqual([2, 1]);
  });

  it("waits until most councils are in", () => {
    const v = every("202425", welsh.slice(0, 14));
    for (const id of welsh.slice(14)) v.set(id, new Map([["202324", 1]]));
    expect(latestFigure(v, "year")!.period).toBe("202324");
    expect(latestFigure(new Map(), "year")).toBeNull();
  });

  it("looks one year back and no further", () => {
    expect(yearBefore("2025/26", "school-year")).toBe("2024/25");
    expect(yearBefore("202425", "year")).toBe("202324");
    expect(yearBefore("200001", "year")).toBe("199900");
    expect(yearBefore("20260930", "day")).toBe("20250930");
    // Attendance was not collected for three school years: 2022/23 has nothing to be set beside.
    const v: Values = new Map([WALES, ...welsh].map((a) => [a, new Map([["2018/19", 94], ["2022/23", 88]])]));
    expect(latestFigure(v, "school-year")).toMatchObject({ period: "2022/23", before: null, wales: [88, null] });
  });
});
