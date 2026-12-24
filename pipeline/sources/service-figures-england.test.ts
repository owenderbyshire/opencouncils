import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CURRENT_COUNCILS } from "../../data/curated/councils";
import { ENGLISH_SPENDING_LINES } from "../../data/curated/service-figures-england";
import type { Sheet } from "./ods";
import {
  careSatisfaction,
  englishCouncil,
  govukFiles,
  homelessnessEnded,
  homelessnessFiles,
  householdWaste,
  landlords,
  localStatistic,
  noteColumns,
  onsEdition,
  onsFile,
  plain,
  population,
  roadCondition,
  runs,
  spendingPerPerson,
  temporaryHousing,
  Unread,
} from "./service-figures-england";

// The Government's own tables, cut to a few councils and columns (24 December 2026).
const real = JSON.parse(readFileSync(new URL("../fixtures/england-services/tables.json", import.meta.url), "utf8")) as Record<string, Sheet>;
const english = CURRENT_COUNCILS.filter((c) => c.nation === "England");

/** The cut table with a made-up row for every other council, since a reader refuses a table that has lost most of them. */
function padded(key: string, row: (gss: string, kind: string, name: string) => string[]): Sheet {
  const { name, rows } = real[key];
  const there = new Set(rows.flat().map((c) => englishCouncil(c)));
  return { name, rows: [...rows, ...english.filter((c) => !there.has(c.id)).map((c) => row(c.gss!, c.kind, c.name))] };
}

describe("cells and codes", () => {
  it("reads numbers as the files write them, and nothing else as a number", () => {
    expect(["4", "-12.5", "8.2E-2", " 7 "].map(plain)).toEqual([4, -12.5, 0.082, 7]);
    expect(["", "[x]", "[z]", "..", "M", "[E]", undefined].map(plain)).toEqual([null, null, null, null, null, null, null]);
  });

  it("knows the 317 councils by code, the three the register holds under another code included", () => {
    expect(english).toHaveLength(317);
    expect(english.filter((c) => englishCouncil(c.gss!) !== c.id)).toEqual([]);
    expect(["E08000038", "E08000039", "E10000002"].map(englishCouncil)).toEqual(["barnsley", "sheffield", "buckinghamshire"]);
    expect(["E92000001", "E12000001", "", undefined].map(englishCouncil)).toEqual([null, null, null, null]);
  });

  it("has one council in charge of each service everywhere: a county or a district, never both", () => {
    expect(runs("county")).toHaveLength(153);
    expect(runs("district")).toHaveLength(296);
    expect(runs("county").filter((id) => runs("district").includes(id))).toHaveLength(132);
  });
});

describe("finding the files", () => {
  it("takes only the publisher's own files from GOV.UK's record of a page", () => {
    const attachments = [
      { attachment_type: "html", title: "Notes", url: "/government/notes" },
      { attachment_type: "file", title: "Table", url: "https://assets.publishing.service.gov.uk/media/1/table.ods" },
      { attachment_type: "file", title: "Elsewhere", url: "https://example.org/table.ods" },
    ];
    expect(govukFiles({ details: { attachments } })).toEqual([{ title: "Table", url: "https://assets.publishing.service.gov.uk/media/1/table.ods" }]);
    expect(govukFiles({ details: {} })).toEqual([]);
    expect(govukFiles(null)).toEqual([]);
  });

  it("follows the ONS from a dataset to its newest edition and its one spreadsheet", () => {
    expect(onsEdition({ datasets: [{ uri: "/datasets/x/mid2025" }] })).toBe("/datasets/x/mid2025");
    expect(onsEdition({})).toBeNull();
    expect(onsFile({ downloads: [{ file: "mye25tablesew.xlsx" }] })).toBe("mye25tablesew.xlsx");
    expect(onsFile({ downloads: [{ file: "a.xlsx" }, { file: "b.xlsx" }] })).toBeNull();
    expect(onsFile({ downloads: [{ file: "../a.xlsx" }] })).toBeNull();
  });

  it("picks the newest year and quarter of homelessness tables, and the ones a year before", () => {
    const f = (about: string) => ({ title: `Detailed local authority level tables: ${about}`, url: `https://assets.publishing.service.gov.uk/${about.replace(/\W+/g, "-")}.ods` });
    const found = homelessnessFiles([
      f("financial year 2023-24 (revised)"),
      f("April to June 2025 (revised)"),
      f("financial year 2024-25"),
      f("January to March 2026 (revised)"),
      f("April to June 2026"),
      { title: "Statutory homelessness: England level time series", url: "https://assets.publishing.service.gov.uk/england.ods" },
    ]);
    expect([found.year, found.yearBefore, found.quarter, found.quarterBefore].map((x) => x?.period)).toEqual(["2024-25", "2023-24", "20260630", "20250630"]);
    expect(homelessnessFiles([f("April to June 2026")])).toMatchObject({ year: null, yearBefore: null, quarterBefore: null });
  });
});

