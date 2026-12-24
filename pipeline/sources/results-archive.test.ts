import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { electionTotals, wardKey } from "../../src/lib/past-results";
import { ordinaryDays, parseArchive } from "./results-archive";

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

  it("gives a party the name it goes by now, and Scotland's own parties theirs", () => {
    const city = days("city-of-edinburgh").get("2017-05-04")!.get("citycentre")!;
    const named = (id: string) => city.candidates.find((c) => c.partyId === id)?.party;
    expect([named("PP130"), named("PP3906")]).toEqual(["Scottish Green Party", "Scottish Libertarian Party"]);
    expect([named("PP63"), named("PP684")]).toEqual([undefined, undefined]);
    // England's Greens keep their name, and the Freedom Alliance takes its own id. A name Democracy Club has for an id wins over the archive's.
    const tong = (names?: Map<string, string>) => ordinaryDays(parseArchive(sample, names), ["bradford"], null).get("2021-05-06")!.get("tong")!.candidates.map((c) => c.party);
    expect(tong()).toEqual(["Green Party", "Labour Party", "Conservative and Unionist Party", "For Future's Sake - Freedom Alliance"]);
    expect(tong(new Map([["PP12667", "Freedom Party"]])).at(-1)).toBe("Freedom Party");
  });

  it("puts a ward's vote that was put off with the election day, though the archive may call it a by-election", () => {
    const may2019 = days("salford").get("2019-05-02")!;
    expect([...days("salford").keys()]).toEqual(["2019-05-02"]);
    expect(may2019.get("walkdensouth")).toMatchObject({ date: "2019-06-20", putOff: true, source: "https://www.salford.gov.uk/your-council/elections-and-voting/elections/election-results/" });
    expect(electionTotals(may2019)).toMatchObject({ date: "2019-05-02", wards: 6, seats: 6 });
    // Southlands had not voted with the other wards six weeks before. Mash Barn had, so its later vote is a by-election.
    const moved = parseArchive(sample.replaceAll("adur.southlands.2013-05-02", "adur.southlands.2012-06-14").replaceAll("adur.mash-barn.2017-10-05", "adur.mash-barn.2012-06-14"));
    const may2012 = ordinaryDays(moved, ["adur"], null).get("2012-05-03")!;
    expect(may2012.get("southlands")!.date).toBe("2012-06-14");
    expect(may2012.get("mashbarn")!.date).toBe("2012-05-03");
  });

  it("knows a ward that has a new name by the one it has now", () => {
    expect([...days("ashfield").get("2019-05-02")!.keys()]).toEqual([wardKey("westwood-jacksdale"), wardKey("greenwood-summit")]);
  });

  it("stops when a column it needs is gone", () => {
    expect(() => parseArchive(sample.replace("votes_cast", "votes"))).toThrow("votes_cast");
  });
});
