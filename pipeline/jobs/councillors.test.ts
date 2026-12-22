import { describe, expect, it } from "vitest";
import { looksPartial } from "./councillors";

describe("a list of councillors shorter than the one held", () => {
  it("is kept out when more than a tenth are missing", () => {
    expect(looksPartial(75, 40)).toBe(true);
    expect(looksPartial(75, 67)).toBe(true);
    expect(looksPartial(20, 1)).toBe(true);
  });
  it("is let in for vacancies, for a longer list and for the first read", () => {
    expect(looksPartial(75, 72)).toBe(false);
    expect(looksPartial(20, 17)).toBe(false);
    expect(looksPartial(60, 63)).toBe(false);
    expect(looksPartial(0, 60)).toBe(false);
  });
});
