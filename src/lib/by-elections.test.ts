import { describe, expect, it } from "vitest";
import type { Candidate, WardByElectionsState, WardResult } from "../../pipeline/sources/dc-results";
import { byElectionCoverage, byElectionList, BY_ELECTIONS_FROM, type CouncilHeld } from "./by-elections";

const person = (n: number, party: string, votes: number | null, elected = false): Candidate => ({ id: n, name: `Candidate ${n}`, party, partyId: `PP${party.length}`, votes, elected }) as unknown as Candidate;
const vote = (ward: string, date: string, candidates: Candidate[], more: Partial<WardResult> = {}): WardResult => ({ ward, name: ward.toUpperCase(), date, ballot: `local.x.${ward}.by.${date}`, seats: 1, turnout: 30, electorate: 6000, spoilt: null, source: "https://www.example.gov.uk/result", candidates, ...more });
const state = (days: WardByElectionsState["days"], more: Partial<WardByElectionsState> = {}): WardByElectionsState => ({ readAt: "2026-12-24T15:08:35.000Z", left: 3, days, ...more });
const at = (council: string, w: WardResult) => ({ council, ...w });
const register = new Map([
  ["bolton", { name: "Bolton", nation: "England" }],
  ["camden", { name: "Camden", nation: "England" }],
  ["fife", { name: "Fife", nation: "Scotland" }],
]);
const held = (wards: WardResult[], more: Partial<CouncilHeld> = {}): CouncilHeld => ({ wards, newWards: [], boundaries: { start: "2023-05-04" } as CouncilHeld["boundaries"], ...more });

const won = vote("hulton", "2026-07-02", [person(1, "Reform UK", 900, true), person(2, "Labour Party", 700), person(3, "Independent", 60), person(4, "Independent", 40)]);
const last = vote("hulton", "2026-05-07", [person(5, "Labour Party", 1200, true), person(6, "Reform UK", 1100)]);

