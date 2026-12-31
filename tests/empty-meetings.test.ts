/** A meeting we hold nothing of but its day is kept out of search and out of the sitemaps, and the rest carry the day they last changed. Made-up meetings. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { agendaItems, attendance, committees, councillors, declarations, documents, meetings, summaries } from "@/db/schema";
import { ukToday } from "@/i18n/format";
import { addDays } from "@/lib/forward-plan";
import { nights } from "../pipeline/lib/nights.fixture";

const site = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("next/navigation", () => ({ useSelectedLayoutSegment: () => null, notFound: () => {} }));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@/db", () => ({ getDb: () => site.db }));

const { councilSitemapPaths, sitemapDays } = await import("@/data/sitemap");
const { getMeeting } = await import("@/data/council");
const { emptyMeeting } = await import("@/lib/meeting-record");
const { datedEntry } = await import("@/lib/sitemap");

const councilId = "oldham";
const today = ukToday();
const past = addDays(today, -30);

describe("a dated entry", () => {
  it("has a date only where we know one", () => {
    expect(datedEntry("/oldham/meetings/1", "2026-12-30").map((e) => e.lastModified)).toEqual(["2026-12-30"]);
    expect(Object.keys(datedEntry("/oldham/meetings/1", null)[0])).toEqual(["url"]);
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("meetings in search", () => {
  const held = nights("empty_meetings_test");
  const add = (id: number, more: Partial<typeof meetings.$inferInsert> = {}) => held.db().insert(meetings).values({ councilId, id, committeeId: 1, date: past, ...more });

  beforeEach(async () => {
    site.db = held.db();
    await held.clear();
    for (const t of [summaries, attendance, declarations, documents, agendaItems, councillors]) await held.db().delete(t);
    await held.db().insert(councillors).values({ councilId, id: 1, name: "Alex Example" });
    await held.db().insert(committees).values({ councilId, id: 1, nameEn: "Cabinet", kind: "cabinet" });
  });

  it("leaves out only one that has been held and of which we hold its day alone, on its page and in the sitemap alike", async () => {
    const db = held.db();
    await add(1);
    await add(2, { date: today });
    await add(3, { date: addDays(today, 9) });
    await add(4);
    await db.insert(agendaItems).values({ councilId, id: 40, meetingId: 4, seq: 1, title: "Budget" });
    await add(5);
    await db.insert(summaries).values({ councilId, meetingId: 5, promptVersion: "t", inputHash: "t", model: "t", content: {} });
    await add(6);
    await db.insert(attendance).values({ councilId, meetingId: 6, councillorId: 1, status: "present", statusRaw: "Present" });
    await add(7);
    await db.insert(attendance).values({ councilId, meetingId: 7, councillorId: 1, status: "other", statusRaw: "Not required" });
    await add(8);
    await db.insert(declarations).values({ councilId, meetingId: 8, councillorId: 1, nameAsRecorded: "Alex Example", kind: "personal", source: "minutes" });
    await add(9);
    await db.insert(documents).values({ councilId, id: 90, meetingId: 9, title: "Minutes", url: "https://example.org/9" });
    await add(10, { recordingUrl: "https://example.org/10" });
    await add(11, { cancelled: true });

    const listed = (await councilSitemapPaths(councilId)).meetings.filter((m) => !m.empty).map((m) => m.id).sort((a, b) => a - b);
    expect(listed).toEqual([2, 3, 4, 5, 6, 8, 9, 10]);
    const ids = Array.from({ length: 11 }, (_, i) => i + 1);
    const pages = await Promise.all(ids.map((id) => getMeeting(councilId, id)));
    expect(ids.filter((_, i) => !emptyMeeting(pages[i]!))).toEqual(listed);
  });

  it("gives each the later of the day the council's record changed and the day its summary was written, and the council the latest", async () => {
    const db = held.db();
    // Half past eleven at night in summer is the next day in London.
    await add(1, { recordingUrl: "https://example.org/1", detailFetchedAt: new Date("2026-07-01T23:30:00Z") });
    await add(2, { recordingUrl: "https://example.org/2", detailFetchedAt: new Date("2026-07-01T12:00:00Z") });
    await db.insert(summaries).values({ councilId, meetingId: 2, promptVersion: "t", inputHash: "t", model: "t", content: {}, createdAt: new Date("2026-07-05T12:00:00Z") });
    await add(3, { recordingUrl: "https://example.org/3" });
    expect(Object.fromEntries((await councilSitemapPaths(councilId)).meetings.map((m) => [m.id, m.changed]))).toEqual({ 1: "2026-07-02", 2: "2026-07-05", 3: null });
    expect(await sitemapDays()).toEqual({ [councilId]: "2026-07-05" });
  });
});
