/**
 * A page about one council asks the database about that council alone. Its year at a glance and who runs it came out of
 * a count of every council's records, which took seconds: on 29 December 2026 132 councils' pages were asked for within a
 * minute, and none could be made again in time. Asked for on its own, a council's answer has to be the very one the pages
 * that list every council give. The councillors and papers here are made up.
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { sql, type SQL } from "drizzle-orm";
import { NextRequest } from "next/server";
import { createElement, type ReactElement } from "react";
import { prerender } from "react-dom/static";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { allCabinets, councilCabinet } from "@/data/cabinets";
import { councilActivity, papersHeld, papersOf } from "@/data/council";
import { seatsNow } from "@/data/elections";
import { forwardPlanCoverage, plannedDecisions } from "@/data/forward-plans";
import { partyBalanceRows } from "@/data/party-balance";
import { planningOf, planningPlaces } from "@/data/planning-guide";
import * as schema from "@/db/schema";
import { ukToday } from "@/i18n/format";
import { addDays } from "@/lib/forward-plan";
import type { PartyBalance } from "@/lib/party-balance";
import { councilPlanning } from "@/lib/planning-pages";
import { WALES_ONLY } from "@/lib/wales-only";
import type { PlanningFigures } from "../pipeline/jobs/planning-figures";
import { nights } from "../pipeline/lib/nights.fixture";
import { addUp, type AuthorityFigures } from "../pipeline/sources/planning-figures";

const site = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("@/db", () => ({ getDb: () => site.db }));

/** One with a Cabinet, one with an elected mayor, one run by committees, one whose Cabinet comes from its own page, and one with nothing but its list of councillors. */
const COUNCILS = ["kent", "hackney", "brentwood", "vale-of-glamorgan", "wrexham"];

const decided = (id: string, n: number): AuthorityFigures => ({ id, name: id, all: [40 + n, 10], hh: [20, 5], nh: [10, 3], mj: [1, 1], time: [30, 10, 10 + n] });
const nation = (page: string, authorities: AuthorityFigures[]) => ({ readAt: "2026-12-23T09:00:00.000Z", from: "2025-07-01", to: "2026-06-30", page, total: addUp(authorities), authorities, gaps: [] });
const FIGURES: PlanningFigures = {
  england: nation("https://example.org/england", [decided("hackney", 1), decided("brentwood", 2), decided("leeds", 3)]),
  wales: nation("https://example.org/wales", [decided("vale-of-glamorgan", 4)]),
};

/** Every page and picture about one council: what it is asked for, and words that show it was made with the records. */
const DIR = "src/app/[lang]/[council]";
const PAGES: Record<string, { params?: Record<string, string>; shows?: string[] }> = {
  [`${DIR}/page.tsx`]: { shows: ["2 meetings held", "Conservative", "Cabinet Member for Housing", "New bridge, kent"] },
  [`${DIR}/councillors/page.tsx`]: { shows: ["Example kent One"] },
  [`${DIR}/councillors/[id]/page.tsx`]: { params: { id: "2" }, shows: ["Example kent Two", "Housing Scrutiny Committee"] },
  [`${DIR}/committees/page.tsx`]: { shows: ["Housing Scrutiny Committee"] },
  [`${DIR}/committees/[id]/page.tsx`]: { params: { id: "1" }, shows: ["Example kent One", "Minutes published"] },
  [`${DIR}/meetings/page.tsx`]: { shows: ["Housing Scrutiny Committee", "Minutes published"] },
  [`${DIR}/meetings/unfiltered/page.tsx`]: { shows: ["Housing Scrutiny Committee", "Minutes published"] },
  [`${DIR}/meetings/[id]/page.tsx`]: { params: { id: "2" }, shows: ["Forward Plan", "It was agreed."] },
  [`${DIR}/wards/[slug]/page.tsx`]: { params: { slug: "exampleton" }, shows: ["Exampleton", "Example kent One"] },
  [`${DIR}/layout.tsx`]: { shows: ["Kent County Council"] },
  [`${DIR}/opengraph-image.tsx`]: {},
  "src/app/[lang]/councils/[id]/page.tsx": { params: { id: "leeds" }, shows: ["Leeds City Council"] },
  "src/app/[lang]/councils/[id]/opengraph-image.tsx": { params: { id: "leeds" } },
};

