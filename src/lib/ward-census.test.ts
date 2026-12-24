import { describe, expect, it } from "vitest";
import { censusOf, wardsKept } from "./ward-census";

describe("a ward's census figures", () => {
  const own = { E05000001: { figures: { owned: 60 } } };
  const newer = { E05000001: { figures: { owned: 59 } }, E05016299: { figures: { owned: 79.1 } } };
  it("are the census's own where it has them", () => {
    expect(censusOf("E05000001", own, newer)).toEqual({ census: { owned: 60 }, censusBestFit: false });
  });
  it("are added up from smaller areas for a ward drawn since, and say so", () => {
    expect(censusOf("E05016299", own, newer)).toEqual({ census: { owned: 79.1 }, censusBestFit: true });
  });
  it("are missing for a ward on neither list, or with no official code", () => {
    expect(censusOf("E05099999", own, newer)).toEqual({ census: {}, censusBestFit: false });
    expect(censusOf(null, own, newer)).toEqual({ census: {}, censusBestFit: false });
  });
});

describe("the wards of a map with no official codes yet", () => {
  const names = (n: number, name = (i: number) => `Ward ${i}`) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`ward-${i}`, name(i)]));
  const now = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`W0500000${i}`, `Ward ${i}`]));

  it("stand for the wards of the same name in use now, where nine in ten keep theirs", () => {
    expect(wardsKept(names(10), now(10))).toMatchObject({ "ward-0": "W05000000", "ward-9": "W05000009" });
    const one = wardsKept(names(10, (i) => (i ? `Ward ${i}` : "New")), now(10));
    expect(Object.keys(one)).toHaveLength(9);
    expect(one["ward-0"]).toBeUndefined();
  });
  it("are left alone where more change their names, or where the council has many wards now that the map leaves out", () => {
    expect(wardsKept(names(10, (i) => (i > 1 ? `Ward ${i}` : `New ${i}`)), now(10))).toEqual({});
    expect(wardsKept(names(8), now(10))).toEqual({});
  });
  it("match whatever the accents and marks, and never on a name two wards share", () => {
    expect(wardsKept({ "bethel-a-r-felinheli": "Bethel a'r Felinheli" }, { W05001512: "Bethel a\u2019r Felinheli" })).toEqual({ "bethel-a-r-felinheli": "W05001512" });
    expect(wardsKept({ a: "St James" }, { E05000001: "St. James", E05000002: "St James" })).toEqual({});
  });
  it("are left alone without a map to look in", () => {
    expect(wardsKept(names(3), undefined)).toEqual({});
    expect(wardsKept({}, now(3))).toEqual({});
  });
});