describe("schools", () => {
  // Lines of the ONS's file on pupils who are often absent, and one for each other council.
  const real = `areacd,areanm,period,value
E06000023,"Bristol, City of",2023-08-01/P1Y,24.79262
E06000023,"Bristol, City of",2024-08-01/P1Y,22.23007
E08000016,Barnsley,2023-08-01/P1Y,22.0072
E08000016,Barnsley,2024-08-01/P1Y,18.55295
E10000024,Nottinghamshire,2024-08-01/P1Y,16.64483
E92000001,England,2023-08-01/P1Y,19.950039999999998
E92000001,England,2024-08-01/P1Y,18.14307`;
  const there = ["city-of-bristol", "barnsley", "nottinghamshire", "isles-of-scilly"];
  const others = english.filter((c) => c.kind !== "district" && !there.includes(c.id)).map((c) => `${c.gss},"${c.name}",2024-08-01/P1Y,20`);
  const file = (from: string) => [from, ...others].join("\r\n");

  it("reads the latest school year and the one before, beside England's", () => {
    const f = localStatistic(file(real));
    expect(f).toMatchObject({ period: "2024/25", before: "2023/24", beside: { england: [18.14307, 19.950039999999998] } });
    expect(f.councils["city-of-bristol"]).toEqual({ now: 22.23007, then: 24.79262, beside: "england" });
    expect(f.councils.barnsley.now).toBe(18.55295);
    expect(f.councils.nottinghamshire).toEqual({ now: 16.64483, then: null, beside: "england" });
    // A place with no line is a gap, and districts don't run schools.
    expect(f.councils["isles-of-scilly"]).toEqual({ now: null, then: null, beside: null });
    expect(Object.keys(f.councils).sort()).toEqual(runs("county"));
  });

  it("sets nothing beside a year when nothing was counted the year before", () => {
    const f = localStatistic(file(real.replaceAll("2023-08-01", "2022-09-01")));
    expect(f).toMatchObject({ period: "2024/25", before: null, beside: { england: [18.14307, null] } });
    expect(f.councils.barnsley.then).toBeNull();
  });

  it("refuses a file that has lost its councils, its headings or England", () => {
    expect(() => localStatistic(real)).toThrow("only 3 councils have a figure");
    expect(() => localStatistic(file(real.replace("areacd", "code")))).toThrow("unknown headings");
    expect(() => localStatistic(file(real.replaceAll("E92000001", "W92000004")))).toThrow("no year with a figure for England");
  });
});

