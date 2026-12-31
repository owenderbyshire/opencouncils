import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { councilConfig } from "../../data/curated/councils";
import * as schema from "../../src/db/schema";
import type { PlacesRead } from "../lib/committee-places";
import type { Job, JobContext } from "../lib/job";
import { nights } from "../lib/nights.fixture";
import { itsTurn } from "../lib/turns";
import { addDays } from "../lib/util";
import { committeesJob } from "./committees";
import { councillorsJob } from "./councillors";
import { executivePostsJob } from "./executive-posts";
import { meetingsJob } from "./meetings";

interface MadeUpSite {
  /** Each councillor, and the committees they sit on. */
  people?: Array<{ id: number; on: number[]; party?: string; post?: string }>;
  committees: Record<number, string>;
  inWelsh?: Record<number, string>;
  /** A committee's one meeting. */
  meetings?: Record<number, { id: number; date: string }>;
  posts?: Record<number, { title: string; holder: number }>;
}

/** Councils' sites, by host, and every page they were asked for. Nobody's site is asked. */
const web = vi.hoisted(() => ({ sites: {} as Record<string, MadeUpSite>, broken: new Set<string>(), asked: [] as string[] }));
vi.mock("../lib/robots", () => ({ permission: async () => "allowed" }));
vi.mock("../lib/http", () => ({
  fetchText: async (url: string) => {
    const { hostname, pathname, searchParams } = new URL(url);
    const site = web.sites[hostname];
    if (!site) return { ok: false, status: 503, url, error: "HTTP 503" };
    const op = pathname.split("/").at(-1)!.replace(".aspx", "");
    const id = Number(["lUserId", "lCommitteeId", "ID"].map((k) => searchParams.get(k)).find(Boolean) ?? 0);
    const page = id ? `${op} ${id}` : op;
    web.asked.push(page);
    if (web.broken.has(page)) return { ok: false, status: 503, url, error: "HTTP 503" };
    const list = (held: Record<number, string>) => Object.entries(held).map(([n, title]) => `<committee><committeeid>${n}</committeeid><committeetitle>${title}</committeetitle></committee>`);
    const meeting = site.meetings?.[id];
    const post = site.posts?.[id];
    const pages: Record<string, () => string> = {
      GetCouncillorsByWard: () =>
        `<councillorsbyward><wards><ward><wardtitle>Exampleton</wardtitle><councillors>${(site.people ?? [])
          .map((p) => `<councillor><councillorid>${p.id}</councillorid><fullusername>Councillor Example Person${p.id}</fullusername><politicalpartytitle>${p.party ?? "Labour"}</politicalpartytitle><keyposts>${p.post ?? ""}</keyposts></councillor>`)
          .join("")}</councillors></ward></wards></councillorsbyward>`,
      GetCommittees: () => `<committees>${list(site.committees).join("")}</committees>`,
      GetCommitteesByUser: () => `<committees>${list(Object.fromEntries((site.people?.find((p) => p.id === id)?.on ?? []).map((n) => [n, site.committees[n]]))).join("")}</committees>`,
      GetMeetings: () =>
        `<getmeetings><committee><committeeid>${id}</committeeid><committeetitle>${site.committees[id]}</committeetitle><committeemeetings>${
          meeting ? `<meeting><meetingid>${meeting.id}</meetingid><meetingdate>${meeting.date.split("-").reverse().join("/")}</meetingdate><meetingtime>10:00</meetingtime><meetingstatus>Confirmed</meetingstatus></meeting>` : ""
        }</committeemeetings></committee></getmeetings>`,
      mgListCommittees: () => Object.entries(site.inWelsh ?? {}).map(([n, name]) => `<a href="mgCommitteeDetails.aspx?ID=${n}">${name}</a>`).join(""),
      mgListExecPosts: () => `<div class="mgContent">${Object.entries(site.posts ?? {}).map(([n, p]) => `<a href="mgExecPostDetails.aspx?ID=${n}">${p.title}</a>`).join("")}</div>`,
      mgExecPostDetails: () => `<div class="mgContent"><h2 class="mgSubTitleTxt">${post?.title}</h2><ul class="mgBulletList"><li><a href="mgUserInfo.aspx?UID=${post?.holder}">Example Person${post?.holder}</a></li></ul></div>`,
    };
    const text = pages[op]?.();
    return text === undefined ? { ok: false, status: 404, url, error: "HTTP 404" } : { ok: true, status: 200, url, text };
  },
}));
// The nightly run works on a few councils here: one with a site of its own, two that share one, and one in Wales.
vi.mock("../../data/curated/councils", async (original) => {
  const all = await original<typeof import("../../data/curated/councils")>();
  const few = <T extends { id: string }>(list: T[]) => list.filter((c) => ["bolton", "adur", "worthing", "cardiff"].includes(c.id));
  return { ...all, ACTIVE_COUNCILS: few(all.ACTIVE_COUNCILS), RECORD_COUNCILS: few(all.RECORD_COUNCILS) };
});

