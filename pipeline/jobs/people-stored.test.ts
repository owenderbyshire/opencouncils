import { describe, expect, it, vi } from "vitest";
import type { JobContext } from "../lib/job";
import { countPeople, peopleStoredJob, trimPeople } from "./people-stored";

const person = (name: string, more: object = {}) => ({ name, party: "Labour Party", partyId: "PP53", votes: 10, elected: false, ...more });
const held = (): Record<string, unknown> => ({
  "ward-results:testshire": { readAt: "2026-12-24", wards: [{ ward: "mill-hill", candidates: [person("Ann Archer", { id: "1" }), person("Bill Baker", { id: "2", email: "bill@example.org" })] }, { ward: "harbour", candidates: [] }], earlier: { "mill-hill": [{ parties: [{ party: "Labour Party", id: "PP53" }] }] } },
  "ward-by-elections": { days: { "2026-10-16": { listed: 1, results: [{ council: "testshire", ward: "mill-hill", candidates: [person("Cat Cooper"), person("Dee Dee, 4 High Street", { id: "3" })] }] } } },
  "election-results": { wards: [{ candidates: [person("Fay Fisher", { councillorId: 7 })] }] },
});

async function run(args: Record<string, boolean>, start = held()) {
  const said: string[] = [];
  const counts: Record<string, number> = {};
  const written: string[] = [];
  const state = { ...start };
  await peopleStoredJob.run({
    args,
    db: { execute: vi.fn(async () => Object.keys(state).map((key) => ({ key }))) },
    getState: async (key: string) => state[key] ?? null,
    setState: async (key: string, value: unknown) => void (written.push(key), (state[key] = value)),
    log: (m: string) => void said.push(m),
    count: (k: string, n = 1) => void (counts[k] = (counts[k] ?? 0) + n),
  } as unknown as JobContext);
  return { said, counts, written, state };
}

describe("what is stored about people who stood", () => {
  it("is counted by field, wherever a list of candidates is held", () => {
    expect(countPeople(held())).toEqual({ people: 5, withMore: 4, fields: { id: 3, email: 1, councillorId: 1 }, oddNames: 1 });
    expect(countPeople({ parties: [{ id: "PP53" }], candidates: 3 })).toEqual({ people: 0, withMore: 0, fields: {}, oddNames: 0 });
  });

  it("is only read, and never named in the public log", async () => {
    const { said, counts, written, state } = await run({});
    expect([written, state]).toEqual([[], held()]);
    expect(counts).toEqual({ people: 5, "people with more stored": 4, "names with a digit or an @": 1 });
    expect(said).toHaveLength(3);
    expect(said[0]).toBe('ward-results, 1 stored: 2 people, 2 with more than a name, a party, votes and whether they won: id (2), email (1); 0 names with a digit or an "@"');
    expect(said.join()).not.toMatch(/archer|baker|cooper|fisher|dee|testshire|mill|harbour|example/i);
  });

  it("loses everything else with --trim, in the two jobs' results alone", async () => {
    const { counts, written, state } = await run({ trim: true });
    expect(written).toEqual(["ward-results:testshire", "ward-by-elections"]);
    expect(counts).toMatchObject({ people: 5, "people with more stored": 1, "entries trimmed": 2 });
    expect(state["election-results"]).toEqual(held()["election-results"]);
    const before = held()["ward-results:testshire"] as { wards: object[] };
    expect(state["ward-results:testshire"]).toEqual({ ...before, wards: [{ ward: "mill-hill", candidates: [person("Ann Archer"), person("Bill Baker")] }, { ward: "harbour", candidates: [] }] });
    // Nothing is written the second time.
    expect(await run({ trim: true }, state)).toMatchObject({ written: [], state });
    expect(trimPeople(null)).toBeNull();
  });
});
