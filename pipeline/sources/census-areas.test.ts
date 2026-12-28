import { readFileSync } from "node:fs";
import path from "node:path";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { addAreas, areaListUrl, AREA_MEASURES, AREA_TABLES, columnsOf, gapsFrom, NATION_CODES, readAreaPage, sharesOf, tableCsv, tablesOf, together, putOwnCounts, wardsByCouncil, type AreaList, type PlaceCounts } from "./census-areas";
import { CENSUS_MEASURES } from "./nomis-census";

/**
 * Real rows for six output areas: the three of South Marston, a Swindon ward drawn since the census, one from the ward
 * next door, and two in Bro Aberffraw, Anglesey.
 */
const file = (name: string) => readFileSync(path.join(import.meta.dirname, "../fixtures/census-areas", name), "utf8");
const empty = (): AreaList => ({ placesOf: new Map(), names: new Map() });
const listed = () => {
  const list = empty();
  readAreaPage(JSON.parse(file("list.json")), list);
  return list;
};
const added = () => {
  const counts: PlaceCounts = new Map();
  const { placesOf } = listed();
  for (const t of AREA_TABLES) {
    const zip = zipSync({ [`census2021-${t.file}-ltla.csv`]: strToU8("x"), [`census2021-${t.file}-oa.csv`]: strToU8(file(`${t.file}.csv`)) });
    addAreas(tableCsv(zip, "oa"), t.only ? new Map([...placesOf].filter(([a]) => a.startsWith(t.only!))) : placesOf, columnsOf(t.begins), counts);
  }
  return counts;
};
const [SOUTH_MARSTON, SWINDON] = ["E05016299", "E06000030"];
const DEGREE = "Highest level of qualification: Level 4 qualifications and above";

