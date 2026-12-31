/** What we have promised PlanIt: when we ask, how often, how much, and that we stop when told to. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REGISTER } from "../../data/curated/councils";
import type { JobContext } from "../lib/job";
import { areaNames, dueALook, planningPlanitJob, type PlanitState } from "./planning-planit";

const HOUR = 3_600_000;
const DAY = 86_400_000;
type Reply = { ok: true; text: string } | { ok: false; status: number; error: string };
const fake = vi.hoisted(() => ({ asked: [] as { at: number; q: URLSearchParams; records: number }[], saved: new Set<string>(), reply: null as unknown as (q: URLSearchParams) => Reply }));

vi.mock("../lib/http", () => ({
  fetchText: async (url: string) => {
    const q = new URL(url).searchParams;
    const r = fake.reply(q);
    fake.asked.push({ at: Date.now(), q, records: r.ok ? JSON.parse(r.text).records.length : 0 });
    return r;
  },
}));
vi.mock("./planning", () => ({ saveApplications: async (_: unknown, apps: { name: string }[]) => apps.forEach((a) => fake.saved.add(a.name)) }));
vi.mock("../lib/planning-ready", () => ({ PLANNING_WATCHES: [], listReady: async () => ({}) }));

/** A council that receives `perDay` applications every day, answered 300 at a time. */
const council = (perDay: number) => (q: URLSearchParams): Reply => {
  const all: string[] = [];
  for (let d = Date.parse(q.get("start_date")!); d <= Date.parse(q.get("end_date") ?? "2027-01-31"); d += DAY)
    for (let i = 0; i < perDay; i++) all.push(`${q.get("auth")}/${new Date(d).toISOString().slice(0, 10)}/${i}`);
  const page = all.slice((Number(q.get("page")) - 1) * 300, Number(q.get("page")) * 300);
  return { ok: true, text: JSON.stringify({ records: page.map((name) => ({ name, uid: name, app_state: "Undecided", start_date: name.split("/")[1] })) }) };
};
const TOO_MUCH: Reply = { ok: false, status: 400, error: "HTTP 400" };

let state: Record<string, unknown>;
let logged: string[];
const planit = () => state["planit-uk"] as PlanitState;
/** An evening's run, started at a time given in UTC, which in winter is London's. */
async function evening(at: string, args: Record<string, string | true> = {}): Promise<string> {
  vi.setSystemTime(new Date(at));
  const ctx = { args, stats: {}, log: (line: string) => void logged.push(line), warn: () => {}, count: () => {}, db: { execute: async () => [] }, getState: async (k: string) => structuredClone(state[k]), setState: async (k: string, v: unknown) => void (state[k] = structuredClone(v)) };
  const run = planningPlanitJob.run(ctx as unknown as JobContext).then(() => "finished", (e: Error) => e.message);
  await vi.advanceTimersByTimeAsync(6 * HOUR);
  return run;
}

beforeEach(() => {
  vi.useFakeTimers();
  fake.asked.length = 0;
  fake.saved.clear();
  logged = [];
  state = { "planit-uk": { day: "2026-12-23", used: 44, areas: { "glasgow-city": "Glasgow", fife: "Fife" }, read: {} } satisfies PlanitState };
});
afterEach(() => void vi.useRealTimers());

