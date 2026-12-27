import { describe, expect, it, vi } from "vitest";
import { decidedMeetings, isNews, itemKey, jsPattern, nearestFirst, pgPattern, snippet, wordKey, type Item } from "./alerts";
import type { JobContext } from "./job";

describe("a watched word", () => {
  // Each of these also gives the same answer in Postgres, checked when the pattern was written.
  it.each([
    ["by-election", "two by-elections were held", true],
    ["by-election", "two by\u2011elections were held", true],
    ["by-election", "a by election", true],
    ["by election", "the by-election", true],
    ["Burton-on-Trent", "in Burton on Trent today", true],
    ["low-traffic", "Low Traffic Neighbourhood", true],
    ["Heol y Coed", "works on heol  y coed, Rhiwbina", true],
    ["Heol y Coed", "Heol y Coedwig", false],
    ["school closure", "proposed school closures", true],
    ["school closures", "a school closure", true],
    ["school closure", "preschool closure", false],
    ["library", "all libraries", true],
    ["damp", "dampness", false],
    ["park", "parking", false],
    ["Queen's Road", "works at Queen\u2019s Road", true],
    ["Queen's Road", "works at Queens Road", true],
    ["Ynys M\u00f4n", "YNYS M\u00d4N council", true],
    ["20mph", "the 20mph limit", true],
    ["20mph", "120mph", false],
    ["A48(M)", "the A48(M) junction", true],
    ["C++", "written in C++ code", true],
    ["24/7 care", "for 24/7 care.", true],
    ["what?", "asked what? then", true],
  ])("%s in “%s”: %s", (word, text, found) => {
    expect(jsPattern(word).test(text)).toBe(found);
  });

  it("in capitals is looked for in capitals, as initials", () => {
    expect(jsPattern("SEND").test("the SEND review")).toBe(true);
    expect(jsPattern("SEND").test("please send a letter")).toBe(false);
    expect(jsPattern("HMO").test("licensing of HMOs")).toBe(true);
    expect(jsPattern("AI").test("said the chair")).toBe(false);
    expect(wordKey("SEND")).not.toBe(wordKey("send"));
    expect(wordKey("Damp")).toBe(wordKey("damp"));
  });

  it("reaches Postgres with nothing in it that Postgres would read as a pattern", () => {
    expect(pgPattern("A48(M)")).toBe("(^|[^[:alnum:]_])a48\\(m\\)([^[:alnum:]_]|$)");
  });

  it("is shown with the words around it", () => {
    const text = `${"word ".repeat(60)}the closure of Ysgol Gymraeg Bro Eirwg was approved ${"word ".repeat(60)}`;
    const s = snippet(text, jsPattern("Bro Eirwg"))!;
    expect(s).toContain("Ysgol Gymraeg Bro Eirwg");
    expect(s.startsWith("…")).toBe(true);
    expect(s.length).toBeLessThan(240);
  });
});

const item = (date: string, stage: Item["stage"] = "agenda", changed = 0): Item => ({ councilId: "leeds", meetingId: 1, itemId: Number(date.slice(5).replace("-", "")), date, changed, stage });

describe("news", () => {
  const since = Date.parse("2026-12-12T09:30:00Z");
  const news = (i: Item) => isNews(i, since, "2026-12-12");

  it("is whatever has changed since the last email, however long ago the meeting was", () => {
    expect(news(item("2026-10-20", "decided", since + 1))).toBe(true);
    expect(news(item("2026-10-20", "minutes", since + 1))).toBe(true);
    expect(news(item("2026-10-20", "decided", since - 1))).toBe(false);
  });

  it("leaves out an agenda whose meeting was held before the last email", () => {
    expect(news(item("2026-12-11", "agenda", since + 1))).toBe(false);
    expect(news(item("2026-12-14", "agenda", since + 1))).toBe(true);
    expect(news(item("2027-01-20", "agenda", since + 1))).toBe(true);
  });

  it("is told once at each stage", () => {
    expect(new Set([itemKey(item("2026-12-14")), itemKey(item("2026-12-14", "minutes")), itemKey(item("2026-12-14", "decided"))]).size).toBe(3);
  });

  it("keeps the nearest in time when there is room for only some, and leaves none out", () => {
    const dates = (list: Item[]) => list.map((i) => i.date);
    const all = ["2026-11-01", "2026-12-01", "2026-12-18", "2026-12-20", "2027-01-05"].map((d) => item(d));
    expect(dates(nearestFirst(all, "2026-12-19"))).toEqual(["2026-12-20", "2026-12-18", "2027-01-05", "2026-12-01", "2026-11-01"]);
    expect(dates(nearestFirst(all, "2026-10-01"))).toEqual(dates(all));
    expect(dates(nearestFirst(all, "2027-02-01"))).toEqual(dates(all).reverse());
  });
});

describe("a council's decisions in an email", () => {
  const met = (meetingId: number, titles: string[], written: Array<string | null> | null = null) => ({ meetingId, titles, written });
  const listed = async (...found: ReturnType<typeof met>[]) => {
    const ctx = { db: { execute: vi.fn().mockResolvedValue(found) } } as unknown as JobContext;
    return (await decidedMeetings(ctx, "oldham", 0, "2026-12-19")).map((m) => [m.meetingId, m.titles]);
  };

  it("are the ones its own page lists: not the last minutes, the chair or the date of the next meeting", async () => {
    expect(await listed(met(1, ["Minutes of the last meeting", "Appointment of Chair", "Bus shelters"]), met(2, ["Minutes of the last meeting", "Exclusion of the press and public"]))).toEqual([[1, ["Bus shelters"]]]);
  });

  it("include what only the AI summary of the minutes gives, and leave out a meeting that decided nothing", async () => {
    expect(await listed(met(1, [], ["Agreed new library hours.", null]), met(2, [], ["No decision was made."]), met(3, [], []))).toEqual([[1, []]]);
  });
});
