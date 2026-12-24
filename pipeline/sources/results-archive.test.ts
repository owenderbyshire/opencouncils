import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { electionTotals } from "../../src/lib/past-results";
import { ordinaryDays, parseArchive, wardKey } from "./results-archive";

// Rows of the archive as published (DCLEAPIL v1.0, Jason Leman, 2025, CC BY-SA 4.0), without the candidates' names.
const sample = readFileSync(new URL("../fixtures/results-archive/dcleapil-sample.csv", import.meta.url), "utf8");
const archive = parseArchive(sample);
const days = (council: string, from: string | null = null) => ordinaryDays(archive, [council], from);

describe("the archive of council results", () => {
  it("reads a ward's result, most votes first", () => {
    const w = days("adur").get("2010-05-06")!.get("widewater")!;
    expect(w).toMatchObject({ name: "Widewater", date: "2010-05-06", seats: 1, turnout: null, source: null });
    expect(w.candidates.map((c) => [c.party, c.votes, c.elected])).toEqual([
      ["Conservative and Unionist Party", 1357, true],
      ["Liberal Democrats", 817, false],
      ["Labour Party", 490, false],
      ["UK Independence Party (UKIP)", 334, false],
      ["Green Party", 135, false],
    ]);
  });

  it("reads a vote of 0 as no figure: nobody voted where nobody stood against the winner", () => {
    const w = days("adur").get("2006-05-04")!.get("buckingham")!;
    expect(w.uncontested).toBe(true);
    expect(w.candidates.map((c) => c.votes)).toEqual([null]);
  });

  it("leaves out by-elections, marked or not, and what Democracy Club's export gives", () => {
    expect([...days("adur").keys()]).toEqual(["2006-05-04", "2010-05-06", "2012-05-03"]);
    expect([...days("adur", "2010-05-06").keys()]).toEqual(["2010-05-06", "2012-05-03"]);
  });

  it("knows a winner is missing where a party has more people than there are winners", () => {
    const may2012 = days("adur").get("2012-05-03")!;
    expect(may2012.get("widewater")).toMatchObject({ seats: 2, winnersMissing: true });
    expect(electionTotals(may2012)).toBeNull();
    expect(electionTotals(days("adur").get("2010-05-06"))).toMatchObject({ wards: 5, seats: 5 });
  });

  it("puts right a ward that was looked up", () => {
    const w = days("amber-valley").get("2011-05-05")!.get("heageambergate")!;
    expect(w.winnersMissing).toBeUndefined();
    expect(w.candidates.filter((c) => c.elected).map((c) => [c.party, c.votes])).toEqual([["Labour Party", 1017], ["Conservative and Unionist Party", 933]]);
  });

  it("finds a council by Democracy Club's id for it, and a ward with or without its small words", () => {
    expect([...days("city-of-lincoln").keys()]).toEqual(["2016-05-05"]);
    expect(wardKey("heage-and-ambergate")).toBe(wardKey("heage-ambergate"));
    expect(days("elsewhere").size).toBe(0);
  });

  it("calls every independent Independent", () => {
    const parties = days("pembrokeshire").get("2017-05-04")!.get("camrose")!.candidates.map((c) => c.party);
    expect(new Set(parties)).toEqual(new Set(["Independent", "Conservative and Unionist Party", "Plaid Cymru - The Party of Wales"]));
  });

  it("stops when a column it needs is gone", () => {
    expect(() => parseArchive(sample.replace("votes_cast", "votes"))).toThrow("votes_cast");
  });
});
