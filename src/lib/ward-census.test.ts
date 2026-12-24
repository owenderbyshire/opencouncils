import { describe, expect, it } from "vitest";
import { censusOf } from "./ward-census";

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