describe("the condition of the roads", () => {
  const road = (gss: string) => [gss, "", "", ...Array(17).fill("1"), "5", "6", "[z]"];
  const a = roadCondition([real["roads-notes"], padded("roads-a", road)], "RDC0120_A_Road_and_Motorway");

  it("gives each council's latest two years beside England's", () => {
    expect(a).toMatchObject({ period: "2025-26", before: "2024-25", beside: { england: [4, 4] } });
    expect(a.councils.kent).toEqual({ now: 7, then: 4, beside: "england" });
    expect(a.councils.slough).toEqual({ now: null, then: 7, beside: "england" });
    expect(Object.keys(a.councils).sort()).toEqual(runs("county"));
  });

  it("never sets a figure beside others where the roads were checked another way", () => {
    expect(a.councils.nottinghamshire).toEqual({ now: 4, then: null, beside: null, note: "other-method" });
    // Only the years before were checked another way.
    expect(a.councils.cambridgeshire).toEqual({ now: 3, then: null, beside: "england", note: "other-method-before" });
    expect(noteColumns("[8] applies to U67 and V67, [r] applies to T67", "8")).toEqual([20, 21]);
    expect(noteColumns("[18] applies to V67", "8")).toEqual([]);
    expect(noteColumns("[z]", "8")).toEqual([]);
  });

  it("refuses a table that has lost its councils or its headings", () => {
    expect(() => roadCondition([real["roads-a"]], "RDC0120_A_Road_and_Motorway")).toThrow(Unread);
    expect(() => roadCondition([{ name: "RDC0130", rows: [["Code"]] }], "RDC0130")).toThrow('no heading "ONS Area Code"');
    expect(() => roadCondition([], "RDC0130")).toThrow(Unread);
  });
});

describe("waste from homes", () => {
  // Every other council collects 100 tonnes, recycles 40 and leaves 500 kg for each of its 120 homes.
  const type = (kind: string) => (kind === "district" ? "Collection" : kind === "county" ? "Disposal" : "Unitary");
  const [three, one] = [real["waste-3"], real["waste-1"]];
  const there = new Set(three.rows.map((r) => englishCouncil(r[2])));
  for (const id of ["cambridge", "south-cambridgeshire", "babergh"]) there.add(id);
  const others = english.filter((c) => !there.has(c.id));
  const sheets: Sheet[] = [
    { name: three.name, rows: [...three.rows, ...["2023-24", "2024-25"].flatMap((y) => others.map((c) => [y, "", c.gss!, c.name, type(c.kind), "500", "0.4"]))] },
    { name: one.name, rows: [...one.rows, ...["2023-24", "2024-25"].flatMap((y) => others.map((c) => [y, "", c.name, "100", "40", "60"]))] },
  ];
  const recycled = householdWaste(sheets, "recycled");
  const left = householdWaste(sheets, "left");

  it("sets a council that deals with all its waste beside England", () => {
    expect(recycled).toMatchObject({ period: "2024-25", before: "2023-24" });
    expect(recycled.beside.england).toEqual([42, 42.3]);
    expect(left.beside.england).toEqual([513.3, 510.9]);
    expect(recycled.councils.barnsley.beside).toBe("england");
    expect(recycled.councils.barnsley.now).toBeCloseTo(45.7);
    expect(left.councils.barnsley).toEqual({ now: 470.7, then: 481.1, beside: "england" });
  });

  it("sets one that only collects beside others that only collect, and says so", () => {
    expect(recycled.councils.ashfield).toMatchObject({ beside: "district", note: "own-collection" });
    expect(recycled.councils.bolton).toMatchObject({ beside: "metropolitan-shared", note: "own-collection" });
    expect(recycled.councils.camden).toMatchObject({ beside: "london-borough-shared", note: "own-collection" });
    // Bolton is the only one of its kind here, so its group's figures are worked out from its own tonnages alone.
    expect(recycled.beside["metropolitan-shared"]![0]).toBeCloseTo((100 * 42970) / 89007);
    expect(left.beside["metropolitan-shared"]![0]).toBeCloseTo(357.4);
    // The three real rows, one of them for two councils, and the made-up ones.
    const [tonnes, kept] = [[46323, 104592, 74230], [16033, 49925, 31029]];
    const made = others.filter((c) => c.kind === "district").length;
    expect(recycled.beside.district![0]).toBeCloseTo((100 * (kept.reduce((x, y) => x + y) + 40 * made)) / (tonnes.reduce((x, y) => x + y) + 100 * made));
  });

  it("gives two councils that send one figure the same one, with a note", () => {
    expect(recycled.councils.cambridge).toEqual(recycled.councils["south-cambridgeshire"]);
    expect(recycled.councils.cambridge).toMatchObject({ note: "with-cambridge" });
    expect(left.councils.babergh).toEqual({ now: 456.3, then: 461.4, beside: "district", note: "with-babergh" });
    expect(left.councils["mid-suffolk"]).toEqual(left.councils.babergh);
  });

  it("has nothing for a county council, which doesn't collect", () => {
    expect(recycled.councils.nottinghamshire).toBeUndefined();
  });
});

