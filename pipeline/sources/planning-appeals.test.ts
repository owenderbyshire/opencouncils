import { describe, expect, it } from "vitest";
import { appealAuthority } from "../jobs/planning-appeals";
import { countAppeals, excelDay } from "./planning-appeals";

const HEAD = ["Case Number", "Type of Casework", "LPA Name", "Decision Date", "Decision", "ONS Local Authority Code"];
// 45992 is 1 December 2025.
const row = (kind: string, decision: string, day = "45992", name = "Leeds City Council", code = "E08000035") => ["1", kind, name, day, decision, code];

describe("planning appeals", () => {
  it("reads Excel's dates", () => {
    expect(excelDay("45992")).toBe("2025-12-01");
    expect(excelDay("n/a")).toBeNull();
  });
  it("counts appeals allowed and dismissed in the year, home projects apart, and nothing else", () => {
    const rows = [row("Householder (HAS)", "Allowed"), row("Householder (HAS)", "Split Decision"), row("Planning Appeal", "Dismissed"), row("Planning Appeal", "Invalid"), row("Enforcement Notice", "Allowed"), row("Planning Appeal", "Allowed", "45900")];
    expect(countAppeals([{ name: "Data", rows: [["Notes"], HEAD, ...rows], links: {} }], "2025-11-01", "2026-10-31")).toEqual([{ name: "Leeds City Council", code: "E08000035", homes: [1, 0], others: [0, 1] }]);
  });
  it("gives each authority its own appeals, by its official code first", () => {
    const of = (name: string, code: string) => appealAuthority({ name, code });
    // The park and the council beside it have nearly the same name.
    expect(of("New Forest", "E26000009")).toBe("new-forest-national-park");
    expect(of("New Forest District Council", "E07000091")).toBe("new-forest");
    expect(of("Peak District", "E26000006")).toBe("peak-district-national-park");
    expect(of("Kirklees Metropolitan Council", "E08000034")).toBe("kirklees");
    // Older cases of councils that have since merged.
    expect(of("Buckinghamshire Council - Aylesbury Area *", "E07000004")).toBe("buckinghamshire");
    expect(of("Eden District Council *", "E07000030")).toBe("westmorland-and-furness");
    // A blank or mistyped code falls back to the name.
    expect(of("North Northamptonshire", "E03000061")).toBe("north-northamptonshire");
    expect(of("Middlesborough Development Corporation", "")).toBe("middlesbrough-development-corporation");
  });
  it("leaves out county councils, and a name and code that disagree", () => {
    expect(appealAuthority({ name: "Essex County Council", code: "E10000012" })).toBeNull();
    expect(appealAuthority({ name: "Leeds City Council", code: "E08000034" })).toBeNull();
  });
  it("says so when the file has changed", () => {
    expect(() => countAppeals([{ name: "Data", rows: [["Something", "else"]], links: {} }], "2025-11-01", "2026-10-31")).toThrow(/LPA Name/);
  });
});
