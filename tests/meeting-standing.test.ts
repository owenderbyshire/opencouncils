import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
import { MeetingStandingNote, standingWords } from "@/components/meeting-standing";
import { formatTime } from "@/i18n/format";

const row = { councilId: "ashfield", date: "2027-01-28", cancelled: false, councilStatus: "Confirmed" as string | null, status: "upcoming" as const, committeeEn: "Cabinet", kind: "cabinet" as const };
const note = (r: Partial<typeof row>, movedTo: { id: number; cancelled: boolean } | null = null) =>
  renderToStaticMarkup(createElement(MeetingStandingNote, { locale: "en", row: { ...row, ...r }, movedTo }))
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'");

describe("a meeting's start time", () => {
  it.each([
    ["18:30", "6.30pm"],
    ["10:00", "10am"],
    ["09:15", "9.15am"],
    ["12:00", "12 noon"],
    ["12:30", "12.30pm"],
    ["13:00", "1pm"],
  ])("%s is %s", (time, said) => expect(formatTime("en", time)).toBe(said));

  it("reads in Welsh too, and leaves what isn't a time alone", () => {
    expect(["18:30", "10:00", "12:00"].map((t) => formatTime("cy", t))).toEqual(["6.30yh", "10yb", "12 hanner dydd"]);
    expect(formatTime("en", "after the Council")).toBe("after the Council");
  });
});

describe("what a meeting's page says of its date", () => {
  it("says nothing of a meeting that is simply on", () => {
    expect(note({})).toBe("");
    expect(standingWords("en", row)).toBeNull();
  });

  it("names the new date and links to it", () => {
    const moved = { councilStatus: "Moved; to 13 January 2027", cancelled: true };
    expect(note(moved, { id: 7, cancelled: false })).toBe("The council has moved this meeting to 13 January 2027. See the meeting on its new date");
    expect(note(moved)).toBe("The council has moved this meeting to 13 January 2027.");
    expect(standingWords("en", { ...row, ...moved })).toBe("Moved to 13 January 2027");
  });

  it("says when the meeting on the new date was cancelled as well", () => {
    expect(note({ councilStatus: "Moved; to 13 January 2027", cancelled: true }, { id: 7, cancelled: true })).toBe(
      "The council has moved this meeting to 13 January 2027. That one is now marked as cancelled. See the meeting on its new date",
    );
  });

  it("explains the budget meeting, and drops 'provisional' once the day has passed", () => {
    expect(note({ councilStatus: "Confirmed; Budget", committeeEn: "Council", kind: "council" as never })).toBe("This is the council's budget meeting, where it sets its spending and council tax for the year ahead.");
    expect(note({ councilStatus: "Provisional" })).toBe("This date is provisional: the council hasn't confirmed it yet.");
    expect(note({ councilStatus: "Provisional", status: "minuted" as never })).toBe("");
  });
});
