import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { councilResults } from "../jobs/ward-results";
import { ballotParts, latestByWard, parseResultsCsv, type WardResult } from "./dc-results";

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

  it("keeps each ward's latest contest and lists wards with none", () => {
    const w = (ward: string, date: string) => ({ ward, date }) as WardResult;
    const latest = latestByWard(
      [new Map([["x", new Map([["a", w("a", "2022-05-05")], ["b", w("b", "2022-05-05")]])]]), new Map([["x", new Map([["a", w("a", "2024-05-02")]])], ["y", new Map([["c", w("c", "2024-05-02")]])]])],
      new Set(["x"]),
    );
    expect(latest.has("y")).toBe(false);
    expect(latest.get("x")!.get("a")!.date).toBe("2024-05-02");
    const c = councilResults("local.x.2027-05-06", ["a", "b", "new-ward"], latest.get("x"), "t");
    expect(c.wards.map((r) => r.ward)).toEqual(["a", "b"]);
    expect(c.newWards).toEqual(["new-ward"]);
  });
});
