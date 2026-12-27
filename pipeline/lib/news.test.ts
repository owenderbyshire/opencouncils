import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComingMeeting, DecidedMeeting, Item, ItemDetail } from "./alerts";
import type { JobContext } from "./job";
import type { Section } from "./letter";
import type { Reader } from "./news";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));
const db = vi.hoisted(() => ({ itemsMentioning: vi.fn(), itemsOnTopic: vi.fn(), detailsOf: vi.fn(), decidedMeetings: vi.fn(), comingMeetings: vi.fn(), agendasHeld: vi.fn() }));
vi.mock("./alerts", async (original) => ({ ...(await original<typeof import("./alerts")>()), ...db }));

const { itemEntry, newsroom } = await import("./news");

const TODAY = "2026-12-19";
const SINCE = Date.parse("2026-12-12T09:30:00Z");
const ctx = {} as JobContext;
const item = (n: number, more: Partial<Item> = {}): Item => ({ councilId: "oldham", meetingId: 100 + n, itemId: n, date: "2026-12-21", changed: SINCE + 1, stage: "agenda", ...more });
const detail = (more: Partial<ItemDetail> = {}): ItemDetail => ({
  title: "Licensing of private homes", committeeEn: "Cabinet", committeeCy: null, headlineEn: null, headlineCy: null, decidedEn: null, decidedCy: null, decision: null, found: null, paper: null, ...more,
});
const reader = (more: Partial<Reader> = {}): Reader => ({ lang: "en", councils: ["oldham"], since: SINCE, told: new Set(), weekly: false, ...more });

beforeEach(() => {
  for (const f of Object.values(db)) f.mockReset().mockResolvedValue([]);
  db.agendasHeld.mockResolvedValue(true);
  db.detailsOf.mockImplementation(async (_: JobContext, kept: Item[]) => new Map(kept.map((i) => [`${i.councilId}:${i.itemId}`, detail({ title: `Bus shelter ${i.itemId}` })])));
});