describe("census figures added up from output areas", () => {
  it("reads which ward, council and nation each output area is in", () => {
    const list = empty();
    expect(readAreaPage(JSON.parse(file("list.json")), list)).toEqual({ rows: 6, more: false });
    expect(list.placesOf.get("E00078252")).toEqual([SOUTH_MARSTON, SWINDON, NATION_CODES.E]);
    expect([SOUTH_MARSTON, SWINDON, "W06000001"].map((c) => list.names.get(c))).toEqual(["South Marston", "Swindon", "Isle of Anglesey"]);
    expect(readAreaPage({ features: [], exceededTransferLimit: true }, list)).toEqual({ rows: 0, more: true });
    expect(areaListUrl(32000)).toContain("resultOffset=32000");
  });

  it("says which wards each council uses now", () => {
    expect(wardsByCouncil(listed())).toEqual({ [SWINDON]: { [SOUTH_MARSTON]: "South Marston", E05016300: "St Andrews East" }, W06000001: { W05001494: "Bro Aberffraw" } });
  });

  it("refuses a reply that is not the list", () => {
    expect(() => readAreaPage({ error: { code: 400 } }, empty())).toThrow(/did not come back as rows/);
    expect(() => readAreaPage({ features: [{ attributes: { OA21CD: "E00000001", WD26CD: "E09000001", LAD26CD: "E09000001" } }] }, empty())).toThrow(/not an output area with its ward and council/);
  });

  it("adds a ward's output areas up and works its shares out", () => {
    // 108, 51 and 67 of its 274, 188 and 261 people aged 16 and over have a degree or the like: 226 of 723.
    expect(added().get(SOUTH_MARSTON)!.get(DEGREE)).toBe(226);
    expect(sharesOf(added().get(SOUTH_MARSTON)!)).toEqual({ aged16to24: 8.6, aged65plus: 22.8, owned: 79.1, socialRented: 10.9, privateRented: 8.3, deprived: 41.9, unemployed: 1.1, retired: 25.4, degree: 31.3, noQualifications: 16 });
  });

  it("adds the same areas up for their council and their nation", () => {
    const counts = added();
    expect(counts.get(SWINDON)!.get(DEGREE)).toBe(226 + 98);
    expect(counts.get(NATION_CODES.E)!.get(DEGREE)).toBe(226 + 98);
    // Anglesey's two areas: 228 and 156 of 355 and 236 people aged 3 and over speak Welsh, 384 of 591.
    expect(sharesOf(counts.get("W06000001")!).speaksWelsh).toBe(65);
    expect(sharesOf(counts.get(SWINDON)!)).not.toHaveProperty("speaksWelsh");
  });

  it("adds whole wards together, from their counts and never from their shares", () => {
    const counts = added();
    const wards = [SOUTH_MARSTON, "E05016300"].map((code) => counts.get(code)!);
    expect(sharesOf(together(wards))).toEqual(sharesOf(counts.get(SWINDON)!));
    expect(wards[0].get(DEGREE)).toBe(226);
  });

  it("takes the census's own counts for a council it publishes, and keeps the sum for one created since", () => {
    const counts = added();
    const [heading] = file("ts067.csv").split("\n");
    // Anglesey's own row in TS067: 18,445 of its 57,147 people aged 16 and over have a degree or the like.
    putOwnCounts(`${heading}\n2021,Isle of Anglesey,W06000001,57147,10270,4828,8455,3752,9930,18445,1467\n2021,Old District,E07000187,10,1,1,1,1,1,1,1\n`, columnsOf("Highest level of qualification: "), counts);
    expect(sharesOf(counts.get("W06000001")!).degree).toBe(32.3);
    expect(counts.get(SWINDON)!.get(DEGREE)).toBe(226 + 98);
    expect(counts.has("E07000187")).toBe(false);
  });

  it("stops when an output area, a column or a count is missing", () => {
    const { placesOf } = listed();
    const degrees = columnsOf("Highest level of qualification: ");
    const lines = file("ts067.csv").trimEnd().split("\n");
    const short = lines.slice(0, -1).join("\n");
    expect(() => addAreas(short, placesOf, degrees, new Map())).toThrow(/1 output areas are not in the table/);
    // The same area twice does not make up for one that is missing.
    expect(() => addAreas(`${short}\n${lines.at(-2)}`, placesOf, degrees, new Map())).toThrow(/1 output areas are not in the table/);
    expect(() => addAreas(file("ts054.csv"), placesOf, degrees, new Map())).toThrow(/no column/);
    expect(() => addAreas(file("ts067.csv").replace(",108,", ",..,"), placesOf, degrees, new Map())).toThrow(/is not a count/);
    expect(() => tableCsv(zipSync({ "census2021-ts067-ltla.csv": strToU8("x") }), "oa")).toThrow(/no "oa" table/);
  });

  it("leaves a share out when its total is nought or unknown", () => {
    expect(sharesOf(new Map([["Tenure of household: Total: All households", 0], ["Tenure of household: Owned", 0]]))).toEqual({});
  });

  it("measures how far the sums are from the census's own figures", () => {
    const own = { a: { figures: { owned: 60 } }, b: { figures: { owned: 40.2 } }, c: { figures: { owned: 10 } } };
    const gaps = gapsFrom(own, { a: { owned: 60.1 }, b: { owned: 40.2 }, c: { owned: 12 }, onlyOurs: { owned: 5 } });
    expect(gaps.find((g) => g.key === "owned")).toEqual({ key: "owned", wards: 3, middle: 0.1, most: 2, largest: 2 });
    expect(gaps.find((g) => g.key === "retired")).toEqual({ key: "retired", wards: 0, middle: NaN, most: NaN, largest: NaN });
  });

  it("gives the same measures as the census's own ward figures, each from named tables, never about who people are", () => {
    expect(AREA_MEASURES.map((m) => m.key).sort()).toEqual(CENSUS_MEASURES.map((m) => m.key).sort());
    for (const m of AREA_MEASURES) for (const h of [m.total, ...m.add, ...(m.less ?? [])]) expect(AREA_TABLES.filter((t) => h.startsWith(t.begins)), h).toHaveLength(1);
    expect(tablesOf(AREA_MEASURES.find((m) => m.key === "aged16to24")!)).toBe("TS007A Age by five-year age bands; TS066 Economic activity status");
    expect(AREA_TABLES.map((t) => t.name).join()).not.toMatch(/ethnic|religion|birth|identity|passport/i);
  });
});
