import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Sheet } from "../lib/ods";
import { amount, englandFile, parseEngland, parseNiRates, parseWales, walesFile } from "./council-tax";

// Headings and rows as the 2026-27 spreadsheet holds them (a heading cell runs over two lines).
const sheets: Sheet[] = [
  {
    name: "Table_7",
    links: {},
    rows: [
      ["Table 7: Average area Band D council tax and the annual percentage change by area of authority, 2022 to 2023 to 2026 to 2027 [note p] [note q]"],
      ["Year", "England £", "England change %"],
      ["2025 to 2026", "2,280", "5.0"],
      ["2026 to 2027", "2,392", "4.9"],
    ],
  },
  {
    name: "Table_8a",
    links: {},
    rows: [
      ["Table 8a: 2026 to 2027 Council tax (average Band D) and percent change on 2025 to 2026: London boroughs, metropolitan districts and unitary authorities"],
      ["This worksheet contains 1 table."],
      [
        "E-code",
        "ONS Code",
        "Authority",
        "Class",
        "Region",
        "Area",
        "Average council tax for the authority including adult social care, excluding parish precepts (Band D)\n£",
        "Percentage change of average council tax for the authority including adult social care, excluding parish precepts (Band D) %",
        "Average council tax for the authority including adult social care and parish precepts (Band D)\n£",
        "Percentage change of Average council tax for the authority including adult social care and parish precepts (Band D)\n%",
      ],
      ["E5011", "E09000007", "Camden", "ILB", "L", "Inner London", "1,697.04", "4.99", "1,697.04", "4.99"],
      ["E2701", "E06000014", "York", "UA", "YH", "[z]", "1,817.43", "4.99", "1,834.67", "5.01"],
    ],
  },
  {
    name: "Table_8b",
    links: {},
    rows: [
      ["Table 8b: 2026 to 2027 Council tax (average Band D) and percent change on 2025 to 2026: shire counties"],
      ["This worksheet contains 1 table."],
      ["E-code", "ONS Code", "Authority", "Region", "Average council tax for the authority including adult social care precept (Band D)\n£", "Percentage change for average council tax for the authority including adult social care precept (Band D)\n%", "Adult social care element of average (Band D) council tax\n£"],
      ["E0521", "E10000003", "Cambridgeshire", "E", "1,785.42", "4.99", "34.01"],
    ],
  },
  {
    name: "Table_8c",
    links: {},
    rows: [
      ["Table 8c: 2026 to 2027 Council tax (average Band D), percent change and amount change on 2025 to 2026: shire districts"],
      ["This worksheet contains 1 table."],
      [
        "E-code",
        "ONS Code",
        "Authority",
        "Region",
        "Area",
        "Average council tax for the authority excluding parish precepts (Band D)\n£",
        "Average council tax for the authority excluding parish precepts (Band D)\n£ change on 2025-26",
        "Average council tax for the authority excluding parish precepts (Band D)\n% change on 2025-26",
        "Average council tax for the authority including parish precepts (Band D)\n£",
      ],
      ["E0533", "E07000010", "Fenland", "E", "Cambridgeshire", "253.35", "-1.44", "-0.57", "309.79"],
      ["E0532", "E07000009", "East Cambridgeshire", "E", "Cambridgeshire", "142.14", "0.00", "0.00", "257.23"],
    ],
  },
  {
    name: "Table_9",
    links: {},
    rows: [
      ["Table 9: Area council tax for a dwelling occupied by two adults by band 2026 to 2027 [note p] [note ac]"],
      ["This worksheet contains 1 table. The data in this table are reported in pounds (£)."],
      ["E Code", "ONS Code", "Authority", "Region", "Class", "Area", "Band A", "Band B", "Band C", "Band D", "Band E", "Band F", "Band G", "Band H", "Notes"],
      ["E5011", "E09000007", "Camden", "L", "ILB", "Inner London", "1,471.70", "1,716.98", "1,962.27", "2,207.55", "2,698.12", "3,188.68", "3,679.25", "4,415.10"],
      ["E0533", "E07000010", "Fenland", "E", "SD", "Cambridgeshire", "1,600.00", "1,800.00", "2,100.00", "[x]", "2,900.00"],
      [""],
    ],
  },
];

describe("England's council tax tables", () => {
  const got = parseEngland(sheets);
  const row = (code: string) => got.rows.find((r) => r.code === code);

  it("reads the year and England's published average", () => {
    expect(got.year).toBe("2026-27");
    expect(got.average).toBe(2392);
  });

  it("joins the area bill to the council's own part and its rise", () => {
    expect(row("E09000007")).toEqual({ code: "E09000007", name: "Camden", area: 2207.55, own: 1697.04, ownChange: 4.99 });
  });

  it("gives a county its own part and no area bill", () => {
    expect(row("E10000003")).toEqual({ code: "E10000003", name: "Cambridgeshire", area: null, own: 1785.42, ownChange: 4.99 });
  });

  it("takes a district's percentage change, not the change in pounds, and keeps a fall and a freeze", () => {
    expect(row("E07000010")?.ownChange).toBe(-0.57);
    expect(row("E07000009")).toMatchObject({ own: 142.14, ownChange: 0 });
  });

  it("leaves a withheld figure empty", () => {
    expect(row("E07000010")?.area).toBeNull();
    expect(row("E06000014")?.area).toBeNull();
  });

  it("gives nothing for a workbook without the tables", () => {
    expect(parseEngland([{ name: "Notes", links: {}, rows: [["Notes"]] }])).toEqual({ year: null, average: null, rows: [] });
  });
});

