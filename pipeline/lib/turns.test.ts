import { describe, expect, it } from "vitest";
import { ACTIVE_COUNCILS } from "../../data/curated/councils";
import { itsTurn, saysWhatToRead, TURN_DAYS } from "./turns";
import { addDays } from "./util";

const nights = Array.from({ length: 30 }, (_, i) => addDays("2027-02-20", i));

describe("one night in three", () => {
  it("gives each committee and each council's site a turn every third night, past the end of a month", () => {
    for (const of of [0, 1, 2, 4117, "https://democracy.bolton.gov.uk", "https://democracy.adur-worthing.gov.uk"]) {
      const turns = nights.filter((day) => itsTurn(of, day));
      expect(turns).toHaveLength(nights.length / TURN_DAYS);
      for (const [i, day] of turns.slice(1).entries()) expect(day).toBe(addDays(turns[i], TURN_DAYS));
    }
  });

  it("gives every night about a third of the councils", () => {
    const sites = new Set(ACTIVE_COUNCILS.map((c) => c.moderngovBase!));
    for (const day of nights.slice(0, TURN_DAYS)) {
      const share = [...sites].filter((s) => itsTurn(s, day)).length / sites.size;
      expect(share).toBeGreaterThan(0.25);
      expect(share).toBeLessThan(0.42);
    }
  });
});

describe("saysWhatToRead", () => {
  it("tells a run by hand from the nightly one", () => {
    expect(saysWhatToRead({})).toBe(false);
    expect(saysWhatToRead({ "accept-shorter": true })).toBe(false);
    for (const [name, value] of [["council", "bolton"], ["force", true], ["from", "2026-01-01"], ["limit", "10"]] as const) expect(saysWhatToRead({ [name]: value }), name).toBe(true);
  });
});
