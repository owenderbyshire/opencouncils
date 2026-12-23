import { describe, expect, it } from "vitest";
import { countAppeals, excelDay } from "./planning-appeals";

const HEAD = ["Case Number", "Type of Casework", "LPA Name", "Decision Date", "Decision"];
// 45992 is 1 December 2025.
const row = (kind: string, decision: string, day = "45992", name = "Leeds City Council") => ["1", kind, name, day, decision];

describe("planning appeals", () => {
  it("reads Excel's dates", () => {
    expect(excelDay("45992")).toBe("2025-12-01");
    expect(excelDay("n/a")).toBeNull();
  });
  it("counts appeals allowed and dismissed in the year, home projects apart, and nothing else", () => {
    const rows = [row("Householder (HAS)", "Allowed"), row("Householder (HAS)", "Split Decision"), row("Planning Appeal", "Dismissed"), row("Planning Appeal", "Invalid"), row("Enforcement Notice", "Allowed"), row("Planning Appeal", "Allowed", "45900")];
    expect(countAppeals([{ name: "Data", rows: [["Notes"], HEAD, ...rows], links: {} }], "2025-11-01", "2026-10-31")).toEqual([{ name: "Leeds City Council", homes: [1, 0], others: [0, 1] }]);
  });
  it("says so when the file has changed", () => {
    expect(() => countAppeals([{ name: "Data", rows: [["Something", "else"]], links: {} }], "2025-11-01", "2026-10-31")).toThrow(/LPA Name/);
  });
});
