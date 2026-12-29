import { describe, expect, it } from "vitest";
import { firstSentence, firstSentences, ONLY_NOTES_SQL, SAYS_NONE_SQL, saysNone, saysOnlyNone } from "./summary";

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

describe("a decision that only takes note of something", () => {
  const onlyNotes = new RegExp(ONLY_NOTES_SQL.replaceAll("\\y", "\\b"), "i");
  it("is told from one that decides something, however it opens", () => {
    for (const s of ["Cabinet noted the report.", "The Leader's oral report was noted.", "The Committee received and noted the forecast for the year."]) expect(onlyNotes.test(s), s).toBe(true);
    for (const s of ["Cabinet approved the budget.", "Cabinet noted the forecast. It agreed the draft council tax scheme.", "Council considered the motion, which was rejected."]) expect(onlyNotes.test(s), s).toBe(false);
  });
});

describe("the start of a text, in whole sentences", () => {
  it("doesn't end at a short form", () => {
    expect(firstSentence("Order 2026 No. 01 was confirmed. It takes effect in May.")).toBe("Order 2026 No. 01 was confirmed.");
    expect(firstSentence("Cabinet met at St. Sample's Hall. It agreed the plan.")).toBe("Cabinet met at St. Sample's Hall.");
    expect(firstSentence("The budget was agreed. It takes effect in April.")).toBe("The budget was agreed.");
    expect(firstSentence("")).toBe("");
    expect(firstSentence(null)).toBe("");
  });
  it("takes as many as fit, and always the first", () => {
    const text = "Cabinet agreed the budget. Council tax goes up by 4%. It also closed the pool.";
    expect(firstSentences(text, 200)).toBe(text);
    expect(firstSentences(text, 60)).toBe("Cabinet agreed the budget. Council tax goes up by 4%.");
    expect(firstSentences(text, 10)).toBe("Cabinet agreed the budget.");
    expect(firstSentences("One sentence with no full stop", 10)).toBe("One sentence with no full stop");
    expect(firstSentences("", 10)).toBe("");
  });
  it("leaves nothing out between two it keeps", () => {
    expect(firstSentences("Short. A very long sentence that doesn't fit in what is left. Short.", 20)).toBe("Short.");
  });
});
