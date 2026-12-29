import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { nights } from "../lib/nights.fixture";
import { addDays } from "../lib/util";
import { meetingsJob } from "./meetings";

/** The calendar a council's site answers with, and what was asked for. Nobody's site is asked. */
const site = vi.hoisted(() => ({ calendar: "", calendars: [] as string[], asked: [] as number[] }));
vi.mock("../lib/http", () => ({
  fetchText: async (url: string) => {
    if (url.includes("/GetMeetings?")) {
      site.calendars.push(url);
      return { ok: true, status: 200, url, text: site.calendar };
    }
    site.asked.push(Number(url.match(/lMeetingId=(\d+)/)?.[1]));
    return { ok: false, status: 500, url, error: "HTTP 500" };
  },
}));

// Runs where a test database is given (TEST_DATABASE_URL), as in the checks on GitHub. Made-up meetings throughout.
describe.skipIf(!process.env.TEST_DATABASE_URL)("the nightly look at each council's calendar", () => {
  const TODAY = "2027-03-10";
  const { db, clear, changedBy } = nights("calendar_test");
  const ago = (days: number) => addDays(TODAY, -days);
  const uk = (iso: string) => iso.split("-").reverse().join("/");
  const lists = (...held: Array<[id: number, date: string, time: string]>) =>
    `<getmeetings><committee><committeeid>1</committeeid><committeetitle>Cabinet</committeetitle><committeemeetings>${held
      .map(([id, date, time]) => `<meeting><meetingid>${id}</meetingid><meetingdate>${uk(date)}</meetingdate><meetingtime>${time}</meetingtime><meetingstatus>Confirmed</meetingstatus></meeting>`)
      .join("")}</committeemeetings></committee></getmeetings>`;
  const hold = (id: number, date: string, councilId = "oldham") => db().insert(schema.meetings).values({ councilId, id, committeeId: 1, date, status: "Confirmed" });

  beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"] }).setSystemTime(new Date(`${TODAY}T12:00:00Z`)));
  afterAll(() => void vi.useRealTimers());
  beforeEach(async () => {
    Object.assign(site, { calendar: "", calendars: [], asked: [] });
    await clear();
    for (const councilId of ["oldham", "kirklees"]) await db().insert(schema.committees).values({ councilId, id: 1, nameEn: "Cabinet", kind: "cabinet" });
  });

  it("gives a meeting held months ago the time it started, with one request for each committee", async () => {
    await hold(1, ago(150));
    site.calendar = lists([1, ago(150), "2.00 pm"], [2, ago(-190), "10:30"]);
    await changedBy(meetingsJob, { council: "oldham" });
    expect(site.calendars).toHaveLength(1);
    expect(await db().select({ id: schema.meetings.id, at: schema.meetings.startTime, read: schema.meetings.detailFetchedAt }).from(schema.meetings).orderBy(schema.meetings.id)).toEqual([
      { id: 1, at: "14:00", read: null },
      { id: 2, at: "10:30", read: null },
    ]);
  });

  it("asks by its own number only after a recent meeting that the calendar no longer lists", async () => {
    await hold(1, ago(150));
    await hold(2, ago(10));
    await changedBy(meetingsJob, { council: "oldham" });
    expect(site.asked).toEqual([2]);
  });

  it("asks a council read only by agreement for no more than when it was made", async () => {
    await changedBy(meetingsJob, { council: "kirklees" });
    const asked = decodeURIComponent(site.calendars.join());
    expect(asked).toContain(uk(ago(28)));
    expect(asked).toContain(uk(ago(-56)));
  });
});
