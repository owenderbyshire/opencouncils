import { describe, expect, it } from "vitest";
import type { WardResult } from "../../pipeline/sources/dc-results";
import { councilElections, earlierRows, electionRows, electionTotals, pastResults, wardsInAll } from "./past-results";

type C = [party: string, votes: number | null, elected?: boolean];
const ward = (id: string, date: string, seats: number, candidates: C[], more: Partial<WardResult> = {}): WardResult => ({
  ward: id,
  name: id,
  date,
  ballot: `local.x.${id}.${date}`,
  seats,
  turnout: 31.5,
  electorate: null,
  spoilt: null,
  source: "https://example.gov.uk/result",
  candidates: candidates.map(([party, votes, elected = false], i) => ({ name: `Person ${i}`, party, partyId: `PP${party.length}`, votes, elected })),
  ...more,
});

describe("a ward's earlier results", () => {
  it("adds up each party's candidates, and keeps no names", () => {
    const [r] = pastResults([ward("a", "2019-05-02", 2, [["Labour Party", 900, true], ["Green Party", 850, true], ["Labour Party", 700], ["Green Party", 300]])]);
    expect(r.parties).toEqual([
      { party: "Labour Party", partyId: "PP12", stood: 2, elected: 1, votes: 1600, topVotes: 900 },
      { party: "Green Party", partyId: "PP11", stood: 2, elected: 1, votes: 1150, topVotes: 850 },
    ]);
    expect(JSON.stringify(r)).not.toContain("Person");
  });

  it("leaves a missing count missing, and drops a contest with neither winner nor votes", () => {
    const seatsOnly = ward("a", "2017-05-04", 1, [["Green Party", null], ["Labour Party", null, true]]);
    expect(pastResults([seatsOnly])[0].parties.map((p) => [p.party, p.elected, p.votes, p.topVotes])).toEqual([["Labour Party", 1, null, null], ["Green Party", 0, null, null]]);
    expect(pastResults([ward("a", "2016-05-05", 1, [["Labour Party", null], ["Green Party", null]])])).toEqual([]);
  });

  it("gives only results on the coming boundaries, before the last vote, with by-elections marked", () => {
    const held = pastResults(["2023-05-04", "2021-05-06", "2018-05-03"].map((d) => ward("a", d, 1, [["Labour Party", 10, true]])));
    const by = [ward("a", "2022-09-01", 1, [["Green Party", 12, true]]), ward("a", "2025-02-06", 1, [["Green Party", 12, true]])];
    const rows = earlierRows([held.slice(0, 1), held.slice(1)], by, "2024-05-02", "2021-05-06");
    expect(rows.map((r) => [r.date, r.byElection, r.parties[0].party])).toEqual([["2023-05-04", false, "Labour Party"], ["2022-09-01", true, "Green Party"], ["2021-05-06", false, "Labour Party"]]);
    expect(rows[0]).toMatchObject({ uncontested: false, turnout: 31.5, resultSource: "https://example.gov.uk/result" });
    expect(earlierRows([held], by, "2024-05-02", null)).toEqual([]);
    expect(earlierRows([held], by, null, "2021-05-06")).toEqual([]);
  });

  it("says why a published turnout is left out", () => {
    // Two votes each and no more votes than voters: that turnout counts votes. The other result gives no electorate to check it by.
    const held = pastResults([ward("a", "2022-05-05", 2, [["Labour Party", 60, true], ["Green Party", 40, true], ["Plaid Cymru", 20]], { turnout: 60, electorate: 200 }), ward("a", "2021-05-06", 1, [["Labour Party", 10, true]])]);
    expect(earlierRows([held], undefined, "2024-05-02", "2021-05-06").map((r) => [r.turnout, r.turnoutWithheld])).toEqual([[null, "counts-votes"], [31.5, null]]);
  });

  it("gives a vote put off from an election day as that day's own, not as a by-election", () => {
    const vote = ward("a", "2023-06-22", 1, [["Green Party", 12, true]], { putOff: true });
    const rows = (ordinary: WardResult[]) => earlierRows([pastResults(ordinary)], [vote], "2026-05-07", "2019-05-02").map((r) => [r.date, r.byElection]);
    expect(rows([vote])).toEqual([["2023-06-22", false]]);
    // Until ward-results has put it with its day it is not given at all, unless the ward elected someone on the day too.
    expect(rows([])).toEqual([]);
    expect(rows([ward("a", "2023-05-04", 1, [["Labour Party", 10, true]])])).toEqual([["2023-06-22", true], ["2023-05-04", false]]);
  });
});

