import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { byElectionRows, byElectionsByWard } from "../../src/lib/ward-by-elections";
import { byElectionParts, notTheExport, parseByElectionsCsv, parseResultsCsv, refusedBy, withRefusal, type WardResult } from "../sources/dc-results";
import { laterBallots } from "../sources/every-election";
import type { JobContext } from "../lib/job";
import { daysToRead, reasonToWait, stillToCome, unread, wardByElectionsJob } from "./ward-by-elections";

/** What the source lists for a year, and its export of results for a day. */
const source = vi.hoisted(() => ({ listed: {} as Record<string, string[]>, results: "" }));
vi.mock("../lib/http", async (original) => ({
  ...(await original<typeof import("../lib/http")>()),
  fetchText: async (url: string) => {
    const year = /elections\/\?election_id_regex=.*?(20\d\d)/.exec(url)?.[1];
    const results = (source.listed[year ?? ""] ?? []).map((id) => ({ election_id: id, poll_open_date: id.slice(-10), cancelled: false, deleted: false }));
    return { ok: true, status: 200, url, text: year ? JSON.stringify({ next: null, results }) : source.results };
  },
}));

const sample = readFileSync(new URL("../fixtures/dc-results/by-elections-2026-12-10-sample.csv", import.meta.url), "utf8");

describe("ward by-elections", () => {
  it("reads by-election ballots only", () => {
    expect(byElectionParts("local.bolton.westhoughton-south.by.2026-12-10")).toEqual({ council: "bolton", ward: "westhoughton-south" });
    expect(byElectionParts("local.cardiff.adamsdown.2022-05-05")).toBeNull();
    expect(parseResultsCsv(sample).size).toBe(0);
  });

  it("keeps votes and winners as published, and a missing count as missing", () => {
    const read = parseByElectionsCsv(sample);
    expect(read.get("bolton")!.get("westhoughton-south")!.candidates[0]).toMatchObject({ party: "Liberal Democrats", votes: 1189, elected: true });
    expect(read.get("dacorum")!.get("tring-central")!.turnout).toBe(27.2);
    const stv = read.get("dumfries-and-galloway")!.get("annandale-east-and-eskdale")!;
    expect(stv.candidates.filter((c) => c.elected).map((c) => c.party)).toEqual(["Conservative and Unionist Party"]);
    expect(stv.candidates.every((c) => c.votes === null)).toBe(true);
  });

  it("leaves out a by-election with no winner recorded yet", () => {
    expect(parseByElectionsCsv(sample.replace(/,1189,t,/, ",,,")).has("bolton")).toBe(false);
  });

  it("lists polling days, with votes that were put off, and without cancelled or deleted ballots", () => {
    const e = (election_id: string, more = {}) => ({ election_id, poll_open_date: election_id.slice(-10), cancelled: false, deleted: false, ...more });
    const days = laterBallots([
      e("local.a.b.by.2026-10-08"),
      e("local.c.d.by.2026-10-08"),
      e("local.e.f.by.2026-10-15", { cancelled: true }),
      e("local.a.2026-10-08"),
      e("local.bradford.idle-thackley.2026-05-07", { cancelled: true }),
      e("local.bradford.shipley.2026-05-07"),
      e("local.bradford.idle-thackley.2026-06-18"),
      e("local.bradford.2026-06-18"),
      e("local.city-of-london-alder.tower.2026-07-02"),
    ]);
    expect([...days]).toEqual([
      ["2026-10-08", ["local.a.b.by.2026-10-08", "local.c.d.by.2026-10-08"]],
      ["2026-06-18", ["local.bradford.idle-thackley.2026-06-18"]],
    ]);
  });

  it("reads new and recent days, and every day only when asked", () => {
    const held = { "2024-02-01": { listed: 1, results: [] }, "2026-12-10": { listed: 1, results: [] } };
    const listed = new Map(["2022-01-13", "2024-02-01", "2025-03-06", "2026-12-10", "2027-01-14"].map((d) => [d, [`local.a.b.by.${d}`]]));
    expect(daysToRead(listed, held, "2026-12-23")).toEqual(["2025-03-06", "2026-12-10"]);
    expect(daysToRead(listed, held, "2026-12-23", true)).toEqual(["2025-03-06", "2026-12-10", "2024-02-01"]);
  });

  it("keeps the by-elections still to come, soonest first, at councils we know", () => {
    const listed = new Map([
      ["2027-05-06", ["local.testshire.exampleton.by.2027-05-06"]],
      ["2026-12-10", ["local.testshire.past.by.2026-12-10"]],
      ["2027-01-14", ["local.testshire.today.by.2027-01-14", "local.nowhere.lost.by.2027-01-14", "local.testshire.put-off.2027-01-14"]],
    ]);
    expect(stillToCome(listed, new Map([["testshire", "kent"]]), "2027-01-14")).toEqual([
      { council: "kent", ward: "today", date: "2027-01-14" },
      { council: "kent", ward: "exampleton", date: "2027-05-06" },
    ]);
  });

  describe("on a night in December", () => {
    afterEach(() => void vi.useRealTimers());

    it("the job keeps those still to come, the new year's too, and says which councils it doesn't know", async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-12-01T12:00:00Z") });
      source.listed = { "2026": ["local.bolton.westhoughton-south.by.2026-12-10"], "2028": ["local.bolton.exampleton.by.2028-01-13", "local.nowhere.lost.by.2028-01-13"] };
      source.results = sample;
      const kept = new Map<string, unknown>();
      const said: string[] = [];
      const ctx = { args: {}, getState: async (k: string) => kept.get(k) ?? null, setState: async (k: string, v: unknown) => void kept.set(k, v), count: () => {}, log: (m: string) => void said.push(m), warn: (m: string) => void said.push(m) };
      await wardByElectionsJob.run(ctx as unknown as JobContext);
      expect(kept.get("coming-by-elections")).toMatchObject({ list: [{ council: "bolton", ward: "exampleton", date: "2028-01-13" }] });
      expect(said.join("\n")).toContain("another name): nowhere");
    });
  });

  it("starts with the days that votes were put off to, and reads again one read before those were looked for", () => {
    const listed = new Map([
      ["2023-06-15", ["local.a.b.2023-06-15", "local.c.d.by.2023-06-15"]],
      ["2024-06-20", ["local.a.b.2024-06-20"]],
      ["2026-06-18", ["local.a.b.2026-06-18"]],
      ["2026-07-09", ["local.c.d.by.2026-07-09"]],
    ]);
    const held = { "2023-06-15": { listed: 1, results: [] }, "2024-06-20": { listed: 0, results: [], putOff: 1 } };
    expect(daysToRead(listed, held, "2026-12-23")).toEqual(["2026-06-18", "2023-06-15", "2026-07-09"]);
    expect(unread(listed, held, "2026-12-23")).toHaveLength(3);
  });

  it("gives a ward the by-elections since its last result, newest first, and marks those on old boundaries", () => {
    const w = (date: string): WardResult & { council: string } => ({ council: "x", ward: "a", name: "A", date, ballot: "", seats: 1, turnout: null, electorate: null, spoilt: null, source: null, candidates: [{ name: "N", party: "P", partyId: "", votes: 5, elected: true }] });
    const by = byElectionsByWard({ readAt: "", days: { "2022-09-01": { listed: 1, results: [w("2022-09-01")] }, "2024-06-06": { listed: 1, results: [w("2024-06-06")] }, "2025-06-05": { listed: 1, results: [w("2025-06-05")] } } });
    const rows = byElectionRows(by.get("x/a"), "2023-05-04", "2025-01-01");
    expect(rows.map((r) => [r.date, r.boundariesChanged, r.elected])).toEqual([["2025-06-05", false, ["P"]], ["2024-06-06", true, ["P"]]]);
    expect(byElectionRows(undefined, null, null)).toEqual([]);
  });

  it("calls a vote put off from an election day a by-election only where the ward elected someone on the day too", () => {
    const vote = { ward: "a", name: "A", date: "2022-06-30", ballot: "", seats: 1, turnout: null, electorate: null, spoilt: null, source: null, candidates: [], putOff: true } as WardResult;
    expect(byElectionRows([vote], "2022-05-05", null)).toHaveLength(1);
    expect(byElectionRows([vote], "2017-05-04", null)).toEqual([]);
    expect(byElectionRows([vote], null, null)).toEqual([]);
  });
});