describe("an evening with PlanIt", () => {
  it("asks from 18:00 to 22:00, over a minute apart, for 4,000 records an hour at most", async () => {
    fake.reply = council(60);
    expect(await evening("2026-12-24T17:30:00Z")).toBe("finished");
    expect(fake.asked).toEqual([]);
    await evening("2026-12-24T18:01:00Z");
    expect(fake.asked.length).toBeGreaterThan(30);
    for (const [i, a] of fake.asked.entries()) {
      if (i) expect(a.at - fake.asked[i - 1].at).toBeGreaterThanOrEqual(65_000);
      expect(a.at).toBeLessThan(Date.parse("2026-12-24T22:00:00Z"));
      expect(fake.asked.filter((b) => b.at <= a.at && b.at > a.at - HOUR).reduce((n, b) => n + b.records, 0)).toBeLessThanOrEqual(4_000);
    }
  });

  it("never writes PlanIt's copy over a council's own register", async () => {
    fake.reply = council(60);
    expect(await evening("2026-12-24T18:01:00Z", { council: "fife,ashford" })).toMatch(/--compare$/);
    expect(fake.asked).toEqual([]);
  });

  it("asks 90 times a day at most, however often it is started, and carries on the next day", async () => {
    fake.reply = council(1);
    const councils = REGISTER.filter((c) => c.current && (c.nation === "Scotland" || c.nation === "Northern Ireland")).map((c) => [c.id, c.name]);
    state["planit-uk"] = { ...planit(), areas: Object.fromEntries(councils) };
    await evening("2026-12-24T18:01:00Z");
    await evening("2026-12-24T20:30:00Z");
    expect(fake.asked).toHaveLength(90);
    expect(planit()).toMatchObject({ day: "2026-12-24", used: 90 });
    await evening("2026-12-25T18:01:00Z");
    expect(fake.asked.length).toBeGreaterThan(90);
    // No question is asked twice, and every council is read.
    expect(new Set(fake.asked.map((a) => `${a.q}`.replace(/end_date=[^&]*/, ""))).size).toBe(fake.asked.length);
    expect(Object.keys(planit().read)).toHaveLength(councils.length);
  });

  it("asks for a small council's applications all at once, and a large one's two months at a time", async () => {
    fake.reply = council(1);
    state["planit-uk"] = { ...planit(), areas: { fife: "Fife", clackmannanshire: "Clackmannanshire" } };
    await evening("2026-12-24T18:01:00Z");
    const days = (area: string) => fake.asked.filter((a) => a.q.get("auth") === area).map((a) => [a.q.get("start_date"), a.q.get("end_date")]);
    expect(days("Clackmannanshire")).toEqual([["2026-06-15", "2026-12-24"]]);
    expect(days("Fife")).toEqual([["2026-06-15", "2026-07-31"], ["2026-08-01", "2026-09-30"], ["2026-10-01", "2026-11-30"], ["2026-12-01", "2026-12-24"]]);
  });

  it("asks nothing more that day once told to stop, then picks up where it left off", async () => {
    const usual = council(4);
    fake.reply = (q) => (fake.asked.length === 2 ? { ok: false, status: 429, error: "HTTP 429 Volume limits exceeded" } : usual(q));
    expect(await evening("2026-12-24T18:01:00Z")).toContain("429");
    expect(fake.asked).toHaveLength(3);
    expect(await evening("2026-12-24T20:30:00Z")).toBe("finished");
    expect(fake.asked).toHaveLength(3);
    expect(planit().failed).toEqual({});
    await evening("2026-12-25T18:01:00Z");
    // The two stretches read before the stop aren't asked for again.
    expect(fake.asked.slice(3).filter((a) => a.q.get("auth") === "Glasgow").map((a) => a.q.get("start_date"))).toEqual(["2026-10-01", "2026-12-01"]);
    expect(Object.keys(planit().read).sort()).toEqual(["fife", "glasgow-city"]);
  });

  it("counts what the council's register calls each kind, beside PlanIt's type and the group we put it in", async () => {
    const one = (i: number, application_type: string, app_type: string) => ({ name: `C/${i}`, uid: `26/${i}/XX`, app_type, description: "Single storey rear extension", app_state: "Permitted", start_date: "2026-07-01", other_fields: { application_type } });
    const records = Array.from({ length: 23 }, (_, i) => (i < 12 ? one(i, "Certificate of Lawfulness", "Full") : i < 22 ? one(i, "Householder", "Full") : one(i, "Listed Building Consent", "Heritage")));
    fake.reply = () => ({ ok: true, text: JSON.stringify({ records }) });
    state["planit-uk"] = { ...planit(), areas: { clackmannanshire: "Clackmannanshire" } };
    await evening("2026-12-24T18:01:00Z", { council: "clackmannanshire" });
    expect(logged.filter((l) => l.startsWith("KIND"))).toEqual([
      "KIND clackmannanshire (register | PlanIt | guide) Certificate of Lawfulness | Full | certificate: 12; Householder | Full | extension: 10; 1 wordings seen fewer than 10 times each: 1",
    ]);
  });

  it("halves a question that is too much for PlanIt, and misses no day", async () => {
    const usual = council(1);
    fake.reply = (q) => (Date.parse(q.get("end_date")!) - Date.parse(q.get("start_date")!) > 20 * DAY ? TOO_MUCH : usual(q));
    await evening("2026-12-24T18:01:00Z", { council: "fife" });
    expect([...fake.saved].map((x) => x.split("/")[1]).sort()).toEqual(Array.from({ length: 193 }, (_, i) => new Date(Date.parse("2026-06-15") + i * DAY).toISOString().slice(0, 10)));
  });

  it("asks a council in the guide what has changed, and reads it right through where that is too much", async () => {
    const usual = council(2);
    fake.reply = (q) => (q.has("changed_start") && q.get("auth") === "Fife" ? TOO_MUCH : usual(q));
    state["planning-guide-more"] = { fife: { read: "2026-12-01" }, "glasgow-city": { read: "2026-12-02" } };
    state["planit-uk"] = { ...planit(), read: { fife: "2026-12-01T18:30:00Z", "glasgow-city": "2026-12-02T18:30:00Z" }, checked: { fife: [1, 1], "glasgow-city": [1, 1] } };
    await evening("2026-12-24T18:01:00Z");
    expect(fake.asked.map((a) => [a.q.get("auth"), a.q.get("changed_start")])).toEqual([["Fife", "2026-11-30"], ...Array(4).fill(["Fife", null]), ["Glasgow", "2026-12-01"], ["Glasgow", "2026-12-01"]]);
    // It stays in the guide meanwhile, and nothing more is due the next day.
    expect(planit().read.fife.slice(0, 10)).toBe("2026-12-24");
    fake.asked.length = 0;
    await evening("2026-12-25T18:01:00Z");
    expect(fake.asked).toEqual([]);
  });

  describe("looking again at what it still calls undecided", () => {
    /** Four older applications, two of them gone back to on 20 December and two not since August. */
    const four = (q: URLSearchParams): Reply => ({
      ok: true,
      text: JSON.stringify({ records: [1, 2, 3, 4].map((i) => ({ name: `${q.get("auth")}/${i}`, uid: `${i}`, app_state: "Undecided", start_date: "2026-07-01", last_scraped: i > 2 ? "2026-12-20T03:00:00Z" : "2026-08-01T03:00:00Z" })) }),
    });
    const asked = () => fake.asked.map((a) => [a.q.get("auth"), a.q.get("app_state"), a.q.get("end_date")]);
    beforeEach(() => {
      state["planning-guide-more"] = { fife: { read: "2026-12-20" }, conwy: { read: "2026-12-24" } };
      state["planning-wales"] = { bridgend: "2026-12-24T14:00:00Z", conwy: "2026-12-24T14:00:00Z" };
      state["planit-uk"] = { ...planit(), areas: { fife: "Fife", bridgend: "Bridgend", conwy: "Conwy" }, read: { fife: "2026-12-20T18:30:00Z" }, checked: { fife: [1, 1] } };
    });

    it("asks once a month about each council we show or could show, Wales's too, and saves no application", async () => {
      fake.reply = four;
      await evening("2026-12-24T18:01:00Z");
      expect(asked()).toEqual([["Conwy", "Undecided", "2026-08-06"], ["Bridgend", "Undecided", "2026-08-06"]]);
      expect(planit().checked).toEqual({ fife: [1, 1], bridgend: [2, 4], conwy: [2, 4] });
      expect(fake.saved.size).toBe(0);
      fake.asked.length = 0;
      await evening("2026-12-25T18:01:00Z");
      expect(fake.asked).toEqual([]);
      expect(dueALook(["fife", "bridgend", "conwy"], planit(), "2027-01-18")).toEqual([]);
      expect(dueALook(["fife", "bridgend", "conwy"], planit(), "2027-01-19")).toEqual(["fife"]);
      expect(dueALook(["fife", "bridgend", "conwy"], planit(), "2027-01-23")).toEqual(["fife", "bridgend", "conwy"]);
    });

    it("waits a month before asking again where the question failed, but not where the evening ran out", async () => {
      fake.reply = (q) => (q.get("auth") === "Conwy" ? TOO_MUCH : four(q));
      await evening("2026-12-24T18:01:00Z", { areas: true, budget: "1" });
      expect(fake.asked).toHaveLength(1);
      expect(planit().looked).toEqual({});
      await evening("2026-12-25T18:01:00Z");
      expect(asked().slice(1).map(([area]) => area)).toEqual(["Conwy", "Bridgend"]);
      expect(planit().checked).toEqual({ fife: [1, 1], bridgend: [2, 4] });
      await evening("2026-12-26T18:01:00Z");
      expect(fake.asked).toHaveLength(3);
    });

    it("takes five councils an evening, those longest without a look first", () => {
      const ids = ["a", "b", "c", "d", "e", "f", "g"];
      const areas = Object.fromEntries(ids.map((id) => [id, id.toUpperCase()]));
      expect(dueALook([...ids, "a", "unknown to PlanIt"], { areas, read: {}, looked: { a: "2026-12-01T18:00:00Z", b: "2026-11-01T18:00:00Z" } }, "2027-01-10")).toEqual(["c", "d", "e", "f", "g"]);
      expect(dueALook(["a", "b"], { areas, read: {}, looked: { a: "2026-12-01T18:00:00Z", b: "2026-11-01T18:00:00Z" } }, "2027-01-10")).toEqual(["b", "a"]);
    });
  });
});

