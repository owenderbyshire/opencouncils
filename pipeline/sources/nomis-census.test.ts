import { describe, expect, it } from "vitest";
import { CENSUS_MEASURES, share } from "./nomis-census";

describe("census shares", () => {
  // Adamsdown, Cardiff (W05001270): TS054 counts as Nomis publishes them.
  const tenure = new Map([["0", 4112], ["1001", 1238], ["1003", 1020]]);
  it("works a share out from published counts", () => {
    expect(share(tenure, { codes: ["1001"] })).toBe(30.1);
    expect(share(tenure, { codes: ["1001", "1003"] })).toBe(54.9);
  });
  it("counts everything but the named categories when asked", () => {
    expect(share(new Map([["0", 4112], ["1", 1587]]), { codes: ["1"], others: true })).toBe(61.4);
  });
  it("gives no figure without a total or a category", () => {
    expect(share(new Map([["1001", 5]]), { codes: ["1001"] })).toBeNull();
    expect(share(tenure, { codes: ["9"] })).toBeNull();
    expect(share(undefined, { codes: ["1"] })).toBeNull();
  });
  it("reads no table about who people are", () => {
    expect(CENSUS_MEASURES.some((m) => /ethnic|religion|birth|identity|passport/i.test(m.table))).toBe(false);
  });
});
