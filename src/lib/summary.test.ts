import { describe, expect, it } from "vitest";
import { SAYS_NONE_SQL, saysNone, saysOnlyNone } from "./summary";

describe("a line that says there was no decision", () => {
  const ONLY = ["No decision was recorded.", "The minute records no resolution.", "The minutes record no decision on this item.", "The minute does not record a decision.", "No formal decision was taken"];
  const MORE = [
    "No formal decision is recorded. Members asked for a report in March.",
    "No formal decision could be taken because the meeting was not quorate.",
    "The minute records no decision on these updates. It notes that the group will meet again.",
  ];
  const DECIDED = ["Cabinet approved the budget.", "Cabinet took no decision on the site, and asked for a report.", "The minutes were agreed.", "", null, undefined];
  it("is known, with or without more after it", () => {
    for (const s of [...ONLY, ...MORE]) expect(saysNone(s), s).toBe(true);
    for (const s of DECIDED) expect(saysNone(s), String(s)).toBe(false);
  });
  it("is told from one that goes on to say something", () => {
    for (const s of ONLY) expect(saysOnlyNone(s), s).toBe(true);
    for (const s of [...MORE, ...DECIDED]) expect(saysOnlyNone(s), String(s)).toBe(false);
  });
  it("has the same words for the database, with its own sign for the edge of one", () => {
    expect(SAYS_NONE_SQL).not.toContain("\\b");
    expect(SAYS_NONE_SQL.replaceAll("\\y", "\\b")).toBe("^(no (formal |recorded |specific |substantive )?(decisions?|resolutions?|recommendations?)\\b|the minutes? (records? no|do(es)? not (record|give|state))\\b)");
  });
});
