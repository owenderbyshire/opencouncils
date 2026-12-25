import { afterEach, describe, expect, it, vi } from "vitest";
import type { JobContext } from "../lib/job";
import { withheldNamesJob } from "./withheld-names";

const result = (ward: string, people: string[]) => ({ ward, name: ward, date: "2026-05-07", source: null, candidates: people.map((name, i) => ({ id: `${i}`, name, party: "Labour Party", partyId: "PP53", votes: 100 - i, elected: !i })) });
const held = () => ({
  "ward-results:testshire": { readAt: "2026-12-24", wards: [result("mill-hill", ["Ann Archer", "Bill Baker"]), result("harbour", ["Ann Archer"])] },
  "ward-results:elsewhere": { readAt: "2026-12-24", wards: [result("mill-hill", ["Ann Archer"])] },
  "ward-by-elections": { readAt: "2026-12-25", left: 3, days: { "2026-10-16": { listed: 2, results: [{ council: "testshire", ...result("mill-hill", ["Cat Cooper", "Ann Archer"]) }, { council: "elsewhere", ...result("mill-hill", ["Ann Archer"]) }] }, "2026-11-20": { listed: 1, results: [] } } },
});

async function run(setting: string, start: object = held()) {
  vi.stubEnv("RESULTS_HELD_BACK", setting);
  const state = new Map<string, unknown>(Object.entries(start));
  const said: unknown[] = [];
  const written: string[] = [];
  await withheldNamesJob.run({
    getState: async (key: string) => state.get(key) ?? null,
    setState: async (key: string, value: unknown) => void (written.push(key), state.set(key, JSON.parse(JSON.stringify(value)))),
    log: (m: string) => void said.push(m),
    warn: (m: string) => void said.push(m),
    count: (k: string) => void said.push(k),
  } as unknown as JobContext);
  return { state: Object.fromEntries(state), written, said };
}
afterEach(() => vi.unstubAllEnvs());

describe("names withheld on request", () => {
  it("are taken out of the ward's stored results and by-elections, and out of no other ward's", async () => {
    const { state, written, said } = await run("testshire/mill-hill: Ann Archer");
    const before = held();
    expect(written).toEqual(["ward-results:testshire", "ward-by-elections"]);
    expect(state["ward-results:elsewhere"]).toEqual(before["ward-results:elsewhere"]);
    const own = state["ward-results:testshire"] as typeof before["ward-results:testshire"];
    expect(own.wards[0].candidates).toEqual([{ name: "Name withheld", party: "Labour Party", partyId: "PP53", votes: 100, elected: true }, before["ward-results:testshire"].wards[0].candidates[1]]);
    expect(own.wards[1]).toEqual(before["ward-results:testshire"].wards[1]);
    const by = state["ward-by-elections"] as typeof before["ward-by-elections"];
    expect(by.days["2026-10-16"].results.map((r) => r.candidates.map((c) => c.name))).toEqual([["Cat Cooper", "Name withheld"], ["Ann Archer"]]);
    expect({ ...by, days: { ...by.days, "2026-10-16": null } }).toEqual({ ...before["ward-by-elections"], days: { ...before["ward-by-elections"].days, "2026-10-16": null } });
    // The log is public.
    expect(said).toEqual([]);
  });

  it("change nothing the second time, or where there is no name to withhold", async () => {
    const { state } = await run("testshire/mill-hill: Ann Archer");
    expect(await run("testshire/mill-hill: Ann Archer", state)).toMatchObject({ state, written: [] });
    for (const setting of ["", "testshire", "testshire/mill-hill", "testshire/mill-hill: Nobody Here"]) expect(await run(setting)).toMatchObject({ state: held(), written: [], said: [] });
  });
});
