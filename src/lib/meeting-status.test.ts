import { describe, expect, it } from "vitest";
import { goesAhead, standingOf, typeOfMeeting } from "./meeting-status";

// Every form here was found in 189 councils' calendars on 25 December 2026.
describe("standingOf", () => {
  it.each([
    ["Confirmed", "2027-01-20", "on", null],
    ["New", "2027-01-20", "on", null],
    [null, "2027-01-20", "on", null],
    ["Confirmed; Budget Meeting", "2027-02-20", "on", null],
    ["Provisional", "2027-01-20", "provisional", null],
    ["Provisional; Reserved for call-in", "2027-01-20", "provisional", null],
    ["Confirmed; Provisional", "2027-01-20", "provisional", null],
    ["Cancelled", "2027-01-20", "cancelled", null],
    ["Confirmed; ++CANCELLED++", "2027-01-20", "cancelled", null],
    ["Cancelled; RESCHEDULED FROM 7 DECEMBER 2026", "2026-12-15", "cancelled", null],
    ["Postponed", "2027-01-20", "postponed", null],
    ["Withdrawn", "2027-01-20", "withdrawn", null],
    ["Moved; to 18 February 2027", "2027-01-20", "moved-to", "2027-02-18"],
    ["Moved; to 15th December 2026", "2026-12-16", "moved-to", "2026-12-15"],
    ["Moved; now on 17th March", "2027-03-19", "moved-to", "2027-03-17"],
    ["Moved; Moved to 3 Feb", "2027-01-27", "moved-to", "2027-02-03"],
    ["Moved; MOVED TO 16 FEBRUARY 2027", "2027-03-11", "moved-to", "2027-02-16"],
    ["Moved; rescheduled to 16 December 2026", "2026-12-08", "moved-to", "2026-12-16"],
    ["Moved; Rescheduled - 26 January", "2027-01-13", "moved-to", "2027-01-26"],
    ["Moved; from 28 January 2027", "2027-02-16", "moved-from", "2027-01-28"],
    ["Moved; from 14/01/2027", "2027-01-19", "moved-from", "2027-01-14"],
    ["New; Moved from 27 Jan", "2027-02-03", "moved-from", "2027-01-27"],
    ["Confirmed; Moved from 2 November 2026", "2026-12-07", "moved-from", "2026-11-02"],
    ["Confirmed; RESCHEDULED FROM 9 NOVEMBER 2026", "2026-11-30", "moved-from", "2026-11-09"],
    ["Confirmed; Annual Meeting; Rescheduled from 19th May", "2027-05-26", "moved-from", "2027-05-19"],
    ["Moved", "2026-12-17", "moved", null],
    ["Confirmed; Rearranged", "2027-03-08", "moved", null],
  ])("%s on %s", (status, date, kind, day) => {
    expect(standingOf(status, date)).toEqual({ kind, day });
  });

  it("takes the year nearest to the meeting where the note gives none", () => {
    expect(standingOf("Moved; to 4 January", "2026-12-16").day).toBe("2027-01-04");
    expect(standingOf("Moved; from 16 December", "2027-01-04").day).toBe("2026-12-16");
  });

  it("reads a note that names the meeting's own day as the new entry's", () => {
    expect(standingOf("Moved; to 18 February 2027", "2027-02-18")).toEqual({ kind: "moved", day: null });
  });

  it("isn't misled by a time, a number or a word that only starts like a month", () => {
    expect(standingOf("Moved; to 10.30 am", "2027-02-18").kind).toBe("moved");
    expect(standingOf("Moved; to Committee Room 2", "2027-02-18").kind).toBe("moved");
    expect(standingOf("Moved; to 2 Marketplace", "2027-02-18").kind).toBe("moved");
  });
});

describe("goesAhead", () => {
  it("is false only where the meeting won't be held that day", () => {
    const day = "2027-01-20";
    for (const s of ["Confirmed", "Provisional", "New", "Moved", "Moved; from 14 January 2027", null]) expect(goesAhead(s, day), String(s)).toBe(true);
    for (const s of ["Cancelled", "Postponed", "Withdrawn", "Deleted; Cancelled", "Moved; to 18 February 2027"]) expect(goesAhead(s, day), s).toBe(false);
  });
});

describe("typeOfMeeting", () => {
  it("reads the council's note", () => {
    expect(typeOfMeeting("Confirmed; Budget Council", "Council")).toBe("budget");
    expect(typeOfMeeting("Confirmed; Extraordinary (Tax Setting)", "Council")).toBe("extraordinary");
    expect(typeOfMeeting("Confirmed; Special - Budget", "Cabinet")).toBe("special");
    expect(typeOfMeeting("Confirmed; AGM", "Council")).toBe("annual");
    expect(typeOfMeeting("Confirmed; Mayor Making", "Council")).toBe("annual");
    expect(typeOfMeeting("Confirmed; Additional", "Planning Committee")).toBe("additional");
    expect(typeOfMeeting("Provisional; Reserved for call-in", "Scrutiny Board")).toBe("reserve");
  });

  it("says nothing where there is no note, a note of another kind, or the name says it", () => {
    expect(typeOfMeeting("Confirmed", "Council")).toBeNull();
    expect(typeOfMeeting(null, "Council")).toBeNull();
    expect(typeOfMeeting("Confirmed; Virtual via MS Teams", "Council")).toBeNull();
    expect(typeOfMeeting("Confirmed; Annual Meeting", "Annual Council")).toBeNull();
  });
});
