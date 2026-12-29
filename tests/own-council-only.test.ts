/**
 * A page about one council asks the database about that council alone. Its year at a glance and who runs it came out of
 * a count of every council's records, which took seconds: on 29 December 2026 132 councils' pages were asked for within a
 * minute, and none could be made again in time. Asked for on its own, a council's answer has to be the very one the pages
 * that list every council give. The councillors and papers here are made up.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { allCabinets, councilCabinet } from "@/data/cabinets";
import { councilActivity, papersHeld, papersOf } from "@/data/council";
import { forwardPlanCoverage, plannedDecisions } from "@/data/forward-plans";
import * as schema from "@/db/schema";
import { ukToday } from "@/i18n/format";
import { addDays } from "@/lib/forward-plan";
import { nights } from "../pipeline/lib/nights.fixture";

const site = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@/db", () => ({ getDb: () => site.db }));

/** One with a Cabinet, one with an elected mayor, one run by committees, one whose Cabinet comes from its own page, and one with nothing but its list of councillors. */
const COUNCILS = ["kent", "hackney", "brentwood", "vale-of-glamorgan", "wrexham"];

describe.skipIf(!process.env.TEST_DATABASE_URL)("one council's records, asked for on their own", () => {
  const night = nights("own_council_only_test");

  it("are the same as its part of every council's", async () => {
    const db = night.db();
    site.db = db;
    const today = ukToday();
    await db.insert(schema.councils).values(COUNCILS.map((id) => ({ id, nameEn: id, nameCy: id, active: true })));
    for (const [n, councilId] of COUNCILS.entries()) {
      const named = `Councillor Example ${councilId}`;
      await db.insert(schema.councillors).values([
        { councilId, id: 1, name: `${named} One`, partyId: "con", partyLabel: "Conservative", current: true, keyPosts: [councilId === "hackney" ? "Elected Mayor" : "Leader of the Council"] },
        { councilId, id: 2, name: `${named} Two`, partyId: "lab", partyLabel: "Labour", current: true, keyPosts: ["Cabinet Member for Housing"] },
        { councilId, id: 3, name: `${named} Three`, current: false },
      ]);
      if (councilId === "wrexham") continue;
      const main = councilId === "brentwood" ? "Finance, Assets and Policy Committee" : "Cabinet";
      await db.insert(schema.committees).values([
        { councilId, id: 1, nameEn: main, kind: main === "Cabinet" ? "cabinet" : "other" },
        { councilId, id: 2, nameEn: "Housing Scrutiny Committee", kind: "scrutiny" },
      ]);
      await db.insert(schema.committeeMembers).values([
        { councilId, committeeId: 1, councillorId: 1, role: "chair" },
        { councilId, committeeId: 1, councillorId: 2, role: "member" },
        { councilId, committeeId: 2, councillorId: 2, role: "chair" },
      ]);
      // A different number of meetings at each council, so that one council's count can't pass for another's.
      for (let m = 1; m <= 2 + n; m++) {
        await db.insert(schema.meetings).values({ councilId, id: m, committeeId: m === 1 ? 2 : 1, date: addDays(today, -20 * m), minutesPublished: true });
        await db.insert(schema.agendaItems).values({ councilId, id: m, meetingId: m, seq: 1, title: "Forward Plan", minutes: councilId === "hackney" ? null : "It was agreed." });
        await db.insert(schema.attendance).values([
          { councilId, meetingId: m, councillorId: 1, status: "present" },
          { councilId, meetingId: m, councillorId: 2, status: m > n ? "apologies" : "present" },
        ]);
        await db.insert(schema.decisions).values({ councilId, meetingId: m, agendaItemId: m, text: "Agreed." });
      }
      await db.insert(schema.executivePosts).values({ councilId, postId: 1, councillorId: 2, title: "Cabinet Member for Housing", url: "https://example.org/post" });
      await db.insert(schema.sourceReads).values([
        { councilId, source: "executive-posts", readAt: new Date(), outcome: "ok", rows: 1 },
        { councilId, source: "forward-plan", readAt: new Date(), outcome: "ok", rows: 3 },
      ]);
      const plan = { councilId, url: "https://example.org/plan" };
      await db.insert(schema.plannedDecisions).values([
        { ...plan, issueId: 1, title: `New bridge, ${councilId}`, executive: true, due: addDays(today, 10 + n), listed: true },
        { ...plan, issueId: 2, title: `New hall, ${councilId}`, listed: true },
        { ...plan, issueId: 3, title: `New road, ${councilId}`, due: addDays(today, -10), listed: false, takenMeetingId: 1 },
        { ...plan, issueId: 4, title: `New lamp, ${councilId}`, due: addDays(today, -10), listed: false },
      ]);
    }

    const [activity, cabinets, held, coverage, plans] = [await councilActivity(), await allCabinets(), await papersHeld(), await forwardPlanCoverage(), await plannedDecisions()];
    // What they are compared with isn't empty, and differs from council to council.
    expect(activity.map((a) => a.meetings).sort()).toEqual([0, 2, 3, 4, 5]);
    expect(cabinets.filter((c) => c.members.length || c.byCommittees?.committees.length).map((c) => c.councilId).sort()).toEqual(["brentwood", "hackney", "kent", "vale-of-glamorgan"]);
    expect(held).toMatchObject({ hackney: { agendas: true, minutes: false }, kent: { agendas: true, minutes: true } });
    expect([plans.ahead.length, plans.undated.length, plans.taken.length]).toEqual([4, 4, 4]);

    for (const id of [...COUNCILS, "leeds", "nowhere"]) {
      expect(await councilActivity(id), id).toEqual(activity.filter((a) => a.councilId === id));
      expect(await councilCabinet(id), id).toEqual(cabinets.find((c) => c.councilId === id) ?? null);
      expect(await papersOf(id), id).toEqual(held[id] ?? { agendas: false, minutes: false });
      expect(await forwardPlanCoverage(id), id).toEqual(coverage.filter((c) => c.councilId === id));
      const own = await plannedDecisions(id);
      for (const list of ["ahead", "period", "undated", "overdue", "taken"] as const) expect(own[list], `${id}, ${list}`).toEqual(plans[list].filter((d) => d.councilId === id));
    }
  });
});

describe("a page about one council", () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : f.name.endsWith(".tsx") ? [join(dir, f.name)] : []));

  it("names its council whenever it asks for records that every council has", () => {
    const pages = files("src/app/[lang]/[council]");
    expect(pages.length).toBeGreaterThan(10);
    const everybody = /\b(councilActivity|allCabinets|papersHeld|forwardPlanCoverage|plannedDecisions)\(\)/;
    expect(pages.filter((f) => everybody.test(readFileSync(f, "utf8")))).toEqual([]);
  });
});