describe("homelessness", () => {
  const ended = (gss: string, _kind: string, name: string) => [gss, name, "100", "50", "", ""];

  it("works out how many households found or kept a home, and leaves a gap where too few were helped", () => {
    const rows = padded("p1", ended);
    const few: Sheet = { ...rows, rows: rows.rows.map((r) => (r[1] === "Ashfield" ? ["E07000170", "Ashfield", "19", "10"] : r)) };
    const f = homelessnessEnded([rows], [padded("p1-before", ended)], "P1", "2024-25", "2023-24");
    expect(f.beside.england![0]).toBeCloseTo((100 * 74600) / 143710);
    expect(f.councils.ashfield.now).toBeCloseTo((100 * 163) / 286);
    expect(f.councils.ashfield.then).toBeCloseTo((100 * 138) / 249);
    expect(f.councils.camden.now).toBeNull();
    expect(homelessnessEnded([few], null, "P1", "2024-25", "2023-24")).toMatchObject({ before: null, councils: { ashfield: { now: null, then: null } } });
    expect(homelessnessEnded([padded("r1", ended)], null, "R1", "2024-25", null).councils.ashfield.now).toBeCloseTo((100 * 72) / 325);
  });

  it("reads households in temporary housing from both of the layouts in use", () => {
    const now = padded("ta1", (gss, _k, name) => [gss, name, "50", "50", "1", ""]);
    const then = padded("ta1-before", (gss, _k, name) => [gss, name, "50", "50", "1", ""]);
    const f = temporaryHousing([now], [then], "20260630", "20250630");
    expect(f.beside.england![0]).toBeCloseTo(5.53, 2);
    expect(f.beside.england![1]).toBeCloseTo(5.38, 2);
    expect(f.councils.slough.now).toBeCloseTo(28.67, 2);
    expect(f.councils.dudley.now).toBeNull();
    expect(f.councils.barnsley.now).toBeCloseTo(0.51, 2);
  });
});

describe("what people who use a service said", () => {
  const said = (gss: string) => [gss, ...Array(10).fill("5")];

  it("gives the last two surveys with the margin of error, and skips the years carers weren't asked", () => {
    const users = careSatisfaction([padded("care-1d", said)], "Table_1d");
    expect(users).toMatchObject({ period: "2025-26", before: "2024-25", beside: { england: [64.8, 65.1] } });
    expect(users.councils.kent).toEqual({ now: 66.3, then: 66.8, beside: "england", margin: 4.9 });
    const carers = careSatisfaction([padded("care-1e", said)], "Table_1e");
    expect([carers.period, carers.before]).toEqual(["2025-26", "2023-24"]);
    expect(carers.beside.england).toEqual([38.2, 36.7]);
  });

  it("refuses a table that has been numbered again", () => {
    const { rows } = padded("care-1d", said);
    expect(() => careSatisfaction([{ name: "Table_1d", rows: [["Table 1d: control over daily life"], ...rows.slice(1)] }], "Table_1d")).toThrow("isn't about satisfaction");
  });

  it("sets a council landlord beside the one in the middle, and leaves out one that isn't a council", () => {
    const pad = (key: string, cells: (i: number) => string[]): Sheet => {
      const own = ["ashfield", "babergh", "barnsley", "camden", "cheltenham", "gosport", "kingston-upon-hull", "stockport"];
      const more = english.filter((c) => c.kind !== "county" && !own.includes(c.id)).slice(0, 130);
      return { ...real[key], rows: [...real[key].rows, ...more.map((c, i) => [c.name, "LA", ...cells(i)])] };
    };
    const f = landlords([pad("tsm-said", (i) => ["3", String(60 + i / 10)])], "satisfied", "2025-26");
    expect(f.councils.ashfield).toMatchObject({ now: 79.7, then: null, beside: "landlord" });
    expect(f.councils.ashfield.margin).toBeCloseTo(2.97, 2);
    expect(Object.keys(f.councils)).toHaveLength(138);
    const shares = Object.values(f.councils).map((c) => c.now!).sort((a, b) => a - b);
    expect(f.beside.landlord![0]).toBeCloseTo((shares[Math.floor((shares.length - 1) / 2)] + shares[Math.ceil((shares.length - 1) / 2)]) / 2);
    expect(f.unmatched).toEqual([]);
    const homes = landlords([pad("tsm-homes", () => ["2"])], "not-decent", "2025-26");
    expect([homes.councils.babergh.now, homes.councils.gosport.now, homes.councils.stockport.now]).toEqual([12, null, 0]);
    expect(homes.councils.babergh.margin).toBeUndefined();
  });
});

