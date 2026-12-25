import { describe, expect, it } from "vitest";
import { meetingLines, voteIn } from "./meeting-picture";

const item = (id: number, title: string, decision: string | null = null) => ({ id, number: null, title, agendaText: null, minutes: null, decision, documents: [] });
const sItem = (agendaItemId: number, headlineEn: string, decidedEn: string, headlineCy = "") => ({
  agendaItemId, headlineEn, headlineCy, decidedEn, decidedCy: "", whyEn: "", whyCy: "", sources: [],
});

describe("voteIn", () => {
  it("reads for, against and abstentions", () => {
    expect(voteIn("The vote was 9 for, 47 against and 14 abstentions.")).toEqual({ for: 9, against: 47, abstained: 14 });
    expect(voteIn("The vote was 63 for, 5 against and no abstentions.")).toEqual({ for: 63, against: 5, abstained: 0 });
    expect(voteIn("Carried by 30 votes for, 12 against.")).toEqual({ for: 30, against: 12, abstained: null });
    expect(voteIn("Council agreed the report.")).toBeUndefined();
  });
});

describe("meetingLines", () => {
  const items = [item(1, "1. Apologies"), item(2, "Notice of Motion - 1"), item(3, "Budget")];
  it("lists summary headlines only for items with a decision", () => {
    const r = meetingLines("en", {
      cancelled: false,
      items,
      summary: { mode: "minutes", overviewEn: "", overviewCy: "", items: [sItem(2, "Litter motion", "Council carried it. The vote was 63 for, 5 against."), sItem(3, "Budget noted", "")] },
    });
    expect(r?.from).toBe("summary");
    expect(r?.lines).toHaveLength(1);
    expect(r?.lines[0]).toMatchObject({ text: "Litter motion", outcome: { text: "Council carried it." }, vote: { for: 63, against: 5 } });
  });
  it("leaves out an item whose minute the summary says has no decision in it", () => {
    const none = { mode: "minutes" as const, overviewEn: "", overviewCy: "", items: [sItem(3, "Budget noted", "No formal decision is recorded. Members asked for a report in March.")] };
    expect(meetingLines("en", { cancelled: false, items, summary: none })).toBeNull();
  });
  it("falls back to English and marks it on Welsh pictures", () => {
    const r = meetingLines("cy", { cancelled: false, items, summary: { mode: "minutes", overviewEn: "", overviewCy: "", items: [sItem(2, "Litter motion", "Carried.")] } });
    expect(r?.lines[0]).toMatchObject({ text: "Litter motion", lang: "en" });
  });
  it("never uses a preview written before the minutes", () => {
    expect(meetingLines("en", { cancelled: false, items, summary: { mode: "preview", overviewEn: "", overviewCy: "", items: [sItem(2, "Litter motion", "Carried.")] } })).toBeNull();
  });
  it("uses recorded decisions in the council's words when there is no summary", () => {
    const r = meetingLines("en", { cancelled: false, items: [item(1, "Apologies"), item(2, "Budget 2027", "RESOLVED that the budget be approved")], summary: null });
    expect(r).toEqual({ from: "recorded", lines: [{ text: "Budget 2027", lang: undefined }] });
  });
  it("puts decisions the council has published before what a preview says was proposed", () => {
    const r = meetingLines("en", {
      cancelled: false,
      items: [item(1, "Apologies"), item(2, "Budget 2027", "That the budget be approved.")],
      summary: { mode: "preview", overviewEn: "Cabinet is asked to approve the budget.", overviewCy: "", items: [sItem(2, "New budget proposed", "")] },
    });
    expect(r).toEqual({ from: "recorded", lines: [{ text: "Budget 2027", lang: undefined }] });
  });
  it("shows nothing for a cancelled meeting or one with nothing decided", () => {
    expect(meetingLines("en", { cancelled: true, items: [item(2, "Budget", "RESOLVED")], summary: null })).toBeNull();
    expect(meetingLines("en", { cancelled: false, items, summary: null })).toBeNull();
  });
});
