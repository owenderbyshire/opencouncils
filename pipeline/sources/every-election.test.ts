import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseElections, type RawElection } from "./every-election";

const page = JSON.parse(readFileSync(new URL("../fixtures/every-election/local-2027-05-06.json", import.meta.url), "utf8")) as { results: RawElection[] };

describe("parseElections", () => {
  const got = parseElections(page.results, "2027-05-06");
  it("gives each council its wards with a ballot and how votes are counted", () => {
    expect(got.get("ABE")).toMatchObject({ id: "local.aberdeen-city.2027-05-06", wards: 13, system: "stv" });
    expect(got.get("CRF")).toMatchObject({ id: "local.cardiff.2027-05-06", wards: 28, system: "fptp" });
  });
  it("names each ward with a ballot by its id", () => {
    expect(got.get("ABE")?.ballots).toHaveLength(13);
    expect(got.get("ABE")?.ballots).toContain("bridge-of-don");
    expect(got.get("GWN")?.ballots).toEqual([]);
  });
  it("keeps a council whose wards are not listed yet, with none counted", () => {
    expect(got.get("GWN")?.wards).toBe(0);
  });
  it("leaves out cancelled elections and other days", () => {
    const one = page.results[0];
    expect(parseElections([{ ...one, cancelled: true }], "2027-05-06").size).toBe(0);
    expect(parseElections([one], "2026-05-07").size).toBe(0);
  });
  it("leaves out by-elections, and a council that holds nothing else that day", () => {
    const one = { ...page.results[0], election_id: "local.testshire.2027-05-06" };
    const ballots = ["local.testshire.exampleton.2027-05-06", "local.testshire.madeup-green.by.2027-05-06"];
    const [got] = parseElections([{ ...one, children: ballots }], "2027-05-06").values();
    expect(got).toMatchObject({ wards: 1, ballots: ["exampleton"] });
    expect(parseElections([{ ...one, children: ballots.slice(1) }], "2027-05-06").size).toBe(0);
  });
});

describe("ward boundaries", () => {
  it("picks the set in force on election day", async () => {
    const { setOnDay } = await import("./every-election");
    const sets = [
      { url: "http://x/2017/", start_date: "2017-05-04", end_date: "2022-05-04" },
      { url: "http://x/2022/", start_date: "2022-05-05", end_date: null },
      { url: "http://x/2028/", start_date: "2028-05-04", end_date: null },
    ];
    expect(setOnDay(sets, "2027-05-06")).toBe("https://x/2022/");
    expect(setOnDay(sets.slice(0, 1), "2027-05-06")).toBeNull();
  });
  it("keeps each ward's name and GSS code", async () => {
    const { parseDivisionSet } = await import("./every-election");
    const s = parseDivisionSet({ url: "u", start_date: "2022-05-05", end_date: null, short_title: "Order 2021", divisions: [{ slug: "adamsdown", name: "Adamsdown", official_identifier: "gss:W05001270" }, { slug: "odd", official_identifier: "x" }] });
    expect(s.codes).toEqual({ adamsdown: "W05001270" });
    expect(s.names).toEqual({ adamsdown: "Adamsdown", odd: "odd" });
    expect(s.title).toBe("Order 2021");
  });
  it("dates a map from the election it was first used at, only for the councils where that was checked", async () => {
    const { firstUsed } = await import("./every-election");
    expect(firstUsed("swale", "2015-05-22")).toBe("2015-05-07");
    expect(firstUsed("cardiff", "2015-05-22")).toBe("2015-05-22");
    expect(firstUsed("swale", "2019-05-02")).toBe("2019-05-02");
    expect(firstUsed("ashfield", "2023-05-04")).toBe("2015-05-07");
  });
});
