/** What a reader sees of a council whose records have stopped, because it said no to us or its site went silent: what we hold, with the day it was last read. Made-up meetings and people. */
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { committees, councillors, meetings, sourceReads } from "@/db/schema";
import { formatDate, ukToday } from "@/i18n/format";
import { addDays } from "@/lib/forward-plan";
import { meetingsJob } from "../pipeline/jobs/meetings";
import { readDaysJob } from "../pipeline/jobs/read-days";
import type { JobContext } from "../pipeline/lib/job";
import { nights } from "../pipeline/lib/nights.fixture";

const EMPTY = vi.hoisted(() => "<getmeetings></getmeetings>");
const site = vi.hoisted(() => ({ db: null as unknown, answers: true, answer: EMPTY, tags: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("next/navigation", () => ({ useSelectedLayoutSegment: () => null, notFound: () => {} }));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: (tag: string) => void site.tags.push(tag) }));
/** Nobody's site is asked. A council's calendar lists nothing, or doesn't answer. */
vi.mock("../pipeline/lib/http", () => ({ fetchText: async (url: string) => (site.answers ? { ok: true, status: 200, url, text: site.answer } : { ok: false, status: 0, url, error: "timeout" }) }));
vi.mock("@/db", () => ({ getDb: () => site.db }));

const { LastRead } = await import("@/components/last-read");
const { mainMeetingsAhead, weekAheadAcross, weekDayCounts } = await import("@/data/search");
const { councilConfig } = await import("@/lib/councils");
const { GET } = await import("@/app/feeds/[file]/route");
const { POST } = await import("@/app/api/revalidate/route");
const { default: CouncilLayout } = await import("@/app/[lang]/[council]/layout");