describe("spending for each person", () => {
  const people = population([padded("people", (gss, _k, name) => [gss, name, "", "100000"])]);
  const line = (key: string) => ENGLISH_SPENDING_LINES.find((l) => l.key === key)!;
  /** Every other council spends 3 million on each line, takes in 1 million and is left with 2 million. */
  const money = (key: string) => padded(key, (gss, _k, name) => [gss, name, ...Array(Math.max(...real[key].rows.map((r) => r.length)) - 2).fill(["3000", "1000", "2000"]).flat().slice(0, Math.max(...real[key].rows.map((r) => r.length)) - 2)]);
  const read = (sheet: string, key: string) => spendingPerPerson(money(sheet), line(key).tier, line(key).lines, people);

  it("knows how many people live in each council's area", () => {
    expect([people.get("kent"), people.get("barnsley"), people.size]).toEqual([1652769, 252784, 317]);
    expect(() => population([real.people])).toThrow(Unread);
  });

  it("gives it after income and before, beside the councils of the same kind", () => {
    const care = read("rsx", "spend-social-care");
    expect(care).toMatchObject({ period: "2025-26", before: null });
    const kent = care.councils.kent;
    expect(kent.beside).toBe("county");
    expect(kent.now).toBeCloseTo(727, 0);
    expect(kent.gross!).toBeGreaterThan(kent.now!);
    // Two lines of 2 million each for 100,000 people.
    expect(care.councils.cornwall).toMatchObject({ now: 40, gross: 60, beside: "unitary" });
  });

  it("shows a council whose income covered nearly all of it, with what it spent before that", () => {
    const { now, gross } = read("ro2", "spend-roads").councils["blackburn-with-darwen"];
    expect(now).toBeCloseTo(0.09, 2);
    expect(gross).toBeCloseTo(28.13, 2);
  });

  it("treats a return that hasn't come, or has nothing on any of the lines, as a gap and never as nothing spent", () => {
    const streets = read("ro5", "spend-streets");
    expect(streets.councils.havant).toEqual({ now: null, then: null, beside: "district", note: "nothing-entered" });
    expect(streets.councils.dudley).toEqual({ now: null, then: null, beside: "metropolitan" });
    // Neither is in what the others are set beside.
    const met = english.filter((c) => c.kind === "metropolitan" && !["barnsley", "bolton", "dudley"].includes(c.id)).length;
    const own = ["barnsley", "bolton"].reduce((all, id) => all + streets.councils[id].now! * people.get(id)!, 0);
    expect(streets.beside.metropolitan![0]).toBeCloseTo((own + 2_000_000 * met) / (100_000 * met + people.get("barnsley")! + people.get("bolton")!));
  });

  it("sets the City of London beside the boroughs without counting it among them", () => {
    const streets = read("ro5", "spend-streets");
    expect(streets.beside["city-corporation"]).toEqual(streets.beside["london-borough"]);
    expect(streets.councils["city-of-london"].beside).toBe("city-corporation");
  });
});
