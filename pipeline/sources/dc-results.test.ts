import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { councilResults, heldSet } from "../jobs/ward-results";
import { daySummary } from "../lib/democracy-club";
import { electionTotals } from "../../src/lib/past-results";
import { ballotParts, parseResultsCsv, resultsByWard, type WardResult } from "./dc-results";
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

  it("keeps a ward where nobody stood against the winners, and leaves out a vote put off to another day", () => {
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
    expect(cancelled(lines, { cancelled_poll: "t" })).toBeUndefined();
    // No winner named: never a result, and the council's seats that day are not added up without it.
    const unnamed = read(winners, { cancelled_poll: "t", elected: "" });
    expect(unnamed.get("cardiff")!.get("adamsdown")).toMatchObject({ winnersMissing: true });
    expect(resultsByWard([unnamed], new Set(["cardiff"])).get("cardiff")!.size).toBe(0);
    expect(electionTotals(unnamed.get("cardiff"))).toBeNull();
    expect(daySummary("2022-05-05", unnamed)).toContain("0 with a winner named, 0 won without a vote, 1 cancelled with no winner named");
    expect(cancelled(winners, {})!.uncontested).toBeUndefined();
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
