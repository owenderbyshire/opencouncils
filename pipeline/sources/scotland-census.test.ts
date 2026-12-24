import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { councilOfArea, countOf, SCOTTISH_MEASURES, scottishCouncils, scottishWards, sumByWard, wardOfArea } from "./scotland-census";

const INDEX = "OA2022,CA2019,EW2022\nS00135307,S12000033,S13002835\nS00135308,S12000033,S13002835\nS00135309,S12000033,S13002836\n";
// The first rows of UV404 as published.
const TENURE = `Scotland's Census 2022 - National Records of Scotland
Table UV404 - Household tenure - Households
All occupied households
,"All occupied households","Owned: Total","Owned: Owned outright","Owned: Owned with a mortgage or loan","Owned: Shared ownership (part owned and part rented)","Owned: Shared Equity (e.g. LIFT or Help-to-Buy)","Social Rented: Council (LA) or Housing Association/ Registered Social Landlord","Private rented: Total","Private rented: Private landlord or letting agency","Private rented: Other","Lives Rent Free"
"S00135307",62,50,29,18,-,-,-,12,12,-,-
"S00135308",33,20,10,11,-,-,2,7,7,-,-
"S00135309",71,54,30,24,-,-,4,10,10,-,4
`;

/** A table with every column its measures need, 10 in each and 100 in all. */
const plain = (table: string) => {
  const ms = SCOTTISH_MEASURES.filter((m) => m.table === table);
  const cols = [ms[0].total, ...new Set(ms.flatMap((m) => m.columns))];
  return `t\n,${cols.map((c) => `"${c}"`).join(",")}\n${["S00135307", "S00135309"].map((a) => `${a},100${",10".repeat(cols.length - 1)}`).join("\n")}\n`;
};

describe("Scotland's census by ward", () => {
  it("reads a dash as nought and a blank as missing", () => {
    expect([countOf("-"), countOf("1,204"), countOf(""), countOf("x")]).toEqual([0, 1204, null, null]);
  });

  it("adds output areas up to their ward", () => {
    const sums = sumByWard(TENURE, wardOfArea(INDEX), ["All occupied households", "Owned: Owned outright", "Private rented: Total"]);
    expect(Object.fromEntries(sums.get("S13002835")!)).toEqual({ "All occupied households": 95, "Owned: Owned outright": 39, "Private rented: Total": 19 });
    expect(sums.get("S13002836")!.get("Private rented: Total")).toBe(10);
    expect(() => sumByWard(TENURE, wardOfArea(INDEX), ["Not there"])).toThrow(/no column/);
  });

  it("takes the first of a repeated heading, which is all people", () => {
    const t = "x\n,All people,16 - 17,All people,16 - 17\nS00135307,10,4,5,1\n";
    expect(Object.fromEntries(sumByWard(t, wardOfArea(INDEX), ["All people", "16 - 17"]).get("S13002835")!)).toEqual({ "All people": 10, "16 - 17": 4 });
  });

  it("works out shares under the same keys as England and Wales, never deprivation or identity", () => {
    const tables = new Map([...new Set(SCOTTISH_MEASURES.map((m) => m.table))].map((t) => [`${t}.csv`, strToU8(t.startsWith("UV404") ? TENURE : plain(t))]));
    const wards = scottishWards(zipSync(Object.fromEntries(tables)), zipSync({ "i/OA_TO_HIGHER_AREAS.csv": strToU8(INDEX), "i/Electoral Ward 2022 Lookup.csv": strToU8("a,b\nS13002835,Dyce/Bucksburn/Danestone\n") }));
    expect(wards.S13002835.name).toBe("Dyce/Bucksburn/Danestone");
    expect(wards.S13002835.figures).toMatchObject({ owned: 71.6, privateRented: 20, socialRented: 2.1, aged16to24: 30, retired: 10 });
    expect(Object.keys(wards.S13002835.figures)).not.toContain("deprived");
    expect(SCOTTISH_MEASURES.map((m) => m.table).join()).not.toMatch(/ethnic|religion|birth|passport|national identity/i);
  });

  it("adds the same areas up for each council and for Scotland", () => {
    const index = `${INDEX}S00135310,S12000034,S13002843\n`;
    expect(councilOfArea(index).get("S00135309")).toBe("S12000033");
    const tables = Object.fromEntries([...new Set(SCOTTISH_MEASURES.map((m) => m.table))].map((t) => [`${t}.csv`, strToU8(t.startsWith("UV404") ? `${TENURE}"S00135310",10,-,-,-,-,-,10,-,-,-,-\n` : plain(t))]));
    const { councils, nation } = scottishCouncils(zipSync(tables), zipSync({ "i/OA_TO_HIGHER_AREAS.csv": strToU8(index) }));
    // 47 and 54 of its 95 and 71 homes are owned: 122 of 166, and Scotland here has ten more.
    expect(councils.S12000033.figures).toMatchObject({ owned: 73.5, socialRented: 3.6 });
    expect(councils.S12000034.figures).toEqual({ owned: 0, socialRented: 100, privateRented: 0 });
    expect(nation).toMatchObject({ owned: 69.3, socialRented: 9.1 });
    expect(Object.keys(councils)).toHaveLength(2);
  });
});