describe("the list of every by-election", () => {
  it("sets a by-election beside the ward's last ordinary result, party by party and without names", () => {
    const [b] = byElectionList(state({ "2026-07-02": { listed: 1, results: [at("bolton", won)] } }), new Map([["bolton", held([last])]]), register);
    expect(b).toMatchObject({ date: "2026-07-02", council: "bolton", councilName: "Bolton", nation: "England", ward: "hulton", name: "HULTON", seats: 1, voting: "most-votes", votesNext: true, boundariesChanged: false, turnout: 30 });
    expect(b.parties.map((p) => [p.party, p.stood, p.elected, p.votes, p.topVotes])).toEqual([["Reform UK", 1, 1, 900, 900], ["Labour Party", 1, 0, 700, 700], ["Independent", 2, 0, 100, 60]]);
    expect(b.before).toMatchObject({ date: "2026-05-07", seats: 1, uncontested: false, resultSource: "https://www.example.gov.uk/result" });
    expect(b.before?.parties.map((p) => [p.party, p.votes])).toEqual([["Labour Party", 1200], ["Reform UK", 1100]]);
    expect(JSON.stringify(b)).not.toContain("Candidate");
  });

  it("has the by-elections of councils that don't vote next, with nothing to set them beside", () => {
    const [b] = byElectionList(state({ "2026-07-09": { listed: 1, results: [at("camden", { ...won, date: "2026-07-09" })] } }), new Map([["bolton", held([last])]]), register);
    expect(b).toMatchObject({ council: "camden", votesNext: false, boundariesChanged: false, before: null });
  });

  it("compares two votes on one map, whichever map it is, and never across a change of map", () => {
    const list = (start: string) => byElectionList(state({ "2026-07-02": { listed: 1, results: [at("bolton", won)] } }), new Map([["bolton", held([last], { boundaries: { start } as CouncilHeld["boundaries"] })]]), register)[0];
    expect(list("2027-05-06")).toMatchObject({ boundariesChanged: true, before: { date: "2026-05-07" } });
    expect(list("2026-06-01")).toMatchObject({ boundariesChanged: false, before: null });
  });

  it("takes the newest ordinary result before the by-election, not one held after it", () => {
    const earlier = { hulton: [{ date: "2024-05-02", seats: 1, turnout: null, source: null, parties: [{ party: "Labour Party", partyId: "PP53", stood: 1, elected: 1, votes: 1500, topVotes: 1500 }] }] };
    const [b] = byElectionList(state({ "2025-10-02": { listed: 1, results: [at("bolton", { ...won, date: "2025-10-02" })] } }), new Map([["bolton", held([last], { earlier })]]), register);
    expect(b.before?.date).toBe("2024-05-02");
  });

  it("leaves out a vote put off from an election day, which is that day's own", () => {
    const putOff = { ...won, date: "2026-06-18", putOff: true as const };
    const days = { "2026-06-18": { listed: 0, putOff: 2, results: [at("bolton", putOff), at("camden", putOff)] } };
    expect(byElectionList(state(days), new Map([["bolton", held([{ ...putOff }])]]), register)).toEqual([]);
    // Unless the ward elected someone on the day as well, and voted again for a seat left empty.
    expect(byElectionList(state(days), new Map([["bolton", held([last])]]), register).map((b) => [b.council, b.before?.date])).toEqual([["bolton", "2026-05-07"]]);
  });

  it("knows a ward on the next map that has no result of its own, and one the next map does away with", () => {
    const list = (more: Partial<CouncilHeld>) => byElectionList(state({ "2026-07-02": { listed: 1, results: [at("bolton", won)] } }), new Map([["bolton", held([], more)]]), register)[0];
    expect(list({ newWards: ["hulton"] })).toMatchObject({ votesNext: true, before: null });
    expect(list({})).toMatchObject({ votesNext: false, before: null });
  });

  it("goes newest first, then by council, and says how each nation votes", () => {
    const days = { "2026-07-02": { listed: 2, results: [at("fife", won), at("bolton", won)] }, "2026-07-09": { listed: 1, results: [at("camden", { ...won, date: "2026-07-09" })] } };
    expect(byElectionList(state(days), new Map(), register).map((b) => [b.date, b.council, b.voting])).toEqual([["2026-07-09", "camden", "most-votes"], ["2026-07-02", "bolton", "most-votes"], ["2026-07-02", "fife", "stv"]]);
  });
});

describe("how far back the list goes", () => {
  const day = (more = {}) => ({ listed: 1, results: [at("bolton", won)], ...more });

  it("starts after the newest day not read yet", () => {
    expect(byElectionCoverage(state({ "2026-06-18": day({ putOff: 1 }), "2026-07-09": day(), "2026-07-16": day() }, { newestUnread: "2026-07-02" })).completeFrom).toBe("2026-07-09");
  });

  it("takes no notice of days read out of turn, where the newest day left was not kept", () => {
    expect(byElectionCoverage(state({ "2024-06-20": day({ putOff: 1 }), "2026-06-25": day({ putOff: 2 }), "2026-07-09": day(), "2026-07-16": day() })).completeFrom).toBe("2026-07-09");
  });

  it("goes back to the start once every day is read, and has none where nothing is held", () => {
    expect(byElectionCoverage(state({ "2026-07-09": day() }, { left: 0 })).completeFrom).toBe(BY_ELECTIONS_FROM);
    expect(byElectionCoverage(null)).toEqual({ completeFrom: null, readAt: null, noResultYet: [] });
  });

  it("counts the by-elections listed with no result yet, and not the votes put off", () => {
    const days = { "2026-12-10": { listed: 2, results: [at("bolton", won)] }, "2026-12-16": day(), "2026-12-17": { listed: 3, putOff: 1, results: [at("bolton", won), at("camden", { ...won, putOff: true as const })] } };
    expect(byElectionCoverage(state(days)).noResultYet).toEqual([{ date: "2026-12-17", byElections: 2 }, { date: "2026-12-10", byElections: 1 }]);
  });
});
