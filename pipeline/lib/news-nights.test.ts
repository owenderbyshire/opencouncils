/**
 * What the emails tell a reader from one night to the next, asked of a real database: the agenda, then the minutes,
 * however late they come. Runs where a test database is given (TEST_DATABASE_URL), as in the checks on GitHub. Made-up
 * meetings throughout.
 */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import type { JobContext } from "./job";
import { LATE_KEY } from "./late-minutes";
import type { Reader } from "./news";
import { nights } from "./nights.fixture";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));
const { newsroom } = await import("./news");

const at = (day: string) => new Date(`${day}T12:00:00Z`);

describe.skipIf(!process.env.TEST_DATABASE_URL)("what a reader is told, night after night", () => {
  const { db, clear } = nights("news_test");
  const told = new Set<string>();

  /** A meeting of Oldham's Cabinet, with one item. */
  async function meet(id: number, date: string, read: string, council = "oldham"): Promise<void> {
    await db().insert(schema.committees).values({ councilId: council, id: 1, nameEn: "Cabinet", kind: "cabinet" }).onConflictDoNothing();
    await db().insert(schema.meetings).values({ councilId: council, id, committeeId: 1, date, agendaPublished: true, detailFetchedAt: at(read) });
    await db().insert(schema.agendaItems).values({ councilId: council, id: id * 10, meetingId: id, seq: 1, title: `Damp in the homes of ward ${id}` });
  }
  /** Its minutes come out, with a decision. */
  async function minutes(id: number, read: string, council = "oldham"): Promise<void> {
    const text = "RESOLVED that every home be inspected.";
    await db().update(schema.agendaItems).set({ minutes: text }).where(and(eq(schema.agendaItems.councilId, council), eq(schema.agendaItems.meetingId, id)));
    await db().insert(schema.decisions).values({ councilId: council, meetingId: id, agendaItemId: id * 10, text });
    await db().update(schema.meetings).set({ minutesPublished: true, detailFetchedAt: at(read) }).where(and(eq(schema.meetings.councilId, council), eq(schema.meetings.id, id)));
  }
  const late = (found: Record<string, string>) => db().insert(schema.pipelineState).values({ key: LATE_KEY, value: { looked: {}, found } });

  /** The email of `day` to someone who watches for a word and follows Oldham, who was last written to on `since`. */
  async function email(day: string, since: string, reader: Partial<Reader> = {}): Promise<string[]> {
    const ctx = { db: db() } as unknown as JobContext;
    const r: Reader = { lang: "en", councils: ["oldham"], since: at(since).getTime() + 1, told, weekly: false, ...reader };
    const room = newsroom(ctx, [{ councils: r.councils, keywords: ["damp"] }], r.since, day);
    const parts = [await room.word(r, "damp"), ...(r.councils.length ? [await room.decided(r, "oldham", "Oldham")] : [])];
    return parts.flatMap((p) => (typeof p === "string" ? [] : p.entries)).map((e) => {
      if (e.key) told.add(e.key);
      return e.label;
    });
  }

  beforeEach(async () => {
    told.clear();
    await clear();
    await db().delete(schema.pipelineState);
    // Read for the first time long ago.
    await meet(1, "2026-01-05", "2026-11-01");
  });

  it("is of an item on an agenda, and again when the minutes come, once each", async () => {
    await meet(2, "2026-12-16", "2026-12-08");
    expect(await email("2026-12-08", "2026-12-07")).toEqual(["On the agenda: Cabinet, Wednesday 16 December"]);
    expect(await email("2026-12-09", "2026-12-07")).toEqual([]);
    await minutes(2, "2027-01-20");
    expect(await email("2027-01-20", "2027-01-19")).toEqual(["Decided: Cabinet, 16 December", "Met on 16 December"]);
    expect(await email("2027-01-21", "2027-01-19")).toEqual([]);
  });

  it("goes back past ninety days only for a meeting whose record came late", async () => {
    await meet(3, "2026-07-01", "2026-11-01");
    await minutes(3, "2026-12-20");
    // Found by past-decisions, or by a run by hand.
    expect(await email("2026-12-20", "2026-12-19")).toEqual([]);
    await late({ "oldham:3": "2026-12-20" });
    expect(await email("2026-12-20", "2026-12-19")).toEqual(["Decided: Cabinet, 1 July 2026", "Met on 1 July 2026"]);
    expect(await email("2026-12-21", "2026-12-20")).toEqual([]);
  });

  it("leaves out what a council had already published when it was first read, and not what is still to come", async () => {
    const everywhere = { councils: [] };
    await meet(1, "2026-12-01", "2026-12-20", "leeds");
    await meet(2, "2026-12-02", "2026-12-21", "leeds");
    await meet(3, "2027-01-12", "2026-12-20", "leeds");
    await minutes(1, "2026-12-20", "leeds");
    await minutes(2, "2026-12-21", "leeds");
    expect(await email("2026-12-21", "2026-12-19", everywhere)).toEqual(["On the agenda: Leeds, Cabinet, Tuesday 12 January"]);
    await meet(4, "2026-12-08", "2026-12-20", "leeds");
    await minutes(4, "2026-12-29", "leeds");
    expect(await email("2026-12-29", "2026-12-28", everywhere)).toEqual(["Decided: Leeds, Cabinet, 8 December"]);
  });
});