describe("an agenda item in an email", () => {
  const entry = (i: Partial<Item>, d: Partial<ItemDetail>) => itemEntry("en", item(1, i), detail(d), TODAY);

  it("says what is new about it, where and when", () => {
    expect(entry({}, {}).label).toBe("On the agenda: Oldham, Cabinet, Monday 21 December");
    expect(entry({ date: "2026-12-17" }, {}).label).toBe("Was on the agenda: Oldham, Cabinet, 17 December");
    expect(entry({ date: "2026-11-03", stage: "minutes" }, {}).label).toBe("Minutes published: Oldham, Cabinet, 3 November");
    expect(entry({ date: "2026-11-03", stage: "decided" }, {}).label).toBe("Decided: Oldham, Cabinet, 3 November");
    expect(entry({ date: "2026-11-03", stage: "decided" }, { title: "Minutes of the last meeting" }).label).toBe("Minutes published: Oldham, Cabinet, 3 November");
    expect(entry({}, {}).url).toMatch(/\/oldham\/meetings\/101#item-1$/);
    expect(entry({}, { title: "Item 5" }).head).toBe("Item 5");
  });

  it("is marked as AI's when AI wrote the headline or the sentence, and only then", () => {
    const decided = { stage: "decided" as const, date: "2026-11-03" };
    expect(entry(decided, { headlineEn: "Landlords to need a licence", decidedEn: "Cabinet agreed to it." })).toMatchObject({ head: "Landlords to need a licence", body: ["Cabinet agreed to it."], ai: true });
    expect(entry(decided, { decision: "RESOLVED that the scheme be approved." })).toMatchObject({ head: "Licensing of private homes", ai: false });
    expect(entry(decided, { decision: "RESOLVED:\n\n1. That the scheme be approved." }).body).toEqual(["RESOLVED: 1. That the scheme be approved."]);
  });

  it("reports what a summary says of the minutes, in whole sentences, and nothing before the minutes are out", () => {
    const said = { decidedEn: `The Committee noted the report. ${"It asked for more. ".repeat(20)}` };
    expect(entry({ stage: "minutes", date: "2026-11-03" }, { decidedEn: "No formal decision is recorded. The Chair asked for a review." }).body).toEqual(["No formal decision is recorded. The Chair asked for a review."]);
    const [body] = entry({ stage: "decided", date: "2026-11-03" }, said).body ?? [];
    expect(body.length).toBeLessThanOrEqual(320);
    expect(body).toMatch(/^The Committee noted the report\..*It asked for more\.$/);
    expect(entry({}, said)).toMatchObject({ body: [], ai: false });
  });

  it("shows the words around the one watched for, and which paper they are in", () => {
    expect(entry({}, { found: "…reports of damp in…" }).body).toEqual(["…reports of damp in…"]);
    expect(entry({}, { found: "…reports of damp in…", paper: "Housing report" }).body).toEqual(["In “Housing report”: …reports of damp in…"]);
    expect(entry({}, { paper: "Damp and mould policy" }).body).toEqual(["One of its papers is “Damp and mould policy”."]);
    // The council's own words are not given twice.
    expect(entry({ stage: "decided", date: "2026-11-03" }, { found: "…that the damp policy be approved…", decision: "RESOLVED that the damp policy be approved." }).body).toHaveLength(1);
  });
});

describe("news for a run's readers", () => {
  const room = (readers: { councils: string[]; keywords: string[] }[]) => newsroom(ctx, readers, SINCE, TODAY);

  it("looks for a word once, in the councils its readers follow", async () => {
    const r = room([{ councils: ["oldham"], keywords: ["Damp"] }, { councils: ["leeds"], keywords: ["damp"] }, { councils: ["cardiff"], keywords: ["mould"] }]);
    db.itemsMentioning.mockResolvedValue([item(1), item(2, { councilId: "leeds" })]);
    const mine = (await r.word(reader(), "Damp")) as Section;
    const theirs = (await r.word(reader({ councils: ["leeds"] }), "damp")) as Section;
    expect(db.itemsMentioning).toHaveBeenCalledTimes(1);
    expect(db.itemsMentioning.mock.calls[0][2]).toEqual(["oldham", "leeds"]);
    expect(mine.entries.map((e) => e.head)).toEqual(["Bus shelter 1"]);
    expect(mine.entries[0].label).toBe("On the agenda: Cabinet, Monday 21 December");
    expect(theirs.entries.map((e) => e.head)).toEqual(["Bus shelter 2"]);
  });

  it("looks in every council when one of its readers follows none", async () => {
    const r = room([{ councils: ["oldham"], keywords: ["damp"] }, { councils: [], keywords: ["damp"] }]);
    db.itemsMentioning.mockResolvedValue([item(1)]);
    const word = (await r.word(reader({ councils: [] }), "damp")) as Section;
    expect(db.itemsMentioning.mock.calls[0][2]).toEqual([]);
    expect(word.entries[0].label).toBe("On the agenda: Oldham, Cabinet, Monday 21 December");
  });

  it("tells a reader only what is new to them, and nothing twice in one email", async () => {
    const r = room([{ councils: ["oldham"], keywords: ["damp"] }]);
    db.itemsMentioning.mockResolvedValue([item(1), item(2, { changed: SINCE - 1 }), item(3)]);
    db.itemsOnTopic.mockResolvedValue([item(1)]);
    const me = reader({ told: new Set(["item:oldham:3:agenda"]) });
    const word = (await r.word(me, "damp")) as Section;
    expect(word).toMatchObject({ total: 1, title: "“damp”" });
    expect(word.entries.map((e) => e.key)).toEqual(["item:oldham:1:agenda"]);
    expect(await r.topic(me, "housing")).toBe("in the email already");
    expect(await r.word(reader({ since: SINCE + 2 }), "damp")).toBe("nothing new");
  });

  it("counts what it leaves out", async () => {
    const r = room([{ councils: ["oldham"], keywords: ["damp"] }]);
    db.itemsMentioning.mockResolvedValue(Array.from({ length: 30 }, (_, n) => item(n + 1)));
    const word = (await r.word(reader(), "damp")) as Section;
    expect([word.entries.length, word.total]).toEqual([8, 30]);
    expect(word.more?.url).toMatch(/\/search\?q=%22damp%22&council=oldham$/);
  });

  it("keeps the weekly email's record apart from the alerts', so the week is still summed up", async () => {
    const r = room([{ councils: ["oldham"], keywords: ["damp"] }]);
    db.itemsMentioning.mockResolvedValue([item(1)]);
    const word = (await r.word(reader({ weekly: true, told: new Set(["item:oldham:1:agenda"]) }), "damp")) as Section;
    expect(word.entries[0].key).toBe("week:item:oldham:1:agenda");
  });

  it("brings a topic watch the decisions of every council, whichever ones the reader follows", async () => {
    const r = room([]);
    db.itemsOnTopic.mockResolvedValue([item(1), item(2, { councilId: "leeds", stage: "decided" })]);
    const watch = (await r.topic(reader(), "housing", true)) as Section;
    expect(watch.entries.map((e) => e.key)).toEqual(["item:leeds:2:decided"]);
    expect(watch.entries[0].label).toContain("Leeds");
  });

  const met = (n: number, more: Partial<DecidedMeeting> = {}): DecidedMeeting => ({
    meetingId: n, date: "2026-11-24", changed: SINCE + 1, committeeEn: "Cabinet", committeeCy: null, overviewEn: null, overviewCy: null, titles: ["Bus shelters", "Library hours"], ...more,
  });

  it("lists a meeting whose decisions have come out, with or without a summary, and says when it met", async () => {
    const r = room([]);
    db.decidedMeetings.mockResolvedValue([
      met(1),
      met(2, { overviewEn: "Cabinet agreed new library hours. The decisions are listed below." }),
      met(3, { changed: SINCE - 1 }),
      met(4, { committeeEn: "Officer Decisions", titles: ["Library hours"] }),
    ]);
    const s = (await r.decided(reader(), "oldham", "Decided")) as Section;
    expect(s.entries).toHaveLength(3);
    expect(s.entries[0]).toMatchObject({ label: "Met on 24 November", head: "Cabinet", body: ["2 decisions: Bus shelters; Library hours"], ai: false });
    expect(s.entries[1]).toMatchObject({ body: ["Cabinet agreed new library hours."], ai: true });
    // Nobody met for a decision that one person made.
    expect(s.entries[2]).toMatchObject({ label: "24 November", body: ["1 decision: Library hours"] });
  });

  const next = (more: Partial<ComingMeeting> = {}): ComingMeeting => ({ meetingId: 5, date: "2026-12-22", time: "17:30", status: "Scheduled", committeeEn: "Planning Committee", committeeCy: null, ...more });

  it("says when we read only a council's meeting dates", async () => {
    db.comingMeetings.mockResolvedValue([next()]);
    db.agendasHeld.mockImplementation(async (_: JobContext, council: string) => council !== "moray");
    const r = room([]);
    expect((await r.coming(reader(), "moray")) as Section).toMatchObject({ note: expect.stringContaining("only this council's meeting dates"), entries: [{ label: "Tue 22 Dec, 5.30pm", head: "Planning Committee" }] });
    expect(((await r.coming(reader(), "norwich")) as Section).note).toBeUndefined();
  });

  it("gives the council's own mark on a coming meeting", async () => {
    db.comingMeetings.mockResolvedValue([
      next(),
      next({ committeeEn: "Council", status: "Confirmed; Budget Meeting" }),
      next({ committeeEn: "Council", status: "Provisional; Annual Council", time: null }),
      next({ status: "Moved" }),
      next({ status: "Moved; from 20 December 2026" }),
    ]);
    const { entries } = (await room([]).coming(reader(), "oldham")) as Section;
    expect(entries.map((e) => e.body)).toEqual([
      [],
      ["Budget meeting"],
      ["Annual meeting", "Provisional: the council hasn't confirmed this date"],
      ["Marked as moved, so check the date with the council"],
      // It is on, on this day, so there is nothing to check.
      [],
    ]);
    expect(entries[2].label).toBe("Tue 22 Dec");
  });
});