describe("a council's election days", () => {
  const day = (...wards: WardResult[]) => new Map([["x", new Map(wards.map((w) => [w.ward, w]))]]);

  it("counts the seats each party won, uncontested seats included", () => {
    const d = day(ward("a", "2021-05-06", 2, [["Labour Party", 9, true], ["Green Party", 8, true], ["Labour Party", 7]]), ward("b", "2021-05-06", 1, [["Labour Party", null, true]], { uncontested: true }));
    expect(electionTotals(d.get("x"))).toMatchObject({ date: "2021-05-06", wards: 2, seats: 3, won: [["Labour Party", 2], ["Green Party", 1]] });
  });

  it("goes by the day itself where a ward's vote was put off from it", () => {
    const d = day(ward("a", "2021-06-17", 1, [["Green Party", 9, true]], { putOff: true }), ward("b", "2021-05-06", 1, [["Labour Party", 9, true]]));
    expect(electionTotals(d.get("x"))).toMatchObject({ date: "2021-05-06", wards: 2, seats: 2 });
  });

  it("counts an empty seat as empty where too few people stood", () => {
    expect(electionTotals(day(ward("a", "2021-05-06", 3, [["Labour Party", null, true]], { uncontested: true })).get("x"))).toMatchObject({ seats: 1, won: [["Labour Party", 1]] });
  });

  it("leaves out a day with a winner missing, so a total is never short", () => {
    const whole = day(ward("a", "2021-05-06", 1, [["Labour Party", 9, true], ["Green Party", 8]]));
    const short = day(ward("a", "2022-05-05", 1, [["Labour Party", 9, true], ["Green Party", 8]]), ward("b", "2022-05-05", 1, [["Labour Party", null], ["Green Party", null]]));
    expect(councilElections([whole, short, new Map<string, Map<string, WardResult>>()].map((d) => d.get("x"))).map((e) => e.date)).toEqual(["2021-05-06"]);
  });

  it("adds up each party's votes, and its best-placed candidates' alone, over the wards with every count", () => {
    const d = day(
      ward("a", "2021-05-06", 2, [["Labour Party", 900, true], ["Labour and Co-operative Party", 850, true], ["Green Party", 300], ["Green Party", 200]]),
      ward("b", "2021-05-06", 1, [["Green Party", 500, true], ["Independent", 40]]),
      ward("c", "2021-05-06", 1, [["Labour Party", null, true], ["Green Party", null]]),
      ward("d", "2021-05-06", 1, [["Labour Party", null, true]], { uncontested: true }),
    );
    // Labour and Co-operative candidates are Labour's, so ward a's best placed is one of the two and not both.
    expect(electionTotals(d.get("x"))).toMatchObject({
      wards: 4,
      on: ["a", "b", "c", "d"],
      uncontested: 1,
      votes: {
        wards: 2,
        parties: [
          { party: "Labour Party", wards: 1, votes: 1750, topVotes: 900 },
          { party: "Green Party", wards: 2, votes: 1000, topVotes: 800 },
          { party: "Independent", wards: 1, votes: 40, topVotes: 40 },
        ],
      },
    });
    expect(electionTotals(day(ward("c", "2021-05-06", 1, [["Labour Party", null, true], ["Green Party", null]])).get("x"))?.votes).toBeNull();
  });

  it("counts a candidate who stood for a party and a smaller one together as the first's, but not where the two are equals", () => {
    const votes = (...parties: string[]) => electionTotals(day(ward("a", "2023-05-04", parties.length, parties.map((party, i) => [party, 100 - i, true]))).get("x"))?.votes?.parties.map((p) => [p.party, p.votes]);
    expect(votes("Reform UK", "Reform UK and Bolton For Change", "Reform Derby and Reform UK", "Reform Derby")).toEqual([["Reform UK", 297], ["Reform Derby", 97]]);
    expect(votes("Workers Party - Oldham Group", "The Oldham Group Party")).toEqual([["Workers Party of Britain", 100], ["The Oldham Group Party", 99]]);
    expect(votes("Plaid Cymru, Green Party, Common Ground", "Socialist Labour Party")).toEqual([["Plaid Cymru, Green Party, Common Ground", 100], ["Socialist Labour Party", 99]]);
  });

  it("puts every list together, newest first, each day once", () => {
    const e = (date: string) => ({ date, wards: 1, seats: 1, won: [["Labour Party", 1]] as [string, number][] });
    // Stored before the wards and votes were kept.
    expect(electionRows([[e("2022-05-05")], [e("2018-05-03"), e("2022-05-05")], undefined])).toEqual([
      { date: "2022-05-05", wards: 1, wardsInAll: null, uncontested: null, seats: 1, won: [{ party: "Labour Party", seats: 1 }], votes: null },
      { date: "2018-05-03", wards: 1, wardsInAll: null, uncontested: null, seats: 1, won: [{ party: "Labour Party", seats: 1 }], votes: null },
    ]);
  });
});

