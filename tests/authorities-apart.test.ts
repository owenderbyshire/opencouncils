/**
 * England's strategic authorities aren't councils. Their records are in a part of the database of their own, so that no
 * list, count or feed of councils can come across them (data/curated/authorities.ts). The records here are made up.
 */
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { COUNCILS } from "@data/curated/councils";
import { AUTHORITIES, authorityById, authoritySource, isTestCommittee } from "@data/curated/authorities";
import { apiAuthorities, apiAuthorityMeetings, authoritiesHeld, authorityMeeting, authorityStanding, authorityMeetings } from "@/data/authorities";
import { apiMeetingsExport } from "@/data/open-data";
import { createDb } from "@/db/client";
import * as schema from "@/db/schema";
import { ukToday } from "@/i18n/format";
import { addDays } from "@/lib/forward-plan";
import combined from "@data/curated/combined-authorities.json";
import { aboutBody, AUTHORITY_SUMMARIES_GBP, readAuthorities, SCHEMA } from "../pipeline/jobs/authorities";
import { summaryBudgetPence } from "../pipeline/jobs/summaries";
import type { JobContext } from "../pipeline/lib/job";
import { nights } from "../pipeline/lib/nights.fixture";

const site = vi.hoisted(() => ({ db: null as unknown, pages: {} as Record<string, string>, asked: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@/db", () => ({ getDb: () => site.db }));
// No test asks a real site: each address answers with what the test put there, or not at all.
vi.mock("../pipeline/lib/http", async (real) => {
  const answer = (url: string) => (site.asked.push(url), site.pages[url]);
  return {
    ...(await real<typeof import("../pipeline/lib/http")>()),
    fetchText: async (url: string) => (answer(url) === undefined ? { ok: false, error: "HTTP 404" } : { ok: true, text: site.pages[url] }),
    fetchBytes: async (url: string) => (answer(url) === undefined ? { ok: false, error: "HTTP 404" } : { ok: true, bytes: Buffer.from(site.pages[url]) }),
  };
});

describe("the list of authorities", () => {
  const sources = AUTHORITIES.flatMap((a) => a.sources);

  it("has each of the 20 once: some records to read, or why there are none", () => {
    expect(new Set(AUTHORITIES.map((a) => a.id)).size).toBe(20);
    for (const a of AUTHORITIES) expect([a.id, a.sources.length > 0]).toEqual([a.id, a.why === undefined]);
    expect(AUTHORITIES.filter((a) => a.sources.length).length).toBe(12);
  });

  it("calls each by the name in the Government's list", () => {
    const official = combined.authorities.map((a) => a.name);
    // The Greater London Authority isn't made up of councils, so that list is without it.
    expect(AUTHORITIES.map((a) => a.name).filter((n) => !official.includes(n))).toEqual(["Greater London Authority"]);
    expect(official.length).toBe(19);
  });

  it("gives every set of records an id of its own", () => {
    expect(new Set(sources.map((s) => s.id)).size).toBe(sources.length);
    // "lancashire" is a council's id too, which is why the two are never in one table.
    expect(sources.map((s) => s.id).filter((id) => COUNCILS.some((c) => c.id === id))).toEqual(["lancashire"]);
    expect(authoritySource("greater-london-mayor")?.authority.id).toBe("greater-london");
  });

  it("knows what a supplier left to try the site out", () => {
    expect(["zzTestCommittee", "ZZZ Dummy Meeting", "TEST - LP", "Overview (test)"].every(isTestCommittee)).toBe(true);
    expect(["Transport Committee", "Testing Skills Board", "Combined Authority Board"].some(isTestCommittee)).toBe(false);
  });

  it("tells the AI what each body is, and never that London's are councils working together", () => {
    for (const id of ["greater-london", "greater-london-mayor"]) expect(aboutBody(id)).not.toMatch(/councils of one area/);
    expect(aboutBody("greater-london")).toContain("London Assembly");
    expect(aboutBody("north-east")).toMatch(/councils of one area working together/);
  });

  it("says how a meeting stands in the publisher's own word for it", () => {
    const m = (status: string | null, cancelled = true, date = "2027-01-20") => authorityStanding({ status, cancelled, date }, "2027-01-01");
    expect([m("Postponed")?.kind, m("Cancelled")?.kind, m("Withdrawn")?.kind, m(null)?.kind]).toEqual(["postponed", "cancelled", "withdrawn", "cancelled"]);
    expect(m("Moved; to 18 February 2027")).toEqual({ kind: "moved-to", day: "2027-02-18" });
    expect(m("Confirmed", false)).toBeNull();
    expect(m("Provisional", false, "2026-12-01")).toBeNull();
  });

  it("caps their summaries apart from the councils'", () => {
    expect(AUTHORITY_SUMMARIES_GBP).toBe(10);
    expect(summaryBudgetPence("2027-01")).toBe(6000);
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)("their part of the database", () => {
  const night = nights("authorities_apart_test");
  const today = ukToday();
  const [past, ahead] = [addDays(today, -20), addDays(today, 20)];

  const context = (args: JobContext["args"]) => {
    const stats: Record<string, number> = {};
    const touched = new Set<string>();
    return { stats, touched, ctx: { args, stats, touched, log: () => {}, warn: () => {}, count: (k: string, n = 1) => void (stats[k] = (stats[k] ?? 0) + n) } as unknown as JobContext };
  };
  const theirs = () => {
    const at = new URL(process.env.TEST_DATABASE_URL!);
    at.pathname = "/authorities_apart_test";
    return createDb(at.toString(), { max: 1, schema: SCHEMA });
  };

  beforeAll(async () => {
    const db = night.db();
    site.db = db;
    const councilId = "lancashire";
    await db.insert(schema.councils).values({ id: councilId, nameEn: "Lancashire County Council", nameCy: "Lancashire County Council", active: true });
    await db.insert(schema.committees).values([
      { councilId, id: 1, nameEn: "Cabinet", kind: "cabinet" },
      { councilId, id: 1984, nameEn: "Lancashire Combined County Authority", kind: "other" },
    ]);
    await db.insert(schema.meetings).values([
      { councilId, id: 1, committeeId: 1, date: past, minutesPublished: true },
      { councilId, id: 2, committeeId: 1984, date: past, minutesPublished: true, startTime: "10:00" },
      { councilId, id: 3, committeeId: 1984, date: ahead },
    ]);
    await db.insert(schema.agendaItems).values([
      { councilId, id: 11, meetingId: 1, seq: 1, title: "A council's road", minutes: "RESOLVED: that it be mended." },
      { councilId, id: 21, meetingId: 2, seq: 1, title: "A new bus route", minutes: "RESOLVED: that it be run." },
    ]);
    await db.insert(schema.decisions).values([
      { councilId, meetingId: 1, agendaItemId: 11, text: "That it be mended." },
      { councilId, meetingId: 2, agendaItemId: 21, text: "That it be run." },
    ]);
    await db.insert(schema.summaries).values({ councilId, meetingId: 2, model: "none", promptVersion: "1", inputHash: "x", content: { overviewEn: "A bus.", overviewCy: "", items: [] }, costPence: "4" } as never);
  });

  it("has every table in the same shape as the councils'", async () => {
    const shape = await night.db().execute<{ t: string; at: string; is: string }>(sql`
      select table_name as t, table_schema as at, string_agg(column_name || ' ' || udt_name || ' ' || is_nullable || ' ' || is_generated, ', ' order by column_name) as is
      from information_schema.columns c
      where table_schema in ('public', ${SCHEMA}) and exists (select 1 from information_schema.tables x where x.table_schema = ${SCHEMA} and x.table_name = c.table_name)
      group by 1, 2`);
    const of = (at: string) => Object.fromEntries([...shape].filter((s) => s.at === at).map((s) => [s.t, s.is]));
    expect(Object.keys(of(SCHEMA)).length).toBe(14);
    // A migration that changes one of these tables has to change its twin.
    expect(of(SCHEMA)).toEqual(of("public"));
  });

  it("is where every connection writes, a new one in the middle of a run too", async () => {
    const { db, client } = theirs();
    const at = async () => [...(await db.execute<{ at: string; pid: number }>(sql`select current_schema() as at, pg_backend_pid() as pid`))][0];
    const first = await at();
    await night.db().execute(sql`select pg_terminate_backend(${first.pid})`);
    await new Promise((done) => setTimeout(done, 200));
    const second = await at().catch(at);
    await client.end();
    expect([first.at, second.at, second.pid === first.pid]).toEqual([SCHEMA, SCHEMA, false]);
  });

  it("is the only place the job writes to", async () => {
    await expect(readAuthorities(context({ authority: "lancashire", "no-summaries": true }).ctx, night.db())).rejects.toThrow(/writes to "public"/);
  });

  it("gets the authority's meetings out of a council's records, and leaves the council's own", async () => {
    const { db, client } = theirs();
    const { ctx, stats, touched } = context({ authority: "lancashire", "no-summaries": true });
    try {
      await readAuthorities(ctx, db);
      await readAuthorities(ctx, db);
      const held = await db.select().from(schema.meetings);
      expect(held.map((m) => [m.councilId, m.id])).toEqual([["lancashire", 2], ["lancashire", 3]]);
      expect((await db.select().from(schema.committees)).map((c) => [c.nameEn, c.kind])).toEqual([["Lancashire Combined County Authority", "council"]]);
      expect((await db.select().from(schema.decisions)).map((d) => d.text)).toEqual(["That it be run."]);
      // What the summary cost was paid under the councils' cap.
      expect((await db.select().from(schema.summaries)).map((s) => s.costPence)).toEqual([null]);
    } finally {
      await client.end();
    }
    expect(stats.meetingsCopied).toBe(4);
    expect([...touched]).toEqual(["authorities"]);
    expect((await night.db().select().from(schema.meetings).where(eq(schema.meetings.councilId, "lancashire"))).length).toBe(3);
  });

  it("is what the authorities' pages and list read, and all they read", async () => {
    expect(await authoritiesHeld()).toEqual({ lancashire: { meetings: 1, last: past, next: ahead } });
    const { upcoming, recent, earlier } = await authorityMeetings("lancashire");
    expect([upcoming.map((m) => m.id), recent.map((m) => [m.id, m.decisions, m.summarised]), earlier]).toEqual([[3], [[2, 1, true]], 0]);
    expect(await authorityMeeting("lancashire", 1)).toBeNull();
    expect(await authorityMeeting("lancashire", 2)).toMatchObject({ committee: "Lancashire Combined County Authority", startTime: "10:00", past: true, items: [{ title: "A new bus route", decision: "That it be run." }] });
    const all = (await apiAuthorities()).rows;
    expect(all.length).toBe(20);
    expect(all.find((a) => a.id === "cumbria")).toMatchObject({ read: false, notReadBecause: "refused", meetingsHeld: null });
    const api = await apiAuthorityMeetings(null, null, null, null, 100, null);
    expect(api.rows.map((r) => r.page)).toEqual([expect.stringMatching(/\/authorities\/lancashire\/meetings\/2$/), expect.stringMatching(/\/authorities\/lancashire\/meetings\/3$/)]);
  });

  it("can't be reached by the councils' list of meetings", async () => {
    await night.db().execute(sql`insert into authorities.committees (council_id, id, name_en, kind) values ('north-east', 9, 'Cabinet', 'cabinet')`);
    await night.db().execute(sql`insert into authorities.meetings (council_id, id, committee_id, date) values ('north-east', 9, 9, ${past})`);
    const councils = await apiMeetingsExport(null, null, null, null, 100);
    expect(councils.rows.map((r) => [r.council, r.id])).toEqual([["lancashire", 1], ["lancashire", 2], ["lancashire", 3]]);
    expect((await apiAuthorityMeetings("north-east", null, null, null, 100, null)).rows.map((r) => r.id)).toEqual([9]);
  });

  it("goes on past minutes that aren't a PDF, and past an authority whose site is down", async () => {
    const start = "https://teesvalley-ca.gov.uk/about/leadership/cabinet-boards-committees/meetings/";
    const words = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    const panel = (day: string, links = "", note = "") => `<div class="accordion__item"><button class="accordion__item-title">${words(day)}, 10am ${note}</button>${links}</div>`;
    // Its real site said no, so the list has nothing to read there: here it is read as if it had agreed.
    const teesValley = authorityById("tees-valley")!;
    teesValley.sources = [{ id: "tees-valley", main: /^Cabinet$/, from: { system: "papers", site: "tees-valley", page: start } }];
    const cabinet = `${start}cabinet-meetings-and-papers/`;
    site.pages = { [start]: `<a href="${cabinet}">Cabinet</a>`, [`${start}minutes.pdf`]: "<html>Page not found</html>" };
    const minutes = `<a href="${start}minutes.pdf">Minutes</a>`;
    const [first, second, off] = [addDays(today, 10), addDays(today, 17), addDays(today, 30)];
    const { db, client } = theirs();
    const run = () => readAuthorities(context({ "no-summaries": true }).ctx, db);
    const tees = async () => (await db.select().from(schema.meetings).where(eq(schema.meetings.councilId, "tees-valley"))).map((m) => [m.date, m.status]).sort();
    try {
      await db.execute(sql`delete from meetings where council_id = 'lancashire'`);
      site.pages[cabinet] = panel(past, minutes) + panel(first) + panel(off, "", "POSTPONED");
      await expect(run()).rejects.toThrow(/hull-and-east-yorkshire: its page.*tees-valley: 0 pages and the minutes of 1 meetings/);
      // The meeting is held with its links, and its minutes are asked for again.
      expect(await tees()).toEqual([[past, null], [first, null], [off, "Postponed"]]);
      expect((await authorityMeetings("tees-valley")).recent.map((m) => m.date)).toEqual([past]);
      // The copies come after both, and were made.
      expect(await db.$count(schema.meetings, eq(schema.meetings.councilId, "lancashire"))).toBe(2);

      // Moved to another day: its old entry goes, and comes back if the page lists that day again.
      site.pages[cabinet] = panel(past, minutes) + panel(second) + panel(off, "", "POSTPONED");
      await run().catch(() => {});
      expect(await tees()).toEqual([[past, null], [first, "Deleted"], [second, null], [off, "Postponed"]]);
      expect((await authorityMeetings("tees-valley")).upcoming.map((m) => [m.date, m.standing?.kind ?? null])).toEqual([[second, null], [off, "postponed"]]);
      site.pages[cabinet] = panel(past, minutes) + panel(first) + panel(second) + panel(off, "", "POSTPONED");
      await run().catch(() => {});
      expect((await tees())[1]).toEqual([first, null]);

      // A page that can't be read takes nothing away.
      delete site.pages[cabinet];
      await run().catch(() => {});
      expect((await tees()).every(([, status]) => status !== "Deleted")).toBe(true);

      // Minutes held for a while are left alone, and `--again` asks for them once more.
      const old = addDays(today, -60);
      site.pages[cabinet] = panel(old, minutes);
      await run().catch(() => {});
      await db.update(schema.meetings).set({ minutesPublished: true }).where(eq(schema.meetings.date, old));
      const asked = async (args: JobContext["args"]) => {
        const { ctx, stats } = context({ "no-summaries": true, ...args });
        await readAuthorities(ctx, db).catch(() => {});
        return stats.minutesNotReadable ?? 0;
      };
      expect(await asked({})).toBe(0);
      expect(await asked({ again: true })).toBe(1);
    } finally {
      teesValley.sources = [];
      await client.end();
    }
  });

  it("never says that nothing is held when the database couldn't be asked", async () => {
    const real = site.db;
    site.db = { execute: () => Promise.reject(new Error("down")) };
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(await authoritiesHeld()).toBeNull();
      expect((await apiAuthorities()).rows.find((a) => a.id === "north-east")).toMatchObject({ read: true, meetingsHeld: null });
    } finally {
      site.db = real;
      quiet.mockRestore();
    }
  });
});
