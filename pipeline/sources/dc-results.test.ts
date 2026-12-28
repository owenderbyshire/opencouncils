import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COUNTS_PUT_RIGHT } from "../../data/curated/counts-put-right";
import { councilResults, heldSet } from "../jobs/ward-results";
import { daySummary } from "../lib/democracy-club";
import { electionTotals } from "../../src/lib/past-results";
import { addPutOff, ballotParts, parsePutOffCsv, parseResultsCsv, resultLink, resultsByWard, type WardResult } from "./dc-results";
import type { DivisionSet } from "./every-election";

const sample = readFileSync(new URL("../fixtures/dc-results/cardiff-2022-sample.csv", import.meta.url), "utf8");

describe("Democracy Club results", () => {
  it("reads ordinary ward ballots and leaves out by-elections", () => {
    expect(ballotParts("local.cardiff.adamsdown.2022-05-05")).toEqual({ council: "cardiff", ward: "adamsdown" });
    expect(ballotParts("local.brentwood.south-weald.by.2023-05-04")).toBeNull();
    expect(ballotParts("senedd.c.cardiff-penarth.2026-05-07")).toBeNull();
  });

  it("groups a ward's candidates, most votes first, as published", () => {
    const ward = parseResultsCsv(sample).get("cardiff")!.get("adamsdown")!;
    expect(ward.name).toBe("Adamsdown");
    expect(ward.seats).toBe(2);
    expect(ward.candidates).toHaveLength(10);
    expect(ward.candidates[0]).toMatchObject({ votes: 1260, elected: true });
    expect(ward.candidates.filter((c) => c.elected)).toHaveLength(2);
    expect(ward.candidates.some((c) => c.party === "Plaid Cymru, Green Party, Common Ground")).toBe(true);
    expect(ward.turnout).toBeNull();
    expect(ward.source).toMatch(/^https:\/\/cardiff\.moderngov\.co\.uk\//);
  });

  it("keeps a ward where nobody stood against the winners, and says that a winner is missing where the vote was put off", () => {
    const [head, ...lines] = sample.trim().split("\n");
    const cols = head.replace(/\r$/, "").split(",");
    const at = (name: string) => cols.indexOf(name);
    // The sample ward's first two candidates, both elected to its two seats, with the poll marked as cancelled.
    const read = (rows: string[], set: Record<string, string>) => parseResultsCsv([head, ...rows.map((l) => l.replace(/\r$/, "").split(",").map((v, i) => set[cols[i]] ?? v).join(","))].join("\n"));
    const cancelled = (rows: string[], set: Record<string, string>) => read(rows, set).get("cardiff")?.get("adamsdown");
    const winners = lines.filter((l) => l.split(",")[at("elected")] === "t");
    expect(winners).toHaveLength(2);
    const ward = cancelled(winners, { cancelled_poll: "t", votes_cast: "0" })!;
    expect(ward.uncontested).toBe(true);
    expect(ward.candidates.map((c) => [c.elected, c.votes])).toEqual([[true, null], [true, null]]);
    // More people than seats: a candidate died, and the ward votes on another day.
    expect(cancelled(lines, { cancelled_poll: "t", elected: "" })).toMatchObject({ winnersMissing: true, calledOff: true });
    expect(electionTotals(read(lines, { cancelled_poll: "t", elected: "" }).get("cardiff"))).toBeNull();
    // No winner named: never a result, and the council's seats that day are not added up without it.
    const unnamed = read(winners, { cancelled_poll: "t", elected: "" });
    expect(unnamed.get("cardiff")!.get("adamsdown")).toMatchObject({ winnersMissing: true });
    expect(resultsByWard([unnamed], new Set(["cardiff"])).get("cardiff")!.size).toBe(0);
    expect(electionTotals(unnamed.get("cardiff"))).toBeNull();
    expect(daySummary("2022-05-05", unnamed)).toContain("0 with a winner named, 0 won without a vote, 0 voted on a later day, 0 called off with no later vote here, 1 cancelled with a winner missing");
    expect(cancelled(winners, {})!.uncontested).toBeUndefined();
  });

  it("puts a vote that was put off with its election day, under its own date", () => {
    const vote = parsePutOffCsv(sample.replaceAll("2022-05-05", "2022-06-23")).get("cardiff")!.get("adamsdown")!;
    expect(vote).toMatchObject({ date: "2022-06-23", putOff: true });
    const w = (ward: string, date: string, elected: boolean) => ({ ward, date, seats: 1, candidates: [{ name: "N", party: "P", partyId: "", votes: elected ? 5 : null, elected }], ...(elected ? {} : { winnersMissing: true }) }) as WardResult;
    const councilDays = (adamsdown?: WardResult) => new Map([["2017-05-04", new Map([["b", w("b", "2017-05-04", true)]])], ["2022-05-05", new Map([["b", w("b", "2022-05-05", true)], ...(adamsdown ? [["adamsdown", adamsdown] as const] : [])])]]);

    for (const onTheDay of [undefined, w("adamsdown", "2022-05-05", false)]) {
      const days = councilDays(onTheDay);
      expect(addPutOff(days, [["adamsdown", vote]])).toHaveLength(1);
      expect(electionTotals(days.get("2022-05-05"))).toMatchObject({ date: "2022-05-05", wards: 2, seats: 3 });
      expect(days.get("2017-05-04")!.size).toBe(1);
    }
    // A ward that elected someone on the day has voted again since; one held months later belongs to no election day.
    const both = councilDays(w("adamsdown", "2022-05-05", true));
    expect(addPutOff(both, [["adamsdown", vote]])).toEqual([]);
    expect(both.get("2022-05-05")!.get("adamsdown")!.date).toBe("2022-05-05");
    expect(addPutOff(councilDays(), [["adamsdown", { ...vote, date: "2022-09-01" }]])).toEqual([]);
    // One that the source calls a by-election counts only where the ward's vote is known to have been cancelled on the day.
    const by = { ...vote, putOff: undefined };
    expect(addPutOff(councilDays(), [["adamsdown", by]])).toEqual([]);
    expect(addPutOff(councilDays(w("adamsdown", "2022-05-05", false)), [["adamsdown", by]])).toHaveLength(1);
  });

  it("reads a cancelled poll and the later vote as two ballots where one file has both, and keeps the vote that was held", () => {
    const own = sample.trim().split("\n").filter((l, i) => !i || l.includes(",Adamsdown,"));
    const calledOff = own.slice(1).map((l) => l.replace(/,Adamsdown,f,2,\d+,[tf],/, ",Adamsdown,t,2,,,"));
    const later = own.slice(1).map((l) => l.replaceAll("adamsdown.2022-05-05,2022-05-05", "adamsdown.2022-06-23,2022-06-23"));
    const other = own.slice(1).map((l) => l.replaceAll("adamsdown", "splott").replace(",Adamsdown,", ",Splott,"));
    for (const lines of [[...calledOff, ...later], [...later, ...calledOff]]) {
      const day = parseResultsCsv([own[0], ...other, ...lines].join("\n"));
      expect(day.get("cardiff")!.get("adamsdown")).toMatchObject({ date: "2022-06-23", putOff: true, ballot: "local.cardiff.adamsdown.2022-06-23" });
      expect(day.get("cardiff")!.get("adamsdown")!.candidates).toHaveLength(10);
      expect(day.get("cardiff")!.get("splott")!.putOff).toBeUndefined();
      expect(electionTotals(day.get("cardiff"))).toMatchObject({ date: "2022-05-05", wards: 2, seats: 4, votes: { wards: 2 } });
    }
    // With the later vote still to be counted, the ward has no result and nobody is named.
    const uncounted = later.map((l) => l.replace(/,Adamsdown,f,2,\d+,[tf],/, ",Adamsdown,f,2,,,"));
    const waiting = parseResultsCsv([own[0], ...other, ...calledOff, ...uncounted].join("\n")).get("cardiff")!;
    expect(waiting.get("adamsdown")).toMatchObject({ calledOff: true, date: "2022-05-05" });
    expect(electionTotals(waiting)).toBeNull();
  });

  it("goes by the later vote even if the source marks its winners on the cancelled poll", () => {
    // One ward's lines, its poll marked as cancelled, with no votes and both of its winners still marked.
    const ward = sample.trim().split("\n").filter((l, i) => !i || l.includes(",Adamsdown,"));
    const calledOff = ward.join("\n").replace(/,Adamsdown,f,2,\d+,/g, ",Adamsdown,t,2,,");
    const day = parseResultsCsv(calledOff);
    const onTheDay = day.get("cardiff")!.get("adamsdown")!;
    expect(onTheDay).toMatchObject({ calledOff: true, winnersMissing: true });
    expect(onTheDay.candidates.filter((c) => c.elected)).toHaveLength(2);
    expect(daySummary("2022-05-05", day)).toContain("0 with a winner named, 0 won without a vote, 0 voted on a later day, 1 called off with no later vote here (1 with someone marked as elected all the same), 0 cancelled with a winner missing");
    // Until the later vote is read the council's seats can be added up all the same, without the ward's votes.
    expect(electionTotals(day.get("cardiff"))).toMatchObject({ seats: 2, votes: null });

    const vote = parsePutOffCsv(sample.replaceAll("2022-05-05", "2022-06-23")).get("cardiff")!.get("adamsdown")!;
    const days = new Map([["2022-05-05", day.get("cardiff")!]]);
    expect(addPutOff(days, [["adamsdown", vote]])).toHaveLength(1);
    expect(days.get("2022-05-05")!.get("adamsdown")).toMatchObject({ date: "2022-06-23", putOff: true });
    expect(electionTotals(days.get("2022-05-05"))).toMatchObject({ seats: 2, votes: { wards: 1 } });
    // A vote that was itself called off is never taken for one that was held.
    expect(parsePutOffCsv(calledOff).size).toBe(0);
  });

  it("puts right a count that is known to be a vote out, in its own ballot alone and only while it is wrong", () => {
    const [{ ballot, party, from, to }] = COUNTS_PUT_RIGHT;
    const { council, ward } = ballotParts(ballot)!;
    const votes = (winner: number, id = ballot) => {
      const row = (name: string, of: string, n: number, elected: string) => [id, ward, id.slice(-10), "1", name, of, n, elected].join(",");
      const csv = ["ballot_paper_id,post_label,election_date,seats_contested,person_name,party_name,votes_cast,elected", row("Ann Archer", "Another Party", from, ""), row("Zed Zane", party, winner, "t")].join("\n");
      return parseResultsCsv(csv).get(council)!.get(ballotParts(id)!.ward)!.candidates.map((c) => [c.party, c.votes]);
    };
    expect(votes(from)).toEqual([[party, to], ["Another Party", from]]);
    expect(votes(to)).toEqual([[party, to], ["Another Party", from]]);
    expect(votes(from, `local.${council}.elsewhere.2022-05-05`)).toEqual([["Another Party", from], [party, from]]);
    expect(votes(from, `local.${council}.${ward}.2027-05-06`)).toEqual([["Another Party", from], [party, from]]);
  });

  it("takes the council's own address from a note of where the result was found", () => {
    expect(resultLink("https://www.example.gov.uk/results")).toBe("https://www.example.gov.uk/results");
    expect(resultLink("https://twitter.com/x/status/1 and https://w3.example.gov.uk/results?ID=61")).toBe("https://w3.example.gov.uk/results?ID=61");
    expect(resultLink("https://www.facebook.com/x/videos/9 4h10m")).toBe("https://www.facebook.com/x/videos/9");
    expect([undefined, "", "Democracy Club data at https://candidates.democracyclub.org.uk/data/"].map(resultLink)).toEqual([null, null, null]);
  });

  it("splits each ward's results into its last and those before, and lists wards with none", () => {
    const w = (ward: string, date: string) => ({ ward, date, seats: 1, candidates: [{ name: "N", party: "P", partyId: "", votes: 5, elected: true }] }) as WardResult;
    const day = (date: string, wards: Record<string, string[]>) => new Map(Object.entries(wards).map(([c, ids]) => [c, new Map(ids.map((id) => [id, w(id, date)]))]));
    const held = resultsByWard([day("2022-05-05", { x: ["a", "b"] }), day("2023-05-04", { x: ["a"] }), day("2024-05-02", { x: ["a"], y: ["c"] })], new Set(["x"]));
    expect(held.has("y")).toBe(false);
    expect(held.get("x")!.get("a")!.map((r) => r.date)).toEqual(["2024-05-02", "2023-05-04", "2022-05-05"]);

    const set: DivisionSet = { start: "2023-05-04", end: null, title: "x", legislation: null, codes: {}, names: { a: "A", b: "B", "new-ward": "New Ward" } };
    const c = councilResults("local.x.2027-05-06", ["a", "b", "new-ward"], held.get("x"), "t", set);
    expect(c.wards.map((r) => [r.ward, r.date])).toEqual([["a", "2024-05-02"], ["b", "2022-05-05"]]);
    expect(c.newWards).toEqual(["new-ward"]);
    expect(c.newNames).toEqual({ "new-ward": "New Ward" });
    expect(c.ballotsListed).toBe(true);
    // 2022 was on older boundaries, so it is left out.
    expect(c.earlier!.a.map((r) => r.date)).toEqual(["2023-05-04"]);
    // Boundaries that could not be read: no earlier results rather than another ward's.
    expect(councilResults("local.x.2027-05-06", ["a"], held.get("x"), "t").earlier).toEqual({});
  });

  it("lists every ward on the map until the ballots are out, for a council that elects them all at once", () => {
    const w = (ward: string, date: string) => ({ ward, date, seats: 1, candidates: [] }) as unknown as WardResult;
    const set: DivisionSet = { start: "2022-05-05", end: null, title: "x", legislation: null, codes: {}, names: { a: "A", b: "B" } };
    const once = new Map([["a", [w("a", "2022-05-05")]], ["gone", [w("gone", "2022-05-05")]]]);
    const all = councilResults("local.x.2027-05-06", [], once, "t", set);
    expect([all.ballotsListed, all.wards.map((r) => r.ward), all.newWards]).toEqual([false, ["a"], ["b"]]);
    // A vote put off to June isn't a second election day.
    const putOff = new Map([["a", [w("a", "2022-05-05")]], ["gone", [{ ...w("gone", "2022-06-23"), putOff: true as const }]]]);
    expect(councilResults("local.x.2027-05-06", [], putOff, "t", set).newWards).toEqual(["b"]);
    // One that votes in most years may not vote in every ward next time: only those that have voted are listed.
    const thirds = new Map([["a", [w("a", "2024-05-02"), w("a", "2023-05-04")]], ["gone", [w("gone", "2023-05-04")]]]);
    expect(councilResults("local.x.2027-05-06", [], thirds, "t", set)).toMatchObject({ wards: [{ ward: "a" }], newWards: [] });
    expect(councilResults("local.x.2027-05-06", [], thirds, "t").wards.map((r) => r.ward)).toEqual(["a", "gone"]);
  });

  it("still lists every ward when the map can't be read again before the ballots are out", () => {
    const w = (ward: string) => ({ ward, name: ward.toUpperCase(), date: "2022-05-05", seats: 1, candidates: [] }) as unknown as WardResult;
    const once = new Map([["a", [w("a")]], ["b", [w("b")]]]);
    const set: DivisionSet = { start: "2022-05-05", end: null, title: "x", legislation: null, codes: { a: "W05000001" }, names: { a: "A", b: "B", c: "C" } };
    const first = councilResults("local.x.2027-05-06", [], once, "t", set);
    const again = councilResults("local.x.2027-05-06", [], once, "u", heldSet(first));
    expect(again).toEqual({ ...first, readAt: "u" });
    expect(again.wards.length + again.newWards.length).toBe(3);
    expect(heldSet(null)).toBeNull();
    expect(heldSet({ ...first, boundaries: null })).toBeNull();
  });
});