const base = (council: string) => councilConfig(council)!.moderngovBase!;
const host = (council: string) => new URL(base(council)).hostname;
/** The first night from a given one that is the council's turn, and the nights after it. */
const turnOf = (council: string) => [0, 1, 2].map((n) => addDays("2027-03-10", n)).find((day) => itsTurn(base(council), day))!;

// Runs where a test database is given (TEST_DATABASE_URL), as in the checks on GitHub. Made-up councillors and meetings throughout.
describe.skipIf(!process.env.TEST_DATABASE_URL)("what a night asks a council's site for", () => {
  const { db, state, clear, changedBy } = nights("by_turns_test");
  const night = async (day: string, jobs: Job[], args: JobContext["args"] = {}): Promise<string[]> => {
    vi.setSystemTime(new Date(`${day}T14:00:00Z`));
    web.asked = [];
    for (const job of jobs) await changedBy(job, args);
    return [...web.asked].sort();
  };
  const pages = (asked: string[], op: string) => asked.filter((p) => p.split(" ")[0] === op);
  const everyone = (...ids: number[]) => ids.map((id) => `GetCommitteesByUser ${id}`);
  const readOn = (council: string) => (state.get(`committee-places:${council}`) as PlacesRead | undefined)?.day;
  /** Who sits where, as held: "1 on 10". */
  const held = async (council: string) =>
    (await db().select().from(schema.committeeMembers))
      .filter((m) => m.councilId === council)
      .map((m) => `${m.councillorId} on ${m.committeeId}`)
      .sort();
  const councillors = async (council: string) => (await db().select().from(schema.councillors)).filter((c) => c.councilId === council && c.current);
  const serving = async (council: string) => (await councillors(council)).map((c) => c.id).sort();
  /** The days its councillors were last seen on its list. */
  const listed = async (council: string) => [...new Set((await councillors(council)).map((c) => c.updatedAt.toISOString().slice(0, 10)))];

  beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"] }));
  afterAll(() => void vi.useRealTimers());
  beforeEach(async () => {
    Object.assign(web, { sites: {}, broken: new Set(), asked: [] });
    await clear();
    await db().execute(sql`truncate councillors, wards, committee_members, executive_posts, source_reads`);
  });

  describe("who sits on which committee", () => {
    const turn = turnOf("bolton");
    const jobs = [committeesJob, councillorsJob];
    let site: MadeUpSite & Required<Pick<MadeUpSite, "people">>;
    beforeEach(() => {
      site = {
        committees: { 10: "Cabinet", 11: "Planning Committee" },
        people: [1, 2, 3, 4, 5].map((id) => ({ id, on: [10] })),
      };
      web.sites[host("bolton")] = site;
    });

    it("asks about everyone on the first night and then one night in three, and for the list of councillors every night", async () => {
      const asked: number[] = [];
      for (let n = 1; n <= 7; n++) {
        const tonight = await night(addDays(turn, n), jobs);
        expect(pages(tonight, "GetCouncillorsByWard")).toHaveLength(1);
        asked.push(pages(tonight, "GetCommitteesByUser").length);
      }
      expect(asked).toEqual([5, 0, 5, 0, 0, 5, 0]);
      expect(readOn("bolton")).toBe(addDays(turn, 6));
      expect(await held("bolton")).toEqual([1, 2, 3, 4, 5].map((id) => `${id} on 10`));
      expect(await listed("bolton")).toEqual([addDays(turn, 7)]);
    });

    it.each<[string, (s: typeof site) => void, number]>([
      ["somebody joins", (s) => void s.people.push({ id: 6, on: [11] }), 6],
      ["somebody leaves", (s) => void s.people.pop(), 4],
      ["somebody takes a post", (s) => void (s.people[0].post = "Leader of the Council"), 5],
      ["somebody changes party", (s) => void (s.people[0].party = "Independent"), 5],
      ["a committee is set up", (s) => void (s.committees[12] = "Example Working Group"), 5],
    ])("asks about everyone again on the night %s", async (_, change, about) => {
      await night(turn, jobs);
      expect(pages(await night(addDays(turn, 1), jobs), "GetCommitteesByUser")).toEqual([]);
      change(site);
      expect(pages(await night(addDays(turn, 2), jobs), "GetCommitteesByUser")).toHaveLength(about);
      expect(readOn("bolton")).toBe(addDays(turn, 2));
    });

    it("makes up a turn that was missed", async () => {
      await night(turn, jobs);
      expect(pages(await night(addDays(turn, 4), jobs), "GetCommitteesByUser")).toHaveLength(5);
    });

    it("keeps what it held of somebody whose page fails, and asks about them alone the next night", async () => {
      await night(turn, jobs);
      site.people[2].on = [11];
      web.broken.add("GetCommitteesByUser 3");
      expect(pages(await night(addDays(turn, 3), jobs), "GetCommitteesByUser")).toHaveLength(5);
      expect(await held("bolton")).toContain("3 on 10");
      web.broken.clear();
      expect(pages(await night(addDays(turn, 4), jobs), "GetCommitteesByUser")).toEqual(everyone(3));
      expect(await held("bolton")).toContain("3 on 11");
      expect(pages(await night(addDays(turn, 5), jobs), "GetCommitteesByUser")).toEqual([]);
    });

    it("doesn't take a night when most pages failed for a reading", async () => {
      await night(turn, jobs);
      for (const id of [1, 2, 3]) web.broken.add(`GetCommitteesByUser ${id}`);
      await night(addDays(turn, 3), jobs);
      expect(readOn("bolton")).toBe(turn);
      web.broken.clear();
      expect(pages(await night(addDays(turn, 4), jobs), "GetCommitteesByUser")).toHaveLength(5);
      expect(readOn("bolton")).toBe(addDays(turn, 4));
    });

    it("asks about everyone when a run by hand names the council", async () => {
      await night(turn, jobs);
      expect(pages(await night(addDays(turn, 1), jobs, { council: "bolton" }), "GetCommitteesByUser")).toHaveLength(5);
    });
  });

  describe("a site that two councils share", () => {
    const turn = turnOf("adur");
    const jobs = [committeesJob, councillorsJob];
    beforeEach(() => {
      web.sites[host("adur")] = {
        committees: { 20: "Adur Planning Committee", 21: "Worthing Planning Committee", 22: "Joint Overview and Scrutiny Committee" },
        people: [1, 2, 3, 4, 5].map((id) => ({ id, on: id <= 3 ? [20, 22] : [21, 22] })),
      };
    });

    it("is asked about each person once for the two, and each stays with their own council on the nights between", async () => {
      expect(pages(await night(turn, jobs), "GetCommitteesByUser")).toEqual(everyone(1, 2, 3, 4, 5));
      for (const n of [1, 2]) {
        expect(pages(await night(addDays(turn, n), jobs), "GetCommitteesByUser")).toEqual([]);
        expect([await serving("adur"), await serving("worthing")]).toEqual([[1, 2, 3], [4, 5]]);
        expect([await listed("adur"), await listed("worthing")]).toEqual([[addDays(turn, n)], [addDays(turn, n)]]);
      }
      expect(await held("worthing")).toEqual(["4 on 21", "4 on 22", "5 on 21", "5 on 22"]);
    });

    it("moves nobody when its list of committees can't be read, and asks again the next night", async () => {
      await night(turn, jobs);
      web.broken.add("GetCommittees");
      await night(addDays(turn, 3), jobs);
      expect([await serving("adur"), await serving("worthing")]).toEqual([[1, 2, 3], [4, 5]]);
      expect(readOn("adur")).toBe(turn);
      web.broken.clear();
      expect(pages(await night(addDays(turn, 4), jobs), "GetCommitteesByUser")).toHaveLength(5);
    });
  });

  describe("the calendars of its committees", () => {
    const day = "2027-03-10";
    const jobs = [committeesJob, meetingsJob];
    const calendars = (...ids: number[]) => ids.map((id) => `GetMeetings ${id}`);
    beforeEach(() => {
      web.sites[host("bolton")] = {
        committees: Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [n, `Example Committee ${n}`])),
        // One has a meeting to come, one met last month, and four are quiet.
        meetings: { 1: { id: 101, date: addDays(day, 10) }, 2: { id: 102, date: addDays(day, -40) } },
      };
    });

    it("asks every night for those that are meeting, and one night in three for the others", async () => {
      // The first night holds no meeting yet, so it asks for all.
      expect(pages(await night(day, jobs), "GetMeetings")).toEqual(calendars(1, 2, 3, 4, 5, 6));
      const next = [];
      for (const n of [1, 2, 3]) next.push(pages(await night(addDays(day, n), jobs), "GetMeetings"));
      for (const asked of next) expect(asked.slice(0, 2)).toEqual(calendars(1, 2));
      expect(next.flatMap((asked) => asked.slice(2)).sort()).toEqual(calendars(3, 4, 5, 6));
    });

    it("finds a quiet committee's meeting within three nights, and asks for its calendar every night from then on", async () => {
      await night(day, jobs);
      web.sites[host("bolton")].meetings![4] = { id: 104, date: addDays(day, 20) };
      for (const n of [1, 2, 3]) await night(addDays(day, n), jobs);
      expect((await db().select({ id: schema.meetings.id }).from(schema.meetings)).map((m) => m.id).sort()).toEqual([101, 102, 104]);
      for (const n of [4, 5]) expect(pages(await night(addDays(day, n), jobs), "GetMeetings")).toContain("GetMeetings 4");
    });

    it("asks for all of them when a run by hand names the council", async () => {
      await night(day, jobs);
      expect(pages(await night(addDays(day, 1), jobs, { council: "bolton" }), "GetMeetings")).toEqual(calendars(1, 2, 3, 4, 5, 6));
    });
  });

  describe("the pages of its Cabinet's posts", () => {
    const turn = turnOf("bolton");
    const jobs = [councillorsJob, executivePostsJob];
    const posts = ["mgExecPostDetails 7", "mgListExecPosts"];
    const askedFor = (asked: string[]) => asked.filter((p) => p.startsWith("mg"));
    beforeEach(() => {
      web.sites[host("bolton")] = { committees: {}, people: [1, 2].map((id) => ({ id, on: [] })), posts: { 7: { title: "Cabinet Member for Housing", holder: 1 } } };
    });

    it("are asked for one night in three, and on the night its list of councillors changes", async () => {
      expect(askedFor(await night(turn, jobs))).toEqual(posts);
      expect(askedFor(await night(addDays(turn, 1), jobs))).toEqual([]);
      web.sites[host("bolton")].people![1].post = "Cabinet Member for Housing";
      web.sites[host("bolton")].posts![7].holder = 2;
      expect(askedFor(await night(addDays(turn, 2), jobs))).toEqual(posts);
      expect((await db().select().from(schema.executivePosts)).map((p) => p.councillorId)).toEqual([2]);
      expect(askedFor(await night(addDays(turn, 3), jobs))).toEqual(posts);
      expect(askedFor(await night(addDays(turn, 4), jobs))).toEqual([]);
    });

    it("are asked for again the next night where one failed, and what was held stays", async () => {
      await night(turn, jobs);
      web.broken.add("mgExecPostDetails 7");
      expect(askedFor(await night(addDays(turn, 3), jobs))).toEqual(posts);
      expect(await db().select().from(schema.executivePosts)).toHaveLength(1);
      web.broken.clear();
      expect(askedFor(await night(addDays(turn, 4), jobs))).toEqual(posts);
      expect(askedFor(await night(addDays(turn, 5), jobs))).toEqual([]);
    });
  });

  describe("its committees' names in Welsh", () => {
    it("are asked for one night in three, and kept on the nights between", async () => {
      const turn = turnOf("cardiff");
      web.sites[host("cardiff")] = { committees: { 30: "Planning Committee" }, inWelsh: { 30: "Pwyllgor Cynllunio" } };
      const asked: number[] = [];
      for (const n of [0, 1, 2, 3]) {
        const tonight = await night(addDays(turn, n), [committeesJob]);
        expect(pages(tonight, "GetCommittees")).toHaveLength(1);
        asked.push(pages(tonight, "mgListCommittees").length);
        expect((await db().select().from(schema.committees)).map((c) => c.nameCy)).toEqual(["Pwyllgor Cynllunio"]);
      }
      expect(asked).toEqual([1, 0, 0, 1]);
    });
  });
});
