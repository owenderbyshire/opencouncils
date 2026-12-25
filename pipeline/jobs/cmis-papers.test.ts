import { describe, expect, it } from "vitest";
import { areMinutes, cmisDecision, giveIds, itemKeys, meetingOf, placeOnAgenda, replaces, toldBefore, type SameDay } from "./cmis-papers";

describe("ids for items and papers", () => {
  it("numbers a meeting's own thousand from 1", () => {
    expect(giveIds(1800, ["a", "b", "c"], new Map())).toEqual([1800001, 1800002, 1800003]);
  });

  it("keeps the id of what is held, and gives what is new the next one free", () => {
    const held = new Map([
      ["a", 1800001],
      ["gone", 1800002],
      ["b", 1800003],
    ]);
    expect(giveIds(1800, ["new", "b", "a", "newer"], held)).toEqual([1800004, 1800003, 1800001, 1800005]);
  });

  it("tells two items of the same title apart", () => {
    expect(itemKeys(["Minutes", "Report", "minutes"])).toEqual(["minutes", "report", "minutes (2)"]);
  });
});

describe("which papers are minutes", () => {
  it("knows them by their title", () => {
    expect(areMinutes("Minutes of the previous meeting")).toBe(true);
    expect(areMinutes("Item 04 - Cabinet Minutes 14 October 2026")).toBe(true);
    expect(areMinutes("Minute Number 65 - Appendix A")).toBe(false);
  });

  it("leaves out what was said in private, and a part given to another meeting", () => {
    expect(areMinutes("Confidential Minutes 14 October 2026")).toBe(false);
    expect(areMinutes("Item 09 - Excerpt Public Minutes of 14 October 2026 Cabinet meeting")).toBe(false);
    expect(areMinutes("Extract of the minutes of the Cabinet")).toBe(false);
  });

  it("lets a correction take the place of the minutes, and never a shorter set", () => {
    expect(replaces({ items: 12, date: "2026-12-02" }, { items: 12, date: "2026-11-04" })).toBe(true);
    expect(replaces({ items: 12, date: "2026-11-04" }, { items: 12, date: "2026-12-02" })).toBe(false);
    expect(replaces({ items: 4, date: "2026-12-02" }, { items: 12, date: "2026-11-04" })).toBe(false);
    expect(replaces({ items: 12, date: "2026-11-04" }, { items: 4, date: "2026-12-02" })).toBe(true);
  });
});

describe("whose minutes they are", () => {
  const met = (id: number, committeeId: number, committee: string, startTime = "18:30"): SameDay => ({ id, committeeId, committee, startTime });
  const head = (words: string, time: string | null = "18:30") => ({ words, date: "2026-10-14", time });

  it("goes by the committee's name at the head", () => {
    const day = [met(1, 10, "Cabinet"), met(2, 20, "Audit committee")];
    expect(meetingOf(head("MINUTES Audit Committee 16:30 to 18:00 Wednesday, 14 October 2026"), day, 10)).toBe(2);
    expect(meetingOf(head("Licensing & Regulatory Panel held on 14 October 2026"), [met(3, 30, "Licensing and Regulatory Panel")], 31)).toBe(3);
  });

  it("isn't misled by the council's own name", () => {
    const day = [met(1, 10, "Council"), met(2, 20, "Scrutiny committee")];
    expect(meetingOf(head("Example City Council MINUTES Scrutiny Committee"), day, 20)).toBe(2);
    expect(meetingOf(head("Example City Council MINUTES Scrutiny Committee"), day, 99)).toBe(2);
    expect(meetingOf(head("MINUTES Council"), day, 10)).toBe(1);
  });

  it("falls back on the committee whose papers they are among", () => {
    expect(meetingOf(head("Record of the meeting held on 14 October 2026"), [met(1, 10, "Cabinet"), met(2, 20, "Budget Review Group")], 20)).toBe(2);
    expect(meetingOf(head("Record of the meeting held on 14 October 2026"), [met(1, 10, "Cabinet")], 20)).toBeNull();
    expect(meetingOf(head("MINUTES Cabinet"), [], 10)).toBeNull();
  });

  it("tells two meetings of one committee on a day apart by the time, or not at all", () => {
    const day = [met(1, 10, "Licensing panel", "10:00"), met(2, 10, "Licensing panel", "14:00")];
    expect(meetingOf(head("Licensing Panel", "14:00"), day, 11)).toBe(2);
    expect(meetingOf(head("Licensing Panel", null), day, 11)).toBeNull();
  });
});

describe("minutes and decisions", () => {
  const items = ["Apologies", "Fees and Charges 2027/28", "Example Park Improvements"].map((title) => ({ title, text: null, papers: [] as string[] }));

  it("puts each minute with its item, and counts those that fit none", () => {
    const { byItem, unplaced } = placeOnAgenda(items, [
      { title: "Apologies for Absence", text: "None." },
      { title: "Example Park Improvements", text: "Agreed." },
      { title: "Something else entirely", text: "Noted." },
    ]);
    expect([...byItem]).toEqual([
      [0, "None."],
      [2, "Agreed."],
    ]);
    expect(unplaced).toBe(1);
  });

  const park = { title: "Example Park Improvements", minutes: "Having read the report, Councillor Sample proposed it.\nResolved that the works at Example Park be approved." };

  it("takes a decision from the minute first", () => {
    expect(cmisDecision(park, null)).toBe("Resolved that the works at Example Park be approved.");
    expect(cmisDecision(park, "The recommendations in the report were approved.")).toBe("Resolved that the works at Example Park be approved.");
  });

  it("takes it from the council's paper of decisions until the minutes are out", () => {
    expect(cmisDecision({ ...park, minutes: null }, "The recommendations in the report were approved.")).toBe("The recommendations in the report were approved.");
    expect(cmisDecision({ ...park, minutes: null }, null)).toBeNull();
    expect(cmisDecision({ title: "Apologies", minutes: "None." }, null)).toBeNull();
  });

  it("knows a decision told before the minutes from one the minute gave", () => {
    expect(toldBefore(park, "Resolved that the works at Example Park be approved.")).toBeNull();
    expect(toldBefore({ ...park, minutes: null }, "The recommendations in the report were approved.")).toBe("The recommendations in the report were approved.");
    expect(toldBefore(park, undefined)).toBeNull();
  });
});
