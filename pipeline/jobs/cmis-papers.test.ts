import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { formatDate } from "../../src/i18n/format";
import { LATE_KEY, type LateMinutes } from "../lib/late-minutes";
import { nights } from "../lib/nights.fixture";
import { addDays, today } from "../lib/util";
import { areMinutes, cmisDecision, cmisPapersJob, giveIds, itemKeys, meetingOf, placeOnAgenda, replaces, toldBefore, type SameDay } from "./cmis-papers";

/** What the council's site answers: its pages, and the words of its papers, by address. Anything else can't be read. */
const site = vi.hoisted(() => new Map<string, string>());
vi.mock("../lib/http", () => ({
  fetchText: async (url: string) => (site.has(url) ? { ok: true, status: 200, url, text: site.get(url) } : { ok: false, status: 500, url, error: "HTTP 500" }),
  fetchBytes: async (url: string) => (site.has(url) ? { ok: true, status: 200, url, bytes: Buffer.from(`%PDF${url}`) } : { ok: false, status: 500, url, error: "HTTP 500" }),
}));
vi.mock("../lib/pdf", async (original) => ({ ...(await original<typeof import("../lib/pdf")>()), pdfText: async (bytes: Buffer) => site.get(bytes.toString().slice(4)) ?? "" }));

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

// Runs where a test database is given (TEST_DATABASE_URL), as in the checks on GitHub. Made-up meetings throughout.
describe.skipIf(!process.env.TEST_DATABASE_URL)("a meeting's record counts as changed", () => {
  const FIRST = { id: 1800, date: addDays(today(), -45) };
  const NEXT = { id: 1801, date: addDays(today(), -10) };
  const address = (id: number) => `https://cmis.norwich.gov.uk/live/Meetingscalendar/tabid/70/ctl/ViewMeetingPublic/mid/397/Meeting/${id}/Committee/1/Default.aspx`;
  const paper = (key: string) => `https://cmis.norwich.gov.uk/live/Document.ashx?czJKcaeAi5tUFL1DTL2UE4zNRBcoShgo=${key}`;
  const { db, clear, changedBy, state } = nights("cmis_papers_test");
  const night = () => changedBy(cmisPapersJob, { council: "norwich" });

  /** Puts up a meeting's page: its items, each with the papers under it. */
  function page(meeting: typeof FIRST, items: Array<[title: string, papers?: Array<[key: string, title: string]>]>): void {
    const listed = (papers: Array<[string, string]>) => papers.map(([key, title]) => `<li class="DocumentListItem"><a class="TitleLink" href="${paper(key)}">${title}</a></li>`).join("");
    const rows = items.map(
      ([title, papers = []], n) =>
        `<div class="Item"><div class="Title"><span class="Number">${n + 1}</span>${title}</div><div class="Details"></div><div class="Reports"><div class="CmisDocumentList"><ol class="DocumentList">${listed(papers)}</ol></div></div></div>`,
    );
    site.set(
      address(meeting.id),
      `<html><body><div class="SummaryPanel"><div class="Value Committee">Cabinet</div><div class="Value DateTime">${formatDate("en", meeting.date)} - 18:30</div></div>
       <div class="rmpView DocumentsTab"><h2>Documents</h2><div class="Preview"><div class="Agenda"><div class="Sections"><div class="Section"><div class="Name">Items</div><div class="Items">${rows.join("")}</div></div></div></div></div></div></body></html>`,
    );
  }

  beforeEach(async () => {
    site.clear();
    await clear();
    await db().insert(schema.committees).values({ councilId: "norwich", id: 1, nameEn: "Cabinet", kind: "cabinet" });
    await db().insert(schema.meetings).values([FIRST, NEXT].map((m) => ({ councilId: "norwich", committeeId: 1, sourceUrl: address(m.id), ...m })));
    page(FIRST, [["Apologies"], ["Example strategy", [["strategy", "Example strategy"]]]]);
    page(NEXT, [["Apologies"], ["Minutes"]]);
    site.set(paper("strategy"), "The strategy for the next four years.");
  });

  it("when its page is first read, and not when it is read again with nothing new on it", async () => {
    expect(await night()).toEqual([FIRST.id, NEXT.id]);
    expect(await night()).toEqual([]);
  });

  it("when its minutes come out, weeks later, among another meeting's papers", async () => {
    await night();
    page(NEXT, [["Apologies"], ["Minutes", [["minutes", `Minutes of Cabinet meeting held on ${formatDate("en", FIRST.date)}`]]]]);
    site.set(
      paper("minutes"),
      ["Cabinet", `18:30 to 19:45     ${formatDate("en", FIRST.date)}`, "Present:     Councillor Example", "  1.      Apologies", "  1.1 There were none.", "  2.      Example strategy", "  2.1 RESOLVED, to approve the strategy."].join("\n\n"),
    );
    expect(await night()).toEqual([FIRST.id, NEXT.id]);
    expect(await db().select({ text: schema.decisions.text }).from(schema.decisions).where(eq(schema.decisions.meetingId, FIRST.id))).toEqual([{ text: "RESOLVED, to approve the strategy." }]);
    expect(await night()).toEqual([]);
  });

  it("and is on the emails' list when its minutes come out months late, except on the first night we read the council", async () => {
    const [BEFORE, LATE] = [{ id: 1798, date: addDays(today(), -150) }, { id: 1799, date: addDays(today(), -120) }];
    const minutesOf = (m: typeof LATE): [string, string] => [`minutes-${m.id}`, `Minutes of Cabinet meeting held on ${formatDate("en", m.date)}`];
    for (const m of [BEFORE, LATE]) {
      await db().insert(schema.meetings).values({ councilId: "norwich", committeeId: 1, sourceUrl: address(m.id), ...m });
      page(m, [["Apologies"], ["Example strategy"]]);
      site.set(paper(`minutes-${m.id}`), ["Cabinet", `18:30 to 19:45     ${formatDate("en", m.date)}`, "  1.      Apologies", "  1.1 There were none.", "  2.      Example strategy", "  2.1 RESOLVED, to approve the strategy."].join("\n\n"));
    }
    // A run by hand for one council adds nothing to the list, so this is the nightly one, for both.
    page(NEXT, [["Apologies"], ["Minutes", [minutesOf(BEFORE)]]]);
    expect(await changedBy(cmisPapersJob)).toContain(BEFORE.id);
    page(NEXT, [["Apologies"], ["Minutes", [minutesOf(BEFORE), minutesOf(LATE)]]]);
    expect(await changedBy(cmisPapersJob)).toEqual([LATE.id, NEXT.id]);
    expect(Object.keys((state.get(LATE_KEY) as LateMinutes).found)).toEqual([`norwich:${LATE.id}`]);
  });

  it("when a report that couldn't be read before can be", async () => {
    site.delete(paper("strategy"));
    await night();
    expect(await night()).toEqual([]);
    site.set(paper("strategy"), "The strategy for the next four years.");
    expect(await night()).toEqual([FIRST.id]);
  });
});
