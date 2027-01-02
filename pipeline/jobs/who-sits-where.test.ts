import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { councilConfig } from "../../data/curated/councils";
import * as schema from "../../src/db/schema";
import { itsTurn, type PlacesRead } from "../lib/committee-places";
import type { JobContext } from "../lib/job";
import { nights } from "../lib/nights.fixture";
import { addDays } from "../lib/util";
import { committeesJob } from "./committees";
import { councillorsJob } from "./councillors";

interface MadeUpPerson {
  id: number;
  /** The committees they sit on, with their role on each. */
  on: Record<number, string>;
  name?: string;
  party?: string;
  post?: string;
  address?: string;
}
interface MadeUpSite {
  people: MadeUpPerson[];
  committees: Record<number, string>;
  /** Committees that its list gives as closed. */
  expired?: number[];
}

/** Councils' sites, by host, and every page they were asked for. Nobody's site is asked. */
const web = vi.hoisted(() => ({
  sites: {} as Record<string, MadeUpSite>,
  broken: new Set<string>(),
  /** What comes in place of a page, by page. */
  instead: new Map<string, Record<string, unknown>>(),
  closed: false,
  asked: [] as string[],
}));
vi.mock("../lib/http", () => ({
  fetchText: async (url: string) => {
    const { hostname, pathname, searchParams } = new URL(url);
    const site = web.sites[hostname];
    if (!site) return { ok: false, status: 503, url, error: "HTTP 503" };
    const op = pathname.split("/").at(-1)!;
    const id = Number(searchParams.get("lUserId") ?? 0);
    const page = id ? `${op} ${id}` : op;
    web.asked.push(page);
    if (web.broken.has(page)) return { ok: false, status: 503, url, error: "HTTP 503" };
    if (web.instead.has(page)) return { url, ...web.instead.get(page) };
    const committee = (n: string, role?: string) =>
      `<committee><committeeid>${n}</committeeid><committeetitle>${site.committees[Number(n)] ?? "Example Outside Body"}</committeetitle><committeeexpired>${site.expired?.includes(Number(n)) ? "True" : "False"}</committeeexpired>${role ? `<userrole>${role}</userrole>` : ""}</committee>`;
    const list = (each: string[]) => `<?xml version="1.0" encoding="utf-8"?><committees><committeescount> ${each.length}</committeescount>${each.join("")}</committees>`;
    const pages: Record<string, () => string> = {
      GetCouncillorsByWard: () =>
        `<councillorsbyward><wards><ward><wardtitle>Exampleton</wardtitle><councillors>${site.people
          .map((p) => `<councillor><councillorid>${p.id}</councillorid><fullusername>${p.name ?? `Councillor Example Person${p.id}`}</fullusername><politicalpartytitle>${p.party ?? "Labour"}</politicalpartytitle><keyposts>${p.post ?? ""}</keyposts>${p.address ? `<workaddress><line1>${p.address}</line1></workaddress>` : ""}</councillor>`)
          .join("")}</councillors></ward></wards></councillorsbyward>`,
      GetCommittees: () => list(Object.keys(site.committees).map((n) => committee(n))),
      GetCommitteesByUser: () => list(Object.entries(site.people.find((p) => p.id === id)?.on ?? {}).map(([n, role]) => committee(n, role))),
    };
    // What a site says while it is closed for maintenance, as if all were well.
    if (web.closed && op === "GetCommitteesByUser") return { ok: true, status: 200, url, text: "<!DOCTYPE html><html><body><h1>Down for maintenance</h1></body></html>" };
    const text = pages[op]?.();
    return text === undefined ? { ok: false, status: 404, url, error: "HTTP 404" } : { ok: true, status: 200, url, text };
  },
}));
// The nightly run works on a few councils here: one with a site of its own and two that share one.
vi.mock("../../data/curated/councils", async (original) => {
  const all = await original<typeof import("../../data/curated/councils")>();
  return { ...all, ACTIVE_COUNCILS: all.ACTIVE_COUNCILS.filter((c) => ["bolton", "adur", "worthing"].includes(c.id)) };
});

