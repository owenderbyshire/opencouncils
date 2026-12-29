/**
 * A result taken down, or a name withheld, in a ward that an order has given another name since. Whoever types the entry
 * may have either of its ids, and each has to work in every list. Made-up council, wards and people.
 */
import { describe, expect, it, vi } from "vitest";
import type { WardRow } from "@/data/wards";
import type { WardResult } from "../../pipeline/sources/dc-results";
import type { ByElection } from "./by-elections";
import { byElectionsShown, byElectionsUnavailable, earlierShown, heldFrom, holdBack, isHeldBack, NAME_WITHHELD, namesTakenOut, numberedEntries, readHeldBack, unmatchedEntries, UNAVAILABLE } from "./held-back";
import type { EarlierResult } from "./past-results";

vi.mock("../../data/curated/next-wards", () => ({
  NEXT_MAPS: { testshire: { from: "2027-05-06", order: "", reports: [], wards: { "yr-hen-felin": { councillors: 1, was: "Old Mill" }, harbour: { councillors: 1 } } } },
  SPELT_TWICE: {},
  WARDS_OF_2021: { until: "2027-05-06", councils: {} },
}));

const DAY = "2022-05-05";
const people = [{ name: "Ann Archer", party: "Labour Party", partyId: "PP53", votes: 812, elected: true }, { name: "Bill Baker", party: "Green Party", partyId: "PP63", votes: 746, elected: false }];
const row = (ward: string) => ({ council: "testshire", ward, name: "Yr Hen Felin", seats: 1, lastVoted: DAY, candidates: people, elected: ["Labour Party"], resultSource: null, byElections: [], byElectionsUnavailable: [], unavailable: null }) as unknown as WardRow;

describe.each(["old-mill", "yr-hen-felin"])("an entry that gives the ward as %s", (id) => {
  const ward = `testshire/${id}`;

  it("takes its last result down in the wards list, and nobody else's", () => {
    for (const entry of [ward, `${ward}/${DAY}`]) {
      expect(holdBack(row("yr-hen-felin"), readHeldBack(entry))).toMatchObject({ seats: 0, candidates: [], unavailable: UNAVAILABLE });
      expect(holdBack(row("harbour"), readHeldBack(entry))).toEqual(row("harbour"));
    }
    expect(holdBack(row("yr-hen-felin"), readHeldBack(`${ward}/2027-05-06`))).toMatchObject({ seats: 1, unavailable: null });
  });

  it("withholds a name in it", () => {
    expect(holdBack(row("yr-hen-felin"), readHeldBack(`${ward}/${DAY}: Bill Baker`)).candidates.map((c) => c.name)).toEqual(["Ann Archer", NAME_WITHHELD]);
  });

  it("takes an earlier result down", () => {
    const before = [{ date: DAY, resultSource: null }] as EarlierResult[];
    expect(earlierShown(before, readHeldBack(`${ward}/${DAY}`), "testshire", "yr-hen-felin")).toEqual({ results: [], resultsUnavailable: [DAY] });
  });

  it("takes a by-election down, whichever id the list has it under", () => {
    const rows = ["old-mill", "yr-hen-felin", "harbour"].map((w) => ({ council: "testshire", ward: w, date: "2025-06-12", resultSource: null, before: null }) as unknown as ByElection);
    const list = readHeldBack(`${ward}/2025-06-12`);
    expect(byElectionsShown(rows, list).map((b) => b.ward)).toEqual(["harbour"]);
    expect(byElectionsUnavailable(rows, list)).toEqual([{ date: "2025-06-12", byElections: 2 }]);
    expect([isHeldBack(list, "testshire", "old-mill", "2025-06-12"), isHeldBack(list, "testshire", null, null)]).toEqual([true, false]);
  });

  it("has the name left out of what is stored, whichever id that is under", () => {
    const list = readHeldBack(`${ward}/${DAY}: Ann Archer`);
    for (const held of ["old-mill", "yr-hen-felin"]) expect(namesTakenOut({ ward: held, date: DAY, source: null, candidates: people } as unknown as WardResult, "testshire", list).candidates[0].name).toBe(NAME_WITHHELD);
  });

  it("is found before the site is built, whichever id the result is held under", () => {
    for (const held of ["old-mill", "yr-hen-felin"]) {
      const results = heldFrom([{ council: "testshire", ward: held, days: [DAY] }]);
      expect(unmatchedEntries(numberedEntries(`${ward}/${DAY}; ${ward}; ${ward}/2024-05-02`), results)).toEqual([3]);
    }
  });
});
