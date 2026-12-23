import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseResultsCsv, RESULT_DAYS } from "../sources/dc-results";
import { councilPastResults, EARLIER_DAYS } from "./past-results";

const sample = readFileSync(new URL("../fixtures/dc-results/cardiff-2022-sample.csv", import.meta.url), "utf8");

describe("results before 2022", () => {
  it("reads only days the nightly job does not", () => {
    expect(EARLIER_DAYS.filter((d) => (RESULT_DAYS as readonly string[]).includes(d) || d >= RESULT_DAYS[0])).toEqual([]);
  });

  it("keeps the wards voting next, party by party", () => {
    const days = [parseResultsCsv(sample)];
    const all = councilPastResults(days, "cardiff", undefined, "t");
    expect(Object.keys(all.wards)).toContain("adamsdown");
    expect(councilPastResults(days, "cardiff", ["somewhere-new"], "t").wards).toEqual({});
    const parties = councilPastResults(days, "cardiff", ["adamsdown"], "t").wards.adamsdown[0].parties;
    expect(parties.reduce((n, p) => n + p.elected, 0)).toBe(2);
    expect(parties.reduce((n, p) => n + p.stood, 0)).toBe(10);
  });

  it("gives nothing for a council with no results that far back", () => {
    expect(councilPastResults([parseResultsCsv(sample)], "elsewhere", ["a"], "t")).toEqual({ readAt: "t", wards: {}, elections: [] });
  });
});