const host = (council: string) => new URL(councilConfig(council)!.moderngovBase!).hostname;
/** One of a council's turns. The two nights after it aren't. */
const turnOf = (council: string) => [0, 1, 2].map((n) => addDays("2027-03-10", n)).find((day) => itsTurn(council, day))!;

const CABINET = 10;
const PLANNING = 11;
const LICENSING = 12;

// Runs where a test database is given (TEST_DATABASE_URL), as in the checks on GitHub. Made-up councillors throughout.
describe.skipIf(!process.env.TEST_DATABASE_URL)("who sits on which committee, night after night", () => {
  const { db, state, said, clear, changedBy } = nights("who_sits_where_test");
  /** Everyone asked about on a night, in order. */
  const night = async (day: string, args: JobContext["args"] = {}): Promise<number[]> => {
    vi.setSystemTime(new Date(`${day}T14:00:00Z`));
    web.asked = [];
    for (const job of [committeesJob, councillorsJob]) await changedBy(job, args);
    expect(web.asked).toContain("GetCouncillorsByWard");
    return web.asked.flatMap((p) => (p.startsWith("GetCommitteesByUser ") ? [Number(p.split(" ")[1])] : [])).sort((a, b) => a - b);
  };
  /** Who sits where, as held: "1 Leader on 10". */
  const held = async (council = "bolton") =>
    (await db().select().from(schema.committeeMembers))
      .filter((m) => m.councilId === council)
      .map((m) => `${m.councillorId} ${m.roleRaw} on ${m.committeeId}`)
      .sort();
  const kept = (council = "bolton") => state.get(`committee-places:${council}`) as PlacesRead | undefined;

  beforeAll(() => void vi.useFakeTimers({ toFake: ["Date"] }));
  afterAll(() => void vi.useRealTimers());
  beforeEach(async () => {
    Object.assign(web, { sites: {}, broken: new Set(), instead: new Map(), closed: false, asked: [] });
    await clear();
    await db().execute(sql`truncate councillors, wards, committee_members, executive_posts`);
  });

  describe("whose seat each one is", () => {
    const READ = new Date("2027-03-01T13:10:00Z");
    const row = (councilId: string, id: number, partyLabel: string | null, partyId: string | null, more: object = {}) => ({ councilId, id, name: `Councillor Example Person${id}`, partyLabel, partyId, updatedAt: READ, ...more });
    const now = async () =>
      (await db().select().from(schema.councillors))
        .map((c) => `${c.councilId} ${c.id} ${c.partyLabel}: ${c.partyId}${c.updatedAt.getTime() === READ.getTime() ? "" : ", read today"}`)
        .sort();

    it("goes by the council's own label on a night when its site doesn't answer, and keeps the day it was read", async () => {
      web.sites[host("bolton")] = { committees: { [CABINET]: "Cabinet" }, people: [{ id: 1, on: {} }] };
      web.broken.add("GetCouncillorsByWard");
      await db()
        .insert(schema.councillors)
        .values([
          // As an earlier rule read them: a party for a group that only has a word of its name, and none for a party.
          row("bolton", 1, "Alliance of Independent Councillors", "alliance"),
          row("bolton", 2, "Green and Independent Alliance", "green", { current: false }),
          row("bolton", 3, "Green Party", null),
          row("bolton", 4, "Labour", "lab"),
          row("bolton", 5, null, null),
          // Another system's council, which this job asks nothing of.
          row("vale-of-glamorgan", 1, "Liberal Democrats & Independents", "ld"),
        ]);
      await night("2027-03-10");
      expect(await now()).toEqual([
        "bolton 1 Alliance of Independent Councillors: null",
        "bolton 2 Green and Independent Alliance: null",
        "bolton 3 Green Party: green",
        "bolton 4 Labour: lab",
        "bolton 5 null: null",
        "vale-of-glamorgan 1 Liberal Democrats & Independents: null",
      ]);
    });

    it("is read again at the councils a run names, and no others", async () => {
      for (const c of ["bolton", "adur", "worthing"]) web.sites[host(c)] = { committees: { [CABINET]: "Cabinet" }, people: [{ id: 1, on: {} }] };
      web.broken.add("GetCouncillorsByWard");
      await db()
        .insert(schema.councillors)
        .values([row("bolton", 1, "Independent Conservative", "con"), row("worthing", 1, "Green and Independent Alliance", "green")]);
      await night("2027-03-10", { council: "worthing" });
      expect(await now()).toEqual(["bolton 1 Independent Conservative: con", "worthing 1 Green and Independent Alliance: null"]);
    });
  });

  describe("at a council with a site of its own", () => {
    const turn = turnOf("bolton");
    const after = (n: number) => addDays(turn, n);
    let site: MadeUpSite;
    const who = (id: number) => site.people.find((p) => p.id === id)!;
    const EVERYONE = [1, 2, 3, 4, 5, 6];
    /** The leader, another member of the Cabinet and the chair of planning. The other three hold no post. */
    const IN_POST = [1, 2, 3];
    beforeEach(() => {
      site = {
        committees: { [CABINET]: "Cabinet", [PLANNING]: "Planning Committee", [LICENSING]: "Licensing Committee" },
        people: [
          { id: 1, on: { [CABINET]: "Leader" } },
          { id: 2, on: { [CABINET]: "Member" } },
          { id: 3, on: { [PLANNING]: "Chair" } },
          { id: 4, on: { [PLANNING]: "Member" } },
          { id: 5, on: { [PLANNING]: "Member" } },
          // An outside body, which isn't on the council's list of committees.
          { id: 6, on: { 99: "Member" } },
        ],
      };
      web.sites[host("bolton")] = site;
    });
    /** Two nights, the second of them the council's turn, after which nothing is left to ask about again. */
    const settle = async () => {
      await night(after(-1));
      await night(turn);
      expect(kept()).toMatchObject({ day: turn, again: false, unread: [] });
    };

    it("asks about everyone on the first two nights and then one in three, and in between about those who hold a post", async () => {
      // Another council numbers its own people and committees from 1 as well.
      await db().insert(schema.committeeMembers).values({ councilId: "leeds", committeeId: CABINET, councillorId: 1, role: "member", roleRaw: "Member" });
      const asked: number[][] = [];
      for (let n = 1; n <= 7; n++) asked.push(await night(after(n)));
      expect(asked).toEqual([EVERYONE, EVERYONE, EVERYONE, IN_POST, IN_POST, EVERYONE, IN_POST]);
      expect(await held()).toEqual(["1 Leader on 10", "2 Member on 10", "3 Chair on 11", "4 Member on 11", "5 Member on 11"]);
      expect(await held("leeds")).toEqual(["1 Member on 10"]);
      expect(kept()).toMatchObject({ day: after(6), again: false, unread: [] });
    });

    it.each<[string, () => void]>([
      ["somebody joins the council", () => void site.people.push({ id: 7, on: { [PLANNING]: "Member" } })],
      ["somebody leaves it", () => void site.people.pop()],
      ["its list gives somebody a post", () => void (who(4).post = "Leader of the Council")],
      ["its list gives the post beside the name", () => void (who(4).name = "Councillor Example Person4 (Leader)")],
      ["somebody changes party", () => void (who(4).party = "Independent")],
      ["a committee is set up", () => void (site.committees[13] = "Example Working Group")],
      ["a committee is closed", () => void (site.expired = [LICENSING])],
    ])("asks about everyone that night and the next when %s", async (_, change) => {
      await settle();
      change();
      const all = site.people.map((p) => p.id);
      expect(await night(after(1))).toEqual(all);
      expect(await night(after(2))).toEqual(all);
      expect(kept()?.again).toBe(false);
    });

    it("finds a post's new holder on the night its old one is seen to have left it", async () => {
      await settle();
      who(3).on = { [PLANNING]: "Member" };
      who(5).on = { [PLANNING]: "Chair" };
      who(2).on = {};
      who(6).on = { [CABINET]: "Member" };
      expect(await night(after(1))).toEqual(EVERYONE);
      expect(await held()).toEqual(["1 Leader on 10", "3 Member on 11", "4 Member on 11", "5 Chair on 11", "6 Member on 10"]);
    });

    it("asks about whoever the council's pages of Cabinet posts name, the night after they do", async () => {
      await settle();
      // Nobody leaves the Cabinet, so nothing says tonight that somebody has joined it.
      who(6).on = { [CABINET]: "Leader" };
      expect(await night(after(1))).toEqual(IN_POST);
      await db().insert(schema.executivePosts).values({ councilId: "bolton", postId: 900, councillorId: 6, title: "Leader of the Council", url: "https://example.org/post" });
      expect(await night(after(2))).toEqual(EVERYONE);
      expect(await held()).toContain("6 Leader on 10");
    });

    it("never shows two leaders, and finds the new one the night after when the council names them a day later", async () => {
      await settle();
      who(1).on = {};
      expect(await night(after(1))).toEqual(EVERYONE);
      expect(await held()).not.toContain("1 Leader on 10");
      who(6).on = { [CABINET]: "Leader" };
      expect(await night(after(2))).toEqual(EVERYONE);
      expect(await held()).toEqual(["2 Member on 10", "3 Chair on 11", "4 Member on 11", "5 Member on 11", "6 Leader on 10"]);
    });

    it("takes up an ordinary member's move within three nights, whole", async () => {
      await settle();
      who(4).on = { [LICENSING]: "Member" };
      who(6).on = { [PLANNING]: "Member" };
      for (const n of [1, 2]) {
        expect(await night(after(n))).toEqual(IN_POST);
        expect(await held()).toEqual(expect.arrayContaining(["4 Member on 11"]));
      }
      expect(await night(after(3))).toEqual(EVERYONE);
      expect(await held()).toEqual(["1 Leader on 10", "2 Member on 10", "3 Chair on 11", "4 Member on 12", "5 Member on 11", "6 Member on 11"]);
      expect(await night(after(4))).toEqual(EVERYONE);
      expect(await night(after(5))).toEqual(IN_POST);
    });

    it("keeps what it held of somebody whose page fails, and asks about them again the next night", async () => {
      await settle();
      web.broken.add("GetCommitteesByUser 4");
      expect(await night(after(3))).toEqual(EVERYONE);
      expect(await held()).toContain("4 Member on 11");
      expect(kept()).toMatchObject({ day: after(3), unread: [4] });
      expect(said).toContain("bolton: 1 of the 6 councillors asked about could not be read: 0 refused, 0 some other page, 1 a fault or no answer");
      expect(await night(after(4))).toEqual([...IN_POST, 4]);
      expect(said).toContain(`bolton: 1 of the ${IN_POST.length + 1} councillors asked about could not be read: 0 refused, 0 some other page, 1 a fault or no answer`);
      expect(kept()).toMatchObject({ day: after(3), unread: [4] });
      web.broken.clear();
      expect(await night(after(5))).toEqual([...IN_POST, 4]);
      expect(kept()?.unread).toEqual([]);
    });

    it("asks about everyone when somebody whose page had failed turns out to have moved", async () => {
      await settle();
      who(4).on = { [LICENSING]: "Member" };
      web.broken.add("GetCommitteesByUser 4");
      await night(after(3));
      // Nobody else has moved, so only that page says so the next night.
      expect(kept()).toMatchObject({ again: false, unread: [4] });
      web.broken.clear();
      // Another page that fails that night is asked for once, not again with everyone's.
      web.broken.add("GetCommitteesByUser 1");
      expect(await night(after(4))).toEqual(EVERYONE);
      expect(await held()).toEqual(["1 Leader on 10", "2 Member on 10", "3 Chair on 11", "4 Member on 12", "5 Member on 11"]);
    });

    it("takes nobody's places away when the site answers with a page of its own, and asks again the next night", async () => {
      await settle();
      const as = await held();
      for (const n of [1, 3]) {
        web.closed = true;
        const asked = await night(after(n));
        expect(await held()).toEqual(as);
        expect(said).toContain(`bolton: ${asked.length} of the ${asked.length} councillors asked about could not be read: 0 refused, ${asked.length} some other page, 0 a fault or no answer`);
        web.closed = false;
        const next = await night(after(n + 1));
        expect(next).toEqual(n === 1 ? IN_POST : EVERYONE);
        expect(await held()).toEqual(as);
        expect(kept()?.unread).toEqual([]);
        expect(said.join()).not.toContain("could not be read");
      }
    });

    it("says in its log that the site turned it away, by its firewall, its robots file or a bot check", async () => {
      await settle();
      const as = await held();
      web.instead.set("GetCommitteesByUser 3", { ok: false, status: 405, error: "HTTP 405: Human Verification" });
      web.instead.set("GetCommitteesByUser 4", { ok: false, status: 403, error: "HTTP 403: Attention Required! Sorry, you have been blocked" });
      web.instead.set("GetCommitteesByUser 5", { ok: false, status: null, error: "closed by the robots.txt of example.org", closed: true });
      web.instead.set("GetCommitteesByUser 6", { ok: true, status: 200, text: "<!DOCTYPE html><html><head><title>Just a moment...</title></head></html>" });
      await night(after(3));
      expect(said).toContain("bolton: 4 of the 6 councillors asked about could not be read: 4 refused, 0 some other page, 0 a fault or no answer");
      expect(await held()).toEqual(as);
      expect(kept()?.unread).toEqual([3, 4, 5, 6]);
    });

    it("makes up a turn that was missed", async () => {
      await settle();
      expect(await night(after(4))).toEqual(EVERYONE);
      expect(kept()?.day).toBe(after(4));
    });

    it("asks about everyone in a run by hand that names the council", async () => {
      await settle();
      expect(await night(after(1), { council: "bolton" })).toEqual(EVERYONE);
    });

    it("notes nothing of a night when its list is refused", async () => {
      site.people = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, on: { [i ? PLANNING : CABINET]: "Member" } }));
      await settle();
      const as = structuredClone(kept());
      const all = site.people;
      site.people = all.slice(0, 5);
      expect(await night(after(1))).toEqual([]);
      expect(kept()).toEqual(as);
      site.people = all;
      expect(await night(after(2))).toEqual([1]);
      expect(await held()).toHaveLength(12);
    });
  });

  describe("at two councils that share a site", () => {
    const turn = turnOf("adur");
    const twice = [1, 2, 3, 4, 5].flatMap((id) => [id, id]);
    let site: MadeUpSite;
    beforeEach(() => {
      site = {
        committees: { 20: "Adur Planning Committee", 21: "Worthing Planning Committee", 22: "Joint Overview and Scrutiny Committee" },
        people: [1, 2, 3, 4, 5].map((id) => ({ id, on: { [id <= 3 ? 20 : 21]: "Member", 22: "Member" }, address: id <= 3 ? "Adur District Council" : "Worthing Borough Council" })),
      };
      web.sites[host("adur")] = site;
    });
    const both = (ids: number[], own: number) => ids.flatMap((id) => [`${id} Member on ${own}`, `${id} Member on 22`]);

    it("asks about everyone every night, once for each council, because that says whose councillor each is", async () => {
      for (const n of [0, 1]) {
        expect(await night(addDays(turn, n))).toEqual(twice);
        expect([await held("adur"), await held("worthing")]).toEqual([both([1, 2, 3], 20), both([4, 5], 21)]);
      }
      // So an ordinary member's move shows the same night, on a night that isn't Adur's turn too.
      site.people[0].on = { 20: "Substitute" };
      expect(await night(addDays(turn, 2))).toEqual(twice);
      expect(await held("adur")).toEqual(["1 Substitute on 20", ...both([2, 3], 20)]);
    });

    it("takes nobody's places away when the site answers with a page of its own", async () => {
      await night(turn);
      web.closed = true;
      await night(addDays(turn, 1));
      expect([await held("adur"), await held("worthing")]).toEqual([both([1, 2, 3], 20), both([4, 5], 21)]);
    });
  });
});
