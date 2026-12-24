import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { WardResult } from "../sources/dc-results";
import { ordinaryDays, parseArchive } from "../sources/results-archive";
import { councilPastResults, countsFrom, partyNames } from "./past-results";

const archive = parseArchive(readFileSync(new URL("../fixtures/results-archive/dcleapil-sample.csv", import.meta.url), "utf8"));
const next = (start: string | null, wards: string[], newWards: string[] = []) => ({
  wards: wards.map((ward) => ({ ward }) as WardResult),
  newWards,
  boundaries: start ? { start, end: null, title: "", legislation: null } : null,
});

describe("results before 2022", () => {
  const adur = ordinaryDays(archive, ["adur"], null);

  it("keeps the wards voting next, party by party, since their map began", () => {
    const held = councilPastResults(adur, next("2010-05-06", ["churchill", "somewhere-new"], ["widewater"]), "t");
    expect(Object.keys(held.wards)).toEqual(["churchill", "widewater"]);
    expect(held.wards.churchill.map((r) => r.date)).toEqual(["2012-05-03", "2010-05-06"]);
    expect(held.wards.churchill[0].parties.reduce((n, p) => n + p.elected, 0)).toBe(1);
    // Widewater's result in 2012 names one winner of two.
    expect(held.wards.widewater.map((r) => r.date)).toEqual(["2010-05-06"]);
    expect(JSON.stringify(held)).not.toContain("Candidate");
  });

  it("gives the council's seats on every election day, whatever the map, but not one with a winner missing", () => {
    expect(councilPastResults(adur, next("2010-05-06", ["churchill"]), "t").elections.map((e) => [e.date, e.seats])).toEqual([["2010-05-06", 5], ["2006-05-04", 2]]);
  });

  it("gives no ward's results without knowing when its map began", () => {
    expect(councilPastResults(adur, next(null, ["churchill"]), "t").wards).toEqual({});
    expect(councilPastResults(adur, null, "t").wards).toEqual({});
  });

  it("matches a ward that Democracy Club names with its small words", () => {
    const amberValley = ordinaryDays(archive, ["amber-valley"], null);
    expect(councilPastResults(amberValley, next("2003-05-01", ["heage-and-ambergate"]), "t").wards["heage-and-ambergate"]).toHaveLength(2);
  });

  it("knows each party by the name in the newest results held", () => {
    const party = (partyId: string, name: string) => ({ partyId, party: name });
    const held = { wards: [{ candidates: [party("PP1", "New Name")] } as WardResult], earlier: { a: [{ parties: [party("PP1", "Old Name"), party("PP2", "Gone Since")] }] } } as unknown as Parameters<typeof partyNames>[0][number];
    expect([...partyNames([held, { wards: [] }])]).toEqual([["PP1", "New Name"], ["PP2", "Gone Since"]]);
  });

  it("counts a new council's results from the year before it began", () => {
    expect(countsFrom("2019-04-01")).toBe("2018-04-01");
    expect(countsFrom(null)).toBeNull();
  });
});
