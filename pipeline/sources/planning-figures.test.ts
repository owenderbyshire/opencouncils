import { describe, expect, it } from "vitest";
import { addUp, parseNiDataset, parsePs2, parseWelshSurvey } from "./planning-figures";

const KINDS = ["grand total", "(other) householder developments", "minor dwellings", "major dwellings", "(other) change of use"];
const HEAD = ["LPACD", "LPANM", "Region", "Quarter", ...KINDS.flatMap((k) => [`Total granted; ${k} (all)`, `Total refused; ${k} (all)`]), "Total decisions; grand total (excluding PAs)", "Total decisions in time; grand total (excluding PAs)", "Total decisions; grand total (PAs only)", "Total decisions in time; grand total (PAs only)"];
const csv = (rows: (string | number)[][]) => rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
const quarter = (name: string, q: string) => ["X1", name, "SE", q, "1,000", 10, 5, 1, 3, 1, 1, 0, 2, 1, 600, 590, 411, 400];

describe("planning figures", () => {
  it("adds up England's four quarters and leaves out a council with one missing", () => {
    const got = parsePs2(csv([["1 October 2025 - 30 September 2026"], HEAD, ...["Q4", "Q1", "Q2", "Q3"].map((q) => quarter("Aford", q)), ...["Q4", "Q1", "Q2"].map((q) => quarter("Bford", q))]));
    expect(got.gaps).toEqual(["Bford"]);
    expect(got.authorities).toEqual([{ name: "Aford", all: [4000, 40], hh: [20, 4], nh: [12, 4], mj: [4, 0], cu: [8, 4], time: [2360, 1600, 84] }]);
  });
  it("reads one Welsh year, and leaves out a council with no figures", () => {
    const head = ["Authority", "Quarter", "Year", "AppdMinHou", "AppdMinDw", "AppdMajDw", "AppdTot", "RefdMinHou", "RefdMinDw", "RefdMajDw", "RefdTot"];
    const rows = ["Q1", "Q2", "Q3", "Q4"].flatMap((q) => [["Gwynedd CC", q, "2025-26", "10", "2", "1", "20", "1", "1", "0", "3"], ["Denbighshire CC", q, "2025-26", "", "", "", "", "", "", "", ""]]);
    const got = parseWelshSurvey([{ name: "Data", rows: [head, ["Gwynedd CC", "Q4", "2024-25", "99", "9", "9", "99", "9", "9", "9", "9"], ...rows] }], "2025-26");
    expect(got.authorities).toEqual([{ name: "Gwynedd CC", all: [80, 12], hh: [40, 4], nh: [8, 4], mj: [4, 0] }]);
    expect(got.gaps).toEqual(["Denbighshire CC"]);
  });
  it("counts Northern Ireland's decisions, and not the ones withdrawn or waiting", () => {
    const head = ["Authority", "LPA19CD", "Classification", "StatsCategory", "HousingType", "Decision_Withdrawal"];
    const row = (h: string, d: string, c = "Local", s = "Residential") => ["Belfast", "N13000001", c, s, h, d];
    const [b] = parseNiDataset(csv([head, row("Urban extensions and alterations", "Approved"), row("Urban extensions and alterations", "Withdrawn"), row("New single rural dwellings (countryside)", "Refused"), row("Urban housing developments", "Approved", "Major"), row(" ", "Approved", "Local", "Change of Use"), row(" ", " ")]));
    expect(b).toEqual({ name: "Belfast", all: [3, 1], hh: [1, 0], nh: [0, 1], mj: [1, 0], cu: [1, 0] });
    expect(addUp([b, b]).all).toEqual([6, 2]);
  });
});