describe("a reply that is not the results", () => {
  it("takes the file, and a day with nothing but its heading line", () => {
    expect(notTheExport(sample)).toBeNull();
    expect(notTheExport(`\uFEFF${sample.split("\n")[0]}\n`)).toBeNull();
  });
  it("reads a web page as a refusal, and anything else as a fault to try again", () => {
    expect(notTheExport("<!DOCTYPE html><title>Just a moment</title>")?.refused).toBe(true);
    expect(notTheExport("\n  <html>Down for maintenance</html>")?.refused).toBe(true);
    expect(notTheExport("")).toMatchObject({ ok: false, refused: false });
    expect(notTheExport("Server busy")).toMatchObject({ ok: false, refused: false });
    expect([401, 403, 429, 404, 500, null].map(refusedBy)).toEqual([true, true, true, false, false, false]);
  });
  it("keeps what is held when a refusal is recorded", () => {
    const held = { readAt: "2026-12-23T16:45:00Z", left: 237, days: { "2026-12-10": { listed: 1, results: [] } } };
    expect(withRefusal(held, "2026-12-24T05:15:00Z")).toEqual({ ...held, refusedAt: "2026-12-24T05:15:00Z" });
    expect(withRefusal(null, "2026-12-24T05:15:00Z")).toEqual({ readAt: "2026-12-24T05:15:00Z", days: {}, refusedAt: "2026-12-24T05:15:00Z" });
  });
});

describe("reasonToWait", () => {
  const now = Date.parse("2026-12-24T05:15:00Z");
  const readAt = "2026-12-23T16:45:00Z";
  it("reads every night while past days are left, then weekly", () => {
    expect(reasonToWait(undefined, now)).toBeNull();
    expect(reasonToWait({ readAt }, now)).toBeNull();
    expect(reasonToWait({ readAt, left: 217 }, now)).toBeNull();
    expect(reasonToWait({ readAt, left: 0 }, now)).toMatch(/next read after 7 days/);
    expect(reasonToWait({ readAt: "2026-12-16T05:00:00Z", left: 0 }, now)).toBeNull();
  });
  it("never asks again by itself after a refusal", () => {
    expect(reasonToWait({ readAt: "2026-01-01T00:00:00Z", left: 217, refusedAt: readAt }, now)).toMatch(/refused us/);
  });
});