describe("PlanIt's names for the councils", () => {
  const area = (area_id: number, area_name: string, long_name: string | null, area_type: string) => ({ area_id, area_name, long_name, area_type });

  it("tells a council from the national park of the same name, and knows the Western Isles", () => {
    const { names, spare, twice } = areaNames([
      area(1, "New Forest (Park)", "New Forest National Park Authority", "National Park"),
      area(2, "New Forest (District)", "New Forest District Council", "Non Metropolitan District"),
      area(3, "Northumberland", "Northumberland County Council", "Unitary Authority"),
      area(4, "Northumberland (Park)", null, "National Park"),
      area(5, "Western Isles", null, "Scottish Council"),
      area(6, "Exmoor", "Exmoor National Park", "National Park"),
    ]);
    expect(names).toEqual({ "new-forest": "New Forest (District)", northumberland: "Northumberland", "eilean-siar": "Western Isles" });
    expect(spare).toEqual(["New Forest (Park)", "Northumberland (Park)", "Exmoor"]);
    expect(twice).toEqual([]);
  });

  it("finds Wales's councils and parks by PlanIt's own numbers", () => {
    const { names, spare } = areaNames([area(408, "Neath", "Neath & Port Talbot County Borough Council", "Welsh Principal Area"), area(422, "Snowdonia", "Snowdonia National Park", "National Park"), area(409, "Bridgend", "Bridgend County Borough Council", "Welsh Principal Area")]);
    expect(names).toEqual({ "neath-port-talbot": "Neath", eryri: "Snowdonia", bridgend: "Bridgend" });
    expect(spare).toEqual([]);
  });

  it("leaves out a council that two areas fit, and says which", () => {
    const { names, twice } = areaNames([area(1, "Fife", "Fife Council", "Scottish Council"), area(2, "Fife (old)", null, "Scottish Council")]);
    expect(names).toEqual({});
    expect(twice).toEqual(["Fife", "Fife (old)"]);
  });
});
