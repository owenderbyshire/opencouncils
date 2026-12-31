import { describe, expect, it } from "vitest";
import { electionDayOver, measureProblems, periodStartYear, runsOn } from "./checks";

describe("figure checks", () => {
  it("reads the start year of a period", () => {
    expect(periodStartYear("2025-26")).toBe(2025);
    expect(periodStartYear("2026-10-01")).toBe(2026);
    expect(periodStartYear("Q3")).toBeNull();
  });
  it("passes figures inside their range", () => {
    expect(measureProblems("x", "percent", { cardiff: [{ period: "2025-26", value: 87.5 }] }, "2026-11-02")).toEqual([]);
    expect(measureProblems("x", "share", { cardiff: [{ period: "2025-26", value: 0.4 }] }, "2026-11-02")).toEqual([]);
    expect(measureProblems("x", "money", { cardiff: [{ period: "2025-26", value: -4000 }] }, "2026-11-02")).toEqual([]);
  });
  it("flags shares outside 0 to 100, negative counts and future periods", () => {
    expect(measureProblems("x", "percent", { cardiff: [{ period: "2025-26", value: 104 }] }, "2026-11-02")).toHaveLength(1);
    expect(measureProblems("x", "share", { cardiff: [{ period: "2025-26", value: 40 }] }, "2026-11-02")).toHaveLength(1);
    expect(measureProblems("x", "count", { cardiff: [{ period: "2025-26", value: -1 }] }, "2026-11-02")).toHaveLength(1);
    expect(measureProblems("x", "count", { cardiff: [{ period: "2027-28", value: 5 }] }, "2026-11-02")).toHaveLength(1);
    expect(measureProblems("x", "count", { cardiff: [{ period: "2026-12-01", value: 5 }] }, "2026-11-02")).toHaveLength(1);
  });
});

// The places and addresses below are made up: this repository is public.
describe("names that run on", () => {
  it("passes real kinds of name", () => {
    for (const name of ["Ward 1 - Example", "St. Mary's & Example (North)", "Example Quay, Example-by-Sea", "Example Town: Upper and Lower Example", "Siân O'Example-Jones", "Example with Lower Example and Example St John"]) expect(runsOn(name), name).toBe(false);
  });
  it("finds an address, an email address or a label after a name", () => {
    for (const name of ["Example Quay Address: 1 Made Up Street", "Example Quay Home Telephone: 00000", "Example Quay 1 Made Up Street AB1 2CD", "Example Quay AB12 3CD", "Example Quay someone@council.example", "Example Quay ".repeat(8)]) expect(runsOn(name), name).toBe(true);
  });
});

describe("electionDayOver", () => {
  it("speaks up the day after, and not before", () => {
    expect(electionDayOver("2027-05-06", "2026-12-30")).toBeNull();
    expect(electionDayOver("2027-05-06", "2027-05-06")).toBeNull();
    expect(electionDayOver("2027-05-06", "2027-05-07")).toContain("set the next ELECTION_DAY");
  });
});
