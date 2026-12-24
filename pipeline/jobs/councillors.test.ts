import { describe, expect, it } from "vitest";
import { looksLikeAnotherCouncils, looksPartial } from "./councillors";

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

describe("looksLikeAnotherCouncils", () => {
  const held = Array.from({ length: 39 }, (_, i) => ({ id: 200 + i, name: `Member ${i}` }));

  it("spots a list of other people (Rushmoor given its county's, 14 December 2026)", () => {
    // The county numbers its own people, and a few sit on both councils under other numbers.
    const county = Array.from({ length: 78 }, (_, i) => ({ id: 200 + i, name: i < 4 ? `Member ${i + 10}` : `County member ${i}` }));
    expect(looksLikeAnotherCouncils(held, county)).toBe(true);
  });

  it("accepts an election that returns a handful, under their old numbers", () => {
    const after = held.map((c, i) => (i < 2 ? c : { id: 400 + i, name: `New member ${i}` }));
    expect(looksLikeAnotherCouncils(held, after)).toBe(false);
  });

  it("accepts the same people under new numbers, when a council moves to a new site", () => {
    expect(looksLikeAnotherCouncils(held, held.map((c) => ({ ...c, id: c.id + 5000 })))).toBe(false);
  });

  it("has nothing to say about a council read for the first time", () => {
    expect(looksLikeAnotherCouncils([], held)).toBe(false);
  });
});
