import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { councilResults } from "../jobs/ward-results";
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

  it("keeps a ward where nobody stood against the winners, and leaves out a poll cancelled for another reason", () => {
    const [head, ...lines] = sample.trim().split("\n");
    const cols = head.replace(/\r$/, "").split(",");
    const at = (name: string) => cols.indexOf(name);
    // The sample ward's first two candidates, both elected to its two seats, with the poll marked as cancelled.
    const cancelled = (rows: string[], set: Record<string, string>) =>
      parseResultsCsv([head, ...rows.map((l) => l.replace(/\r$/, "").split(",").map((v, i) => set[cols[i]] ?? v).join(","))].join("\n")).get("cardiff")?.get("adamsdown");
    const winners = lines.filter((l) => l.split(",")[at("elected")] === "t");
    expect(winners).toHaveLength(2);
    const ward = cancelled(winners, { cancelled_poll: "t", votes_cast: "0" })!;
    expect(ward.uncontested).toBe(true);
    expect(ward.candidates.map((c) => [c.elected, c.votes])).toEqual([[true, null], [true, null]]);
    expect(cancelled(winners, { cancelled_poll: "t", elected: "" })).toBeUndefined();
    expect(cancelled(winners, {})!.uncontested).toBeUndefined();
  });

  it("splits each ward's results into its last and those before, and lists wards with none", () => {
    const w = (ward: string, date: string) => ({ ward, date, seats: 1, candidates: [{ name: "N", party: "P", partyId: "", votes: 5, elected: true }] }) as WardResult;
    const day = (date: string, wards: Record<string, string[]>) => new Map(Object.entries(wards).map(([c, ids]) => [c, new Map(ids.map((id) => [id, w(id, date)]))]));
    const held = resultsByWard([day("2022-05-05", { x: ["a", "b"] }), day("2023-05-04", { x: ["a"] }), day("2024-05-02", { x: ["a"], y: ["c"] })], new Set(["x"]));
    expect(held.has("y")).toBe(false);
    expect(held.get("x")!.get("a")!.map((r) => r.date)).toEqual(["2024-05-02", "2023-05-04", "2022-05-05"]);

    const set: DivisionSet = { start: "2023-05-04", end: null, title: "x", legislation: null, codes: {} };
    const c = councilResults("local.x.2027-05-06", ["a", "b", "new-ward"], held.get("x"), "t", set);
    expect(c.wards.map((r) => [r.ward, r.date])).toEqual([["a", "2024-05-02"], ["b", "2022-05-05"]]);
    expect(c.newWards).toEqual(["new-ward"]);
    // 2022 was on older boundaries, so it is left out.
    expect(c.earlier!.a.map((r) => r.date)).toEqual(["2023-05-04"]);
    // Boundaries that could not be read: no earlier results rather than another ward's.
    expect(councilResults("local.x.2027-05-06", ["a"], held.get("x"), "t").earlier).toEqual({});
  });
});