describe("how many wards a council had at each election", () => {
  const on = (date: string, wards: string, seats = wards.length) => ({ date, wards: wards.length, seats, won: [] as [string, number][], on: [...wards] });

  it("counts the wards that sat a year out, where a council fills a third of its seats at a time", () => {
    // d has two seats and e one, so they sit out one year and two in every three.
    expect(wardsInAll([on("2014-05-22", "abcd"), on("2015-05-07", "abcd"), on("2016-05-05", "abce"), on("2018-05-03", "abcd")])).toEqual([5, 5, 5, 5]);
    expect(wardsInAll([on("2014-05-22", "abcd"), on("2015-05-07", "abcd"), on("2016-05-05", "abcd")])).toEqual([4, 4, 4]);
  });

  it("takes every ward to have voted where elections are four or five years apart", () => {
    expect(wardsInAll([on("2012-05-03", "abc", 9), on("2017-05-04", "abd", 9), on("2022-05-05", "wxyz", 10)])).toEqual([3, 3, 4]);
  });

  it("starts again with a new map, when every seat is filled at once", () => {
    const old = [on("2014-05-22", "abcd"), on("2015-05-07", "abce"), on("2016-05-05", "abcd")];
    expect(wardsInAll([...old, on("2018-05-03", "abxy", 12), on("2019-05-02", "abxy"), on("2021-05-06", "abxy")])).toEqual([5, 5, 5, 4, 4, 4]);
    // The first year on the new map has all its wards, one of which then sits a year out.
    expect(wardsInAll([...old, on("2018-05-03", "abvwxy", 14), on("2019-05-02", "abvwx")])).toEqual([5, 5, 5, 6, 6]);
  });

  it("looks at the next map only where it keeps every ward", () => {
    // One election by thirds is held before the council moves to filling every seat at once.
    expect(wardsInAll([on("2006-05-04", "abc"), on("2007-05-03", "abcde", 15), on("2011-05-05", "abcde", 15)])).toEqual([5, 5, 5]);
    expect(wardsInAll([on("2006-05-04", "abc"), on("2007-05-03", "abxyz", 15), on("2011-05-05", "abxyz", 15)])).toEqual([3, 5, 5]);
  });

  it("says nothing where the wards that voted are not held", () => {
    expect(wardsInAll([{ ...on("2014-05-22", "abcd"), on: undefined }, on("2015-05-07", "abcd")])).toEqual([null, null]);
  });
});
