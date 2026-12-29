import { describe, expect, it } from "vitest";
import { daysNamed, speaksOfPastAsToCome } from "./days-named";

describe("daysNamed", () => {
  const near = "2026-12-21";
  const cases: [string, string[]][] = [
    ["The Cabinet decides on 14 January 2027.", ["2027-01-14"]],
    ["Meetings are on 19 January 2027 and 28 January 2027.", ["2027-01-19", "2027-01-28"]],
    // Without a year, the one nearest to the day it was written.
    ["Decisions are listed for 29 and 30 December.", ["2026-12-30"]],
    ["The Cabinet meets on 6 January.", ["2027-01-06"]],
    ["It was agreed on 9 November.", ["2026-11-09"]],
    // Of a run of days, the last.
    ["The consultation runs from 5 January to 2 February 2027.", ["2027-02-02"]],
    ["It runs from 10 to 14 January.", ["2027-01-14"]],
    // A month, a season or a loose year counts as its last day.
    ["A decision is due in February 2027.", ["2027-02-28"]],
    ["Funding is due to be confirmed in February or March 2028.", ["2028-03-31", "2027-02-28"]],
    ["The budget is set in March.", ["2027-03-31"]],
    ["The office opens in autumn 2026.", ["2026-11-30"]],
    ["A new school opens in early 2028.", ["2028-12-31"]],
    ["It must be done by 2030.", ["2030-12-31"]],
  ];
  it.each(cases)("%s", (text, days) => {
    expect(daysNamed(text, near).sort()).toEqual([...days].sort());
  });

  it("reads no day where none is named", () => {
    for (const text of ["The 2027/28 budget has a gap of £4m.", "Councillors may ask for a review.", "It serves 2,027 homes.", "A plan for 2026-2031 was adopted.", "It was 31 February."]) expect(daysNamed(text, near), text).toEqual([]);
  });
});

describe("speaksOfPastAsToCome", () => {
  const today = "2026-12-23";
  it("finds a day that has passed spoken of as still to come", () => {
    expect(speaksOfPastAsToCome("In England, a new Local Audit Office is due to be established in autumn 2026 to oversee audit.", today)).toBe(true);
    expect(speaksOfPastAsToCome("The ombudsman will use its new code in assessing complaints from April 2026.", today)).toBe(true);
    expect(speaksOfPastAsToCome("The fund is open. Applications are expected by 30 November.", today)).toBe(true);
  });
  it("leaves alone what is still to come, and what has happened", () => {
    for (const text of [
      "The office is due to open in spring 2027.",
      "The Cabinet will decide in December 2026.",
      "On 2 June 2026 the government said that councils will get £3m.",
      "Councils will get £3m, the government said on 2 June 2026.",
      "The review of May 2026 found no plan to close the gap.",
      "The scheme will run from 1 April 2026 to 31 March 2029.",
      "The code will not become mandatory.",
    ])
      expect(speaksOfPastAsToCome(text, today), text).toBe(false);
  });
});