type Plan = { "Relation Name"?: string; Plans?: Plan[]; [detail: string]: unknown };
/** Every table that a query reads, with the conditions it is read by. */
const reads = (p: Plan): string[] => [
  ...(p["Relation Name"] ? [`${p["Relation Name"]}: ${["Index Cond", "Recheck Cond", "Filter"].flatMap((k) => (p[k] ? [p[k]] : [])).join(" and ") || "all of it"}`] : []),
  ...(p.Plans ?? []).flatMap(reads),
];
/** Read by the council's id, or by that of a row already read, or one row by its name, which can end in such an id. */
const itsOwn = (read: string) =>
  /\b(council_id|authority) = ('(kent|leeds)'|\w+\.(council_)?id\b)/.test(read) ||
  /^(pipeline_state: \(key|councils: \(id) = '/.test(read) ||
  /^pipeline_state: \(key = \('[\w-]+:'::text \|\| \w+\.council_id\)\)$/.test(read);

describe.skipIf(!process.env.TEST_DATABASE_URL)("one council's records, asked for on their own", () => {
  const night = nights("own_council_only_test");
  const today = ukToday();

  beforeAll(async () => {
    const db = night.db();
    site.db = db;
    await db.insert(schema.councils).values(COUNCILS.map((id) => ({ id, nameEn: id, nameCy: id, active: true })));
    for (const [n, councilId] of COUNCILS.entries()) {
      const named = `Councillor Example ${councilId}`;
      await db.insert(schema.councillors).values([
        { councilId, id: 1, name: `${named} One`, wardSlug: "exampleton", partyId: "con", partyLabel: "Conservative", current: true, keyPosts: [councilId === "hackney" ? "Elected Mayor" : "Leader of the Council"] },
        { councilId, id: 2, name: `${named} Two`, partyId: "lab", partyLabel: "Labour", current: true, keyPosts: ["Cabinet Member for Housing"] },
        { councilId, id: 3, name: `${named} Three`, current: false },
      ]);
      await db.insert(schema.wards).values({ councilId, slug: "exampleton", nameEn: "Exampleton", seats: 1 });
      await db.insert(schema.planningApplications).values({ name: councilId, authority: councilId, reference: `26/000${n}`, startDate: today });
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
    await db.insert(schema.pipelineState).values({ key: "planning-figures", value: FIGURES });
    for (const councilId of [...COUNCILS, "leeds"]) {
      const parties = [{ label: "Conservative", partyId: "con", seats: 1 }, { label: "Labour", partyId: "lab", seats: 1 }];
      await db.insert(schema.councilCompositions).values({ councilId, year: 2026, seats: 2, parties, control: "NOC" });
    }
  }, 60_000);

  /** Parties level on seats come in no set order. */
  const inAnyOrder = (b: PartyBalance) => ({ ...b, top: b.top?.kind === "level" ? { ...b.top, groups: new Set(b.top.groups) } : b.top });

  it("are the same as its part of every council's", async () => {
    site.db = night.db();
    const [activity, cabinets, held, coverage, plans] = [await councilActivity(), await allCabinets(), await papersHeld(), await forwardPlanCoverage(), await plannedDecisions()];
    const [seats, balances, places] = [await seatsNow(), await partyBalanceRows(), await planningPlaces()];
    // What they are compared with isn't empty, and differs from council to council.
    expect(activity.map((a) => a.meetings).sort()).toEqual([0, 2, 3, 4, 5]);
    expect(cabinets.filter((c) => c.members.length || c.byCommittees?.committees.length).map((c) => c.councilId).sort()).toEqual(["brentwood", "hackney", "kent", "vale-of-glamorgan"]);
    expect(held).toMatchObject({ hackney: { agendas: true, minutes: false }, kent: { agendas: true, minutes: true } });
    expect([plans.ahead.length, plans.undated.length, plans.taken.length]).toEqual([4, 4, 4]);
    expect(new Set(seats.map((s) => s.councilId))).toEqual(new Set(COUNCILS));
    expect(balances.map((b) => b.council).sort()).toEqual([...COUNCILS, "leeds"].sort());
    // Wrexham's own register is read, and it is in no official figures here.
    expect(places.map((p) => [p.id, p.official, p.register])).toEqual([["brentwood", true, false], ["hackney", true, false], ["leeds", true, false], ["vale-of-glamorgan", true, false], ["wrexham", false, true]]);

    for (const id of [...COUNCILS, "leeds", "nowhere"]) {
      expect(await councilActivity(id), id).toEqual(activity.filter((a) => a.councilId === id));
      expect(await councilCabinet(id), id).toEqual(cabinets.find((c) => c.councilId === id) ?? null);
      expect(await papersOf(id), id).toEqual(held[id] ?? { agendas: false, minutes: false });
      expect(await forwardPlanCoverage(id), id).toEqual(coverage.filter((c) => c.councilId === id));
      // Parties level on seats come in no set order.
      expect(new Set(await seatsNow(id)), id).toEqual(new Set(seats.filter((s) => s.councilId === id)));
      expect((await partyBalanceRows(id)).map(inAnyOrder), id).toEqual(balances.filter((b) => b.council === id).map(inAnyOrder));
      const place = places.find((p) => p.id === id);
      expect(await planningOf(id), id).toEqual(place ? councilPlanning(place, FIGURES) : null);
      const own = await plannedDecisions(id);
      for (const list of ["ahead", "period", "undated", "overdue", "taken"] as const) expect(own[list], `${id}, ${list}`).toEqual(plans[list].filter((d) => d.councilId === id));
    }
  });

  /** Puts down each question asked of the database, and says afterwards which of them read more than the council's own rows. */
  const listen = () => {
    const db = night.db();
    const asked: SQL[] = [];
    site.db = { execute: (q: SQL) => (asked.push(q), db.execute(q)) };
    return async () => {
      const tables: string[] = [];
      for (const q of asked) {
        const [r] = Array.from((await db.execute(sql`explain (format json) ${q}`)) as unknown as Array<{ "QUERY PLAN": Array<{ Plan: Plan }> }>);
        tables.push(...reads(r["QUERY PLAN"][0].Plan));
      }
      return tables.filter((read) => !itsOwn(read));
    };
  };

  it.each(Object.entries(PAGES))("are all that %s reads", async (file, { params, shows }) => {
    const readBeyond = listen();
    const make = (await import(/* @vite-ignore */ `../${file}`)).default as (props: unknown) => Promise<ReactElement | Response>;
    const made = await make({ params: Promise.resolve({ lang: "en", council: "kent", ...params }), searchParams: Promise.resolve({}), children: createElement("p") });
    if (shows) {
      const html = await new Response((await prerender(made as ReactElement)).prelude as ReadableStream).text();
      const words = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
      for (const s of shows) expect(words).toContain(s);
    }
    expect(await readBeyond()).toEqual([]);
  });

  it("are all that its calendar of planned decisions reads", async () => {
    const readBeyond = listen();
    const { GET } = await import("@/app/feeds/[file]/route");
    const file = "kent-planned-decisions.ics";
    const made = await GET(new NextRequest(`https://example.org/feeds/${file}`), { params: Promise.resolve({ file }) });
    expect((await made.text()).match(/^SUMMARY:.*/gm)).toEqual(["SUMMARY:New bridge\\, kent"].map((l) => expect.stringContaining(l)));
    expect(await readBeyond()).toEqual([]);
  });
});

it("every page under a council's address is among them", () => {
  const pages = readdirSync(DIR, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith("page.tsx"));
  const routed = pages.filter((f) => !WALES_ONLY.test(join("/kent", f, ".."))).map((f) => join(DIR, f));
  expect(routed.length).toBeGreaterThan(5);
  expect(routed.filter((f) => !PAGES[f])).toEqual([]);
});
