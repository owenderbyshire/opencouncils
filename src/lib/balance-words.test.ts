import { describe, expect, it, vi } from "vitest";
import { largestFact } from "../../pipeline/jobs/council-briefs";
import { balanceWords } from "./balance-words";
import { balanceOf } from "./largest-group";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

/** What the council's page says. The written overview is given the same words, or the two could disagree side by side. */
function says(seats: Array<[partyId: string, seats: number]>, size?: number): string {
  const rows = seats.map(([partyId, n]) => ({ partyId, label: null, seats: n }));
  const words = balanceWords("en", balanceOf(rows, size)!);
  expect(largestFact(rows, size)).toBe(words);
  return words;
}

describe("balanceWords", () => {
  it("never calls independents a group, or says that they have a majority", () => {
    // "Independent councillors have a majority, with 16 of the 16 seats" (Isles of Scilly, until the end of 2026).
    expect(says([["ind", 16]])).toBe("Independents hold all 16 seats.");
    expect(says([["ind", 20], ["ld", 1]])).toBe("Independents hold most of the seats, 20 of the 21.");
    expect(says([["ind", 13], ["green", 8], ["con", 5]], 31)).toBe("Independents hold 13 of the 31 seats, more than any party. No party has a majority.");
  });
  it("says of a party whether it has a majority", () => {
    expect(says([["con", 30], ["lab", 10]])).toBe("The Conservatives have a majority, with 30 of the 40 seats.");
    expect(says([["lab", 12], ["con", 10], ["ld", 9]])).toBe("Labour is the largest group, with 12 of the 31 seats and no majority.");
    expect(says([["lab", 12], ["con", 12], ["ld", 9]])).toBe("Labour and the Conservatives are level as the largest groups, with 12 of the 33 seats each.");
  });
});
