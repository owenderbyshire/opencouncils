import { describe, expect, it } from "vitest";
import type { WardRow } from "@/data/wards";
import { readHeldBack, holdBack, UNAVAILABLE } from "./held-back";
import { byParty, factsByWard } from "./ward-facts";

// Made-up places and people.
const stood = (name: string, party: string, votes: number | null, elected = false) => ({ name, party, partyId: "x", votes, elected });
const row = (over: Partial<WardRow> = {}): WardRow => ({
  council: "testshire", councilName: "Testshire", ward: "mill-hill", name: "Mill Hill", gss: null, seats: 1, lastVoted: "2026-05-07", uncontested: false,
  boundariesChanged: false, ballotListed: true, turnout: 41, electorate: 5000, turnoutWithheld: null, elected: ["Labour Party"],
  candidates: [stood("Alex Example", "Labour Party", 900, true), stood("Sam Sample", "Green Party", 700)],
  voting: "most-votes", votesFrom: null, decidingStage: null, resultSource: "https://testshire.example/result", byElections: [], census: {}, censusBestFit: false,
  censusWard: null, unavailable: null, byElectionsUnavailable: [], seatsNext: null, areaNext: null, formerWards: [], ...over,
});
const none = { names: {}, own: {}, newer: {}, council: {} };
const facts = (results: WardRow[], over: Partial<Parameters<typeof factsByWard>[0]> = {}) =>
  factsByWard({ council: "testshire", wards: ["Mill Hill"], results, mapFrom: null, today: "2026-12-27", census: none, ...over }).millhill;

describe("a party's votes", () => {
  it("go together, whatever name a national party stood under", () => {
    expect(byParty([stood("A", "Labour Party", 10, true), stood("B", "Labour and Co-operative Party", 8), stood("C", "Mill Hill First", 9)])).toEqual([
      { party: "Labour Party", partyId: "lab", stood: 2, votes: 18, won: 1 },
      { party: "Mill Hill First", partyId: null, stood: 1, votes: 9, won: 0 },
    ]);
  });
  it("are left out where one of its counts isn't held", () => {
    expect(byParty([stood("A", "Green Party", 10), stood("B", "Green Party", null)])[0].votes).toBeNull();
  });
});

describe("a ward's last vote", () => {
  it("names nobody who stood", () => {
    const f = facts([row({ byElections: [{ date: "2026-09-10", seats: 1, turnout: null, turnoutWithheld: null, boundariesChanged: false, elected: [], candidates: [stood("Jo Bloggs", "Reform UK", 5, true)], resultSource: null }] })]);
    expect(f.last?.parties.map((p) => p.votes)).toEqual([900, 700]);
    expect(f.since).toHaveLength(1);
    expect(JSON.stringify(f)).not.toMatch(/Alex|Sample|Bloggs/);
  });
  it("is taken down with the setting that takes results down", () => {
    const f = facts([holdBack(row(), readHeldBack("testshire/mill-hill"))]);
    expect(f).toMatchObject({ last: null, unavailable: UNAVAILABLE });
  });
  it("is left out when it was held on an earlier map than the one in force", () => {
    expect(facts([row({ lastVoted: "2022-05-05" })], { mapFrom: "2023-05-04" })).toBeUndefined();
  });
  it("stands where the new map is still to come, and the page says so", () => {
    expect(facts([row()], { mapFrom: "2027-05-06" })).toMatchObject({ last: { date: "2026-05-07" }, newMap: "2027-05-06" });
  });
  it("is left out where two wards have one name", () => {
    expect(facts([row(), row({ ward: "mill-hill-2" })])).toBeUndefined();
  });
});

describe("a ward's name", () => {
  const census = { names: { E1: "Mill Hill" }, own: { E1: { figures: { owned: 60 } } }, newer: {}, council: {} };
  const named = (...wards: string[]) => factsByWard({ council: "testshire", wards, results: [row()], mapFrom: null, today: "2026-12-27", census });
  it("finds its result and its figures however the council writes it", () => {
    for (const name of ["Ward 1 - Mill Hill", "Mill Hill (TBC)", "Mill-Hill Ward, Testham"]) expect(named(name).millhill).toMatchObject({ last: { date: "2026-05-07" }, census: { ward: { owned: 60 } } });
  });
  it("is left out where the council has two of it", () => {
    expect(named("Mill Hill (North Testham)", "Mill Hill (Testham)")).toEqual({});
  });
});

describe("the census", () => {
  const census = { names: { E1: "Mill Hill" }, own: { E1: { figures: { owned: 60 } } }, newer: {}, council: { owned: 55 } };
  it("is joined by today's ward name", () => {
    expect(facts([], { census }).census).toEqual({ ward: { owned: 60 }, council: { owned: 55 }, bestFit: false });
  });
  it("goes by the codes in the results where the list has none, as in Scotland, on the map in force", () => {
    const own = { S1: { figures: { owned: 70 } } };
    const at = (mapFrom: string | null) => facts([row({ gss: "S1" })], { mapFrom, census: { names: {}, own, newer: {}, council: {} } });
    expect(at(null).census?.ward).toEqual({ owned: 70 });
    expect(at("2027-05-06").census).toBeNull();
  });
  it("is left out where the names mostly differ", () => {
    expect(factsByWard({ council: "testshire", wards: ["Mill Hill", "Quay"], results: [], mapFrom: null, today: "2026-12-27", census })).toEqual({});
  });
});
