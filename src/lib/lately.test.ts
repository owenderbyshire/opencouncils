import { describe, expect, it } from "vitest";
import { addDays } from "./forward-plan";
import { spellFor } from "./lately";

const today = "2027-01-04";
/** So many councils whose latest decision was so many days ago. */
const councils = (n: number, daysAgo: number) => Array<string>(n).fill(addDays(today, -daysAgo));

describe("how far back lately goes", () => {
  it("is a fortnight in most weeks", () => {
    expect(spellFor([...councils(30, 13), ...councils(80, 27)], today)).toBe(14);
  });
  it("goes back further when few councils have met", () => {
    expect(spellFor([...councils(4, 13), ...councils(80, 14)], today)).toBe(28);
    expect(spellFor([...councils(4, 13), ...councils(20, 27), ...councils(80, 28)], today)).toBe(42);
  });
  it("stops at six weeks, however little was decided", () => {
    expect(spellFor(councils(3, 41), today)).toBe(42);
    expect(spellFor([], today)).toBe(42);
  });
});
