import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { byElectionRows, byElectionsByWard } from "../../src/lib/ward-by-elections";
import { byElectionParts, parseByElectionsCsv, parseResultsCsv, type WardResult } from "../sources/dc-results";
import { byElectionDays } from "../sources/every-election";
import { daysToRead, reasonToWait } from "./ward-by-elections";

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

  it("lists polling days, without cancelled or deleted ballots", () => {
    const e = (election_id: string, more = {}) => ({ election_id, poll_open_date: election_id.slice(-10), cancelled: false, deleted: false, ...more });
    const days = byElectionDays([e("local.a.b.by.2026-10-08"), e("local.c.d.by.2026-10-08"), e("local.e.f.by.2026-10-15", { cancelled: true }), e("local.a.2026-10-08")]);
    expect([...days]).toEqual([["2026-10-08", ["local.a.b.by.2026-10-08", "local.c.d.by.2026-10-08"]]]);
  });

  it("reads new and recent days, and every day only when asked", () => {
    const held = { "2024-02-01": { listed: 1, results: [] }, "2026-12-10": { listed: 1, results: [] } };
    const listed = ["2022-01-13", "2024-02-01", "2025-03-06", "2026-12-10", "2027-01-14"];
    expect(daysToRead(listed, held, "2026-12-23")).toEqual(["2025-03-06", "2026-12-10"]);
    expect(daysToRead(listed, held, "2026-12-23", true)).toEqual(["2024-02-01", "2025-03-06", "2026-12-10"]);
  });

  it("gives a ward the by-elections since its last result, newest first, and marks those on old boundaries", () => {
    const w = (date: string): WardResult & { council: string } => ({ council: "x", ward: "a", name: "A", date, ballot: "", seats: 1, turnout: null, electorate: null, spoilt: null, source: null, candidates: [{ name: "N", party: "P", partyId: "", votes: 5, elected: true }] });
    const by = byElectionsByWard({ readAt: "", days: { "2022-09-01": { listed: 1, results: [w("2022-09-01")] }, "2024-06-06": { listed: 1, results: [w("2024-06-06")] }, "2025-06-05": { listed: 1, results: [w("2025-06-05")] } } });
    const rows = byElectionRows(by.get("x/a"), "2023-05-04", "2025-01-01");
    expect(rows.map((r) => [r.date, r.boundariesChanged, r.elected])).toEqual([["2025-06-05", false, ["P"]], ["2024-06-06", true, ["P"]]]);
    expect(byElectionRows(undefined, null, null)).toEqual([]);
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