describe.skipIf(!process.env.TEST_DATABASE_URL)("a council whose records have stopped", () => {
  const held = nights("last_read_test");
  const today = ukToday();
  const councils = ["cornwall", "oldham"];
  const line = async (id: string) => renderToStaticMarkup(await LastRead({ locale: "en", council: councilConfig(id)! }));
  const calendar = async (id: string) => (await (await GET(new NextRequest(`https://example.org/feeds/${id}.ics`), { params: Promise.resolve({ file: `${id}.ics` }) })).text()).replace(/\r\n /g, "");

  beforeEach(async () => {
    site.db = held.db();
    await held.clear();
    await held.db().delete(councillors);
    await held.db().delete(sourceReads);
    Object.assign(site, { answers: true, answer: EMPTY, tags: [] });
    for (const councilId of councils) {
      await held.db().insert(councillors).values({ councilId, id: 1, name: "Alex Example" });
      await held.db().insert(committees).values({ councilId, id: 1, nameEn: "Cabinet", kind: "cabinet" });
      await held.db().insert(meetings).values({ councilId, id: 1, committeeId: 1, date: addDays(today, 2), startTime: "10:00", status: "Confirmed" });
    }
  });

  it("has a line on its pages with the day it was last read and where to find anything newer", async () => {
    const html = await line("cornwall");
    expect(html).toContain(`We have this council&#x27;s records as they stood on ${formatDate("en", today)}.`);
    expect(html).toContain('href="https://democracy.cornwall.gov.uk"');
    expect(await line("oldham")).toBe("");
  });

  const readOn = (day: string) => held.db().update(councillors).set({ updatedAt: new Date(`${day}T12:00:00Z`) }).where(eq(councillors.councilId, "oldham"));

  it("has one too once its website hasn't answered for more than a week, and none again when it does", async () => {
    await readOn(addDays(today, -7));
    expect(await line("oldham")).toBe("");
    const day = addDays(today, -8);
    await readOn(day);
    const html = await line("oldham");
    expect(html).toContain(`We have this council&#x27;s records as they stood on ${formatDate("en", day)}.`);
    expect(html).toContain('href="https://committees.oldham.gov.uk"');
    expect(await calendar("oldham")).toContain(`From the council's records as they stood on ${formatDate("en", day)}.`);
    await readOn(today);
    expect(await line("oldham")).toBe("");
  });

  it("has it on every page, before anything the page says", async () => {
    const page = async (council: string) => {
      const props = { params: Promise.resolve({ lang: "en", council }), children: createElement("h1", null, "Any page") };
      const { prelude } = await prerender(createElement(CouncilLayout as (p: typeof props) => Promise<React.ReactElement>, props));
      return new Response(prelude as ReadableStream).text();
    };
    expect(await page("cornwall")).toMatch(/as they stood on [^]*Any page/);
    expect(await page("oldham")).not.toContain("as they stood");
  });

  it("has none while its site still answers, whatever has changed", async () => {
    await readOn(addDays(today, -20));
    await held.db().update(meetings).set({ detailFetchedAt: new Date(`${addDays(today, -1)}T12:00:00Z`) }).where(eq(meetings.councilId, "oldham"));
    expect(await line("oldham")).toBe("");
    // Its list of councillors can't be taken in, and no meeting has changed for weeks.
    await held.db().update(meetings).set({ detailFetchedAt: new Date(`${addDays(today, -15)}T12:00:00Z`) }).where(eq(meetings.councilId, "oldham"));
    expect(await line("oldham")).toContain(formatDate("en", addDays(today, -15)));
    await held.changedBy(meetingsJob, { council: "oldham" });
    expect(await line("oldham")).toBe("");
  });

  it("isn't taken for one that answers when only we have asked", async () => {
    await readOn(addDays(today, -20));
    site.answers = false;
    await held.changedBy(meetingsJob, { council: "oldham" });
    expect(await line("oldham")).toContain(formatDate("en", addDays(today, -20)));
  });

  it("isn't taken for one that answers while its website gives a page of its own in place of the calendar", async () => {
    await readOn(addDays(today, -20));
    site.answer = "<!doctype html><title>Closed for maintenance</title>";
    await held.changedBy(meetingsJob, { council: "oldham" });
    expect(await line("oldham")).toContain(formatDate("en", addDays(today, -20)));
    site.answer = '<?xml version="1.0"?>\n<getmeetings>\n</getmeetings>';
    await held.changedBy(meetingsJob, { council: "oldham" });
    expect(await line("oldham")).toBe("");
  });

  it("says so too where we hold meetings and no councillors", async () => {
    await held.db().delete(councillors);
    await held.db().update(meetings).set({ detailFetchedAt: new Date(`${addDays(today, -9)}T12:00:00Z`) });
    expect(await line("oldham")).toContain(formatDate("en", addDays(today, -9)));
  });

  it("tells the pages only when a council goes silent or answers once more", async () => {
    const tonight = async () => {
      const touched = new Set<string>();
      const ctx = { db: held.db(), touched, args: {}, log: () => {}, count: () => {}, getState: async (k: string) => held.state.get(k) ?? null, setState: async (k: string, v: unknown) => void held.state.set(k, v) };
      await readDaysJob.run(ctx as unknown as JobContext);
      return [...touched];
    };
    expect(await tonight()).toEqual(["read-days"]);
    expect(await tonight()).toEqual([]);
    await readOn(addDays(today, -8));
    expect(await tonight()).toEqual(["read-days"]);
    expect(held.state.get("read-days:late")).toEqual([`oldham ${addDays(today, -8)}`]);
    expect(await tonight()).toEqual([]);
    await readOn(today);
    const tags = await tonight();
    vi.stubEnv("REVALIDATE_SECRET", "made-up");
    await POST(new NextRequest("https://example.org/api/revalidate", { method: "POST", headers: { authorization: "Bearer made-up" }, body: JSON.stringify({ tags }) }));
    expect(site.tags).toEqual(["read-days"]);
  });

  it("keeps the dates it gave us on its own pages, and out of every list with other councils'", async () => {
    const only = [{ councilId: "oldham" }];
    expect(await weekAheadAcross()).toMatchObject(only);
    expect((await weekDayCounts()).reduce((n, d) => n + d.n, 0)).toBe(1);
    expect((await mainMeetingsAhead(28, { page: 1 })).rows).toMatchObject(only);
    expect((await mainMeetingsAhead(28, { council: "cornwall", page: 1 })).total).toBe(1);
  });

  it("says on each date in its calendar when we last read it", async () => {
    const said = `From the council's records as they stood on ${formatDate("en", today)}.`;
    expect(await calendar("cornwall")).toContain(said);
    expect(await calendar("oldham")).not.toContain("as they stood");
  });
});
