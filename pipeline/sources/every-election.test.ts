import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseElections, type RawElection } from "./every-election";

const page = JSON.parse(readFileSync(new URL("../fixtures/every-election/local-2027-05-06.json", import.meta.url), "utf8")) as { results: RawElection[] };

describe("parseElections", () => {
  const got = parseElections(page.results, "2027-05-06");
  it("gives each council its wards with a ballot and how votes are counted", () => {
    expect(got.get("ABE")).toEqual({ id: "local.aberdeen-city.2027-05-06", wards: 13, system: "stv" });
    expect(got.get("CRF")).toEqual({ id: "local.cardiff.2027-05-06", wards: 28, system: "fptp" });
  });
  it("keeps a council whose wards are not listed yet, with none counted", () => {
    expect(got.get("GWN")?.wards).toBe(0);
  });
  it("leaves out cancelled elections and other days", () => {
    const one = page.results[0];
    expect(parseElections([{ ...one, cancelled: true }], "2027-05-06").size).toBe(0);
    expect(parseElections([one], "2026-05-07").size).toBe(0);
  });
});
