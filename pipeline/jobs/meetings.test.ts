import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { LATE_KEY, turnOf, type LateMinutes } from "../lib/late-minutes";
import { noReportsKey } from "../lib/history-marks";
import { nights } from "../lib/nights.fixture";
import { addDays, sha1 } from "../lib/util";
import { meetingDetailsJob, replyHash } from "./meetings";

/** What the councils' sites answer, by meeting, and what was asked for. Nobody's site is asked. */
const site = vi.hoisted(() => ({ meetings: new Map<number, string>(), asked: [] as number[], reports: 0 }));
vi.mock("../lib/http", () => ({
  fetchText: async (url: string) => {
    const id = Number(url.match(/lMeetingId=(\d+)/)?.[1]);
    site.asked.push(id);
    return site.meetings.has(id) ? { ok: true, status: 200, url, text: site.meetings.get(id) } : { ok: false, status: 500, url, error: "HTTP 500" };
  },
  fetchBytes: async (url: string) => {
    site.reports++;
    return { ok: false, status: 404, url, error: "HTTP 404" };
  },
}));

const reply = (name: string) => readFileSync(join(__dirname, "../fixtures/moderngov", name), "utf8");

describe("what a meeting's reply is remembered by", () => {
  it("is the reply itself where it holds no published decision, so those meetings aren't saved again", () => {
    const empty = "<agendaitem><decisionnonemptyhtmlbody></decisionnonemptyhtmlbody></agendaitem><agendaitem><decisionnonemptyhtmlbody>\n  </decisionnonemptyhtmlbody></agendaitem>";
    for (const xml of ["<meeting><meetingid>1</meetingid></meeting>", empty]) expect(replyHash(xml)).toBe(sha1(xml));
  });
  it("is another where it does, so a meeting read before they were kept is saved once more", () => {
    const xml = reply("mg-meeting-decisions.xml");
    expect(replyHash(xml)).not.toBe(sha1(xml));
    expect(replyHash(xml)).toBe(replyHash(xml));
  });
});

// Runs where a test database is given (TEST_DATABASE_URL), as in the checks on GitHub. Made-up meetings throughout.
describe.skipIf(!process.env.TEST_DATABASE_URL)("a meeting still without its minutes", () => {
  const TODAY = "2027-03-10";
  const { db, clear, changedBy, state } = nights("late_minutes_test");
  const later = (days: number) => addDays(TODAY, days);

  /** A council's reply about a meeting, with its minutes or without. */
  const reply = (id: number, minutes: string | null) =>
    `<meeting><meetingid>${id}</meetingid><meetingdate>01/01/2027</meetingdate><agendapublished>True</agendapublished><minutepublished>${minutes ? "True" : "False"}</minutepublished><agendaitems>
      <agendaitem><agendaitemid>${id * 10}</agendaitemid><agendaitemtitle>Bus shelters</agendaitemtitle><minutesnonemptyhtmlbody>${minutes ?? ""}</minutesnonemptyhtmlbody>
      <linkeddocuments><linkeddoc><attachmentid>${id * 10}</attachmentid><title>Report</title><url>https://example.org/${id}.pdf</url></linkeddoc></linkeddocuments></agendaitem></agendaitems></meeting>`;

  /** Holds a meeting, read before without its minutes. */
  async function held(id: number, daysAgo: number, councilId = "oldham"): Promise<number> {
    site.meetings.set(id, reply(id, null));
    await db().insert(schema.committees).values({ councilId, id: 1, nameEn: "Cabinet", kind: "cabinet" }).onConflictDoNothing();
    await db().insert(schema.meetings).values({ councilId, id, committeeId: 1, date: later(-daysAgo), detailHash: replyHash(site.meetings.get(id)!), detailFetchedAt: new Date("2026-12-01T12:00:00Z") });
    return id;
  }
  /** The run of a night some days on: the meetings it asked for. */
  async function night(days: number, args = {}): Promise<number[]> {
    vi.setSystemTime(new Date(`${later(days)}T12:00:00Z`));
    site.asked = [];
    await changedBy(meetingDetailsJob, args);
    return site.asked.sort((a, b) => a - b);
  }
  const listed = () => Object.keys((state.get(LATE_KEY) as LateMinutes).found);
  /** The number of a meeting whose turn comes on the night some days on. */
  const numbered = (days: number, n = 1) => n * 700 + turnOf(later(days));

  beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"] }));
  afterAll(() => void vi.useRealTimers());
  beforeEach(async () => {
    site.meetings.clear();
    site.reports = 0;
    await clear();
  });

  it("is asked for each night for ninety days, once a week for a year, and then no more", async () => {
    const [recent, older, ancient] = [await held(numbered(3), 80), await held(numbered(3, 2), 120), await held(numbered(3, 3), 400)];
    const asked = [];
    for (let day = 0; day < 7; day++) asked.push(await night(day));
    expect(asked.map((ids) => ids.includes(older))).toEqual([false, false, false, true, false, false, false]);
    expect(asked.every((ids) => ids.includes(recent) && !ids.includes(ancient))).toBe(true);
  });

  it("is on the emails' list when its minutes come, except on the first look, when they may have been out for months", async () => {
    const [first, second, recent] = [await held(numbered(0), 120), await held(numbered(0, 2), 130), await held(5, 70)];
    site.meetings.set(first, reply(first, "RESOLVED that they be mended."));
    await night(0);
    expect(await db().select({ id: schema.meetings.id }).from(schema.meetings).where(eq(schema.meetings.minutesPublished, true))).toEqual([{ id: first }]);
    expect(listed()).toEqual([]);
    site.meetings.set(second, reply(second, "RESOLVED that they be mended."));
    site.meetings.set(recent, reply(recent, "RESOLVED that they be mended."));
    expect(await night(7)).toEqual([recent, second]);
    expect(listed().sort()).toEqual([`oldham:${second}`, `oldham:${recent}`].sort());
    expect(await night(14)).toEqual([]);
    expect(listed()).toHaveLength(2);
    await night(42);
    expect(listed()).toEqual([]);
  });

  it("is not looked for by a run that says what to read, or at a council read only by agreement", async () => {
    const id = await held(numbered(0), 120);
    expect(await night(0, { council: "oldham" })).toEqual([]);
    await held(id + 7, 120, "cornwall");
    expect(await night(0)).toEqual([id]);
  });

  it("is read without its reports where the history run read that far back without them", async () => {
    state.set(noReportsKey("oldham"), later(-100));
    const [before, since] = [await held(numbered(0), 120), await held(numbered(0, 2), 95)];
    for (const id of [before, since]) site.meetings.set(id, reply(id, "RESOLVED that they be mended."));
    expect(await night(0)).toEqual([before, since]);
    expect(site.reports).toBe(1);
  });
});