describe("amount", () => {
  it("reads money and leaves markers empty", () => {
    expect(amount("1,697.04")).toBe(1697.04);
    expect(amount("0.004425")).toBe(0.004425);
    expect(amount("[z]")).toBeNull();
    expect(amount("")).toBeNull();
    expect(amount(undefined)).toBeNull();
  });
});

describe("englandFile", () => {
  it("finds the spreadsheet of tables 1 to 9 among the page's files", () => {
    const body = { details: { documents: ['<a href="https://assets.publishing.service.gov.uk/media/6a02/Table_10_2026-27.ods">', '<a href="https://assets.publishing.service.gov.uk/media/69de/Tables_1-9_2026-27.ods">'] } };
    expect(englandFile(body)).toBe("https://assets.publishing.service.gov.uk/media/69de/Tables_1-9_2026-27.ods");
    expect(englandFile({})).toBeNull();
  });
});

describe("Northern Ireland's rate poundages", () => {
  const html = readFileSync(new URL("../fixtures/council-tax-ni-rates.html", import.meta.url), "utf8");
  const got = parseNiRates(html);

  it("reads the year from the heading and a row for each council", () => {
    expect(got.year).toBe("2026-27");
    expect(got.rows).toHaveLength(11);
    expect(got.rows[0]).toEqual({ name: "Antrim & Newtownabbey", district: 0.004425, regional: 0.005559 });
  });

  it("gives nothing when the table has lost its domestic columns", () => {
    expect(parseNiRates("<h2>Poundages 2026 to 2027</h2><table><tr><th>Council area</th><th>Other</th></tr><tr><td>Belfast</td><td>1</td></tr></table>").rows).toEqual([]);
    expect(parseNiRates("<p>No table</p>")).toEqual({ year: null, rows: [] });
  });
});

describe("Wales's council tax tables", () => {
  // Rows as the 2026-27 spreadsheet holds them, unrounded.
  const wales: Sheet[] = [
    { name: "Cover_sheet", links: {}, rows: [["Council tax levels in Wales, financial year 2026-27"]] },
    {
      name: "Table1",
      links: {},
      rows: [
        ["Table 1: Breakdown of band D and average per dwelling council tax in Wales, financial year 2026-27 (£)"],
        ["Authority", "Overall average band D", "County council element", "Community council element", "Police authority element", "Average per dwelling"],
        ["Isle of Anglesey", "2260.7300022224313", "1792.9810939258728", "69.498906074127362", "398.25000222243119", "2186.8036708246509"],
        ["Cardiff", "2013.1799999999998", "1603.7225760974047", "4.3174239025953218", "405.14", "2049.9731613256859"],
        ["Wales average", "2283.0844745918507", "1830.6161748621328", "52.473839177781635", "399.99446055193636", "2074.9588995212575"],
      ],
    },
    {
      name: "Table2",
      links: {},
      rows: [
        ["Table 2: Changes to average band D council tax"],
        ["Authority", "Band D 2025-26 £", "Band D 2026-27 £", "Overall increase £", "County increase [Note 1] £", "Police increase £", "Overall % increase", "County  % increase [Note 1]", "Police % increase", "Police authority area"],
        ["Isle of Anglesey", "2143.9399594383226", "2260.7300022224313", "116.79004278410866", "90.685786552000764", "26.100042784108496", "5.4474493219812814", "5.118307474146877", "7.0133133491404154", "North Wales"],
        ["Wales average", "2169.7069210277423", "2283.0844745918507", "113.37755356410844", "86.932109019243853", "26.445444544864472", "5.2254778037212501", "4.8398923488992107", "7.0795112318978282"],
      ],
    },
  ];
  const got = parseWales(wales);

  it("reads the year, the Wales average and each council's bill with its own part", () => {
    expect(got.year).toBe("2026-27");
    expect(got.average).toBeCloseTo(2283.08, 2);
    expect(got.rows).toHaveLength(2);
    expect(got.rows[0]).toEqual({ name: "Isle of Anglesey", area: 2260.7300022224313, own: 1792.9810939258728, areaChange: 5.4474493219812814 });
  });

  it("leaves the rise empty for a council table 2 does not list", () => {
    expect(got.rows[1]).toMatchObject({ name: "Cardiff", areaChange: null });
  });

  it("gives nothing for a workbook without table 1", () => {
    expect(parseWales([wales[0]])).toEqual({ year: null, average: null, rows: [] });
  });

  it("finds the spreadsheet on the statistics page", () => {
    const file = "https://gov.wales/sites/default/files/statistics-and-research/2026-03/council-tax-levels-april-2026-march-2027-153478.xlsx";
    expect(walesFile(`<a href="${file}">Council tax levels</a>`)).toBe(file);
    expect(walesFile("<p>Nothing here</p>")).toBeNull();
  });
});
