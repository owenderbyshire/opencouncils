/**
 * The open lists of wards and by-elections where an order gives wards other names or joins them: each finds the last
 * result, the by-elections and the census figures of the ward it is now, and says which ward that was. Made-up council,
 * wards and people.
 */
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WardRow } from "@/data/wards";
import type { ByElection } from "@/lib/by-elections";

const START = "2027-05-06";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@data/curated/next-wards", () => ({
  NEXT_MAPS: {
    testshire: {
      from: "2027-05-06",
      order: "",
      reports: [],
      wards: {
        harbour: { councillors: 2, moves: [300, 4_000] },
        "yr-hen-felin": { councillors: 1, was: "Old Mill", moves: [10, 2_000] },
        quayside: { councillors: 3, was: ["North Quay", "South Quay"] },
        "new-town": { councillors: 1, was: null },
      },
    },
  },
  SPELT_TWICE: {},
  WARDS_OF_2021: { until: "2027-05-06", councils: {} },
}));
vi.mock("@data/curated/councils", async (original) => {
  const real = await original<typeof import("@data/curated/councils")>();
  return { ...real, REGISTER: [...real.REGISTER, { id: "testshire", name: "Testshire", nation: "England", gss: "E06099999" }] };
});

const result = (ward: string, name: string, date: string) => ({ ward, name, date, ballot: "", seats: 2, turnout: null, electorate: null, spoilt: null, source: null, candidates: [{ name: "Ann Archer", party: "Labour Party", partyId: "PP53", votes: 812, elected: true }] });
const share = (owned: number) => ({ name: "", figures: { owned } });
const state: Record<string, unknown> = {
  "ward-results:": [
    {
      id: "testshire",
      value: {
        election: `local.testshire.${START}`,
        readAt: "2026-12-28",
        wards: [result("harbour", "Harbour", "2022-05-05"), result("yr-hen-felin", "Yr Hen Felin", "2022-05-05")],
        newWards: ["quayside", "new-town"],
        newNames: { quayside: "Quayside", "new-town": "New Town" },
        ballotsListed: false,
        boundaries: { start: START, end: null, title: "x", legislation: null },
        codes: {},
      },
    },
  ],
  // Held before the order, under the old id and name.
  "ward-by-elections": [{ value: { readAt: "2026-12-28", days: { "2025-06-12": { listed: 1, results: [{ council: "testshire", ...result("old-mill", "Old Mill", "2025-06-12") }] } } } }],
  "ward-profiles": [{ value: { wards: { E05000001: share(61), E05000002: share(62), E05000003: share(63), E05000004: share(64) } } }],
  "census-areas": [
    {
      wards: { "testshire/quayside": share(58) },
      wardsNow: { E06099999: { E05000001: "Harbour", E05000002: "Old Mill", E05000003: "North Quay", E05000004: "South Quay" } },
      day: "2026-05-07",
    },
  ],
};
vi.mock("@/data/db", async () => {
  const { sql } = await import("drizzle-orm");
  const rows = async (query: SQL) => {
    const { sql: text } = new PgDialect().sqlToQuery(query);
    const key = Object.keys(state).find((k) => text.includes(`'${k}`))!;
    const held = state[key] as { id: string; value: object }[];
    return text.includes(`"newWards"`) ? held.map((h) => ({ id: h.id, ...h.value })) : held;
  };
  // The second is for reads that say how many are left out when they fail (src/data/db.ts).
  return { sql, rows, one: async (query: SQL) => (await rows(query))[0] ?? null, leftOut: (nothing: unknown) => () => nothing };
});

async function lists(setting = "") {
  vi.stubEnv("RESULTS_HELD_BACK", setting);
  vi.resetModules();
  const { apiWards } = await import("@/data/wards");
  const { apiByElections } = await import("@/data/by-elections");
  const wards = (await apiWards("testshire", 1, 100)).rows as unknown as WardRow[];
  return { ward: Object.fromEntries(wards.map((w) => [w.ward, w])), byElections: (await apiByElections("testshire", 1, 100)).rows as unknown as ByElection[] };
}
afterEach(() => vi.unstubAllEnvs());

describe("the wards list, for a council with an order", () => {
  it("gives a ward with another name its last result, its by-elections and its figures, and says what it was called", async () => {
    const { ward } = await lists();
    expect(ward["yr-hen-felin"]).toMatchObject({
      name: "Yr Hen Felin",
      seats: 2,
      lastVoted: "2022-05-05",
      byElections: [{ date: "2025-06-12" }],
      census: { owned: 62 },
      censusWard: "E05000002",
      censusBestFit: false,
      seatsNext: 1,
      areaNext: "nearly",
      formerWards: [{ ward: "old-mill", name: "Old Mill", gss: "E05000002" }],
    });
  });

  it("gives one made by joining two the figures added up from both, and no result", async () => {
    const { ward } = await lists();
    expect(ward.quayside).toMatchObject({ seats: 0, lastVoted: null, census: { owned: 58 }, censusWard: null, censusBestFit: true, seatsNext: 3, areaNext: "changed" });
    expect(ward.quayside.formerWards.map((w) => w.gss)).toEqual(["E05000003", "E05000004"]);
  });

  it("leaves the figures out where too many voters change ward, or it is new", async () => {
    const { ward } = await lists();
    expect(ward.harbour).toMatchObject({ seats: 2, lastVoted: "2022-05-05", census: {}, censusWard: null, seatsNext: 2, areaNext: "changed", formerWards: [] });
    expect(ward["new-town"]).toMatchObject({ seats: 0, lastVoted: null, census: {}, censusWard: null, seatsNext: 1, areaNext: "changed", formerWards: [] });
  });

  it("takes a result down by either of the ward's ids", async () => {
    for (const id of ["old-mill", "yr-hen-felin"]) {
      const { ward, byElections } = await lists(`testshire/${id}`);
      expect(ward["yr-hen-felin"]).toMatchObject({ seats: 0, lastVoted: null, candidates: [], unavailable: expect.any(String), byElections: [], byElectionsUnavailable: ["2025-06-12"], seatsNext: 1 });
      expect(ward.harbour.unavailable).toBeNull();
      expect(byElections).toEqual([]);
    }
  });
});

describe("the list of by-elections", () => {
  it("has one held before the order under the ward's next id, with the name it had on the day", async () => {
    const { byElections } = await lists();
    expect(byElections).toHaveLength(1);
    expect(byElections[0]).toMatchObject({ ward: "yr-hen-felin", name: "Old Mill", votesNext: true, before: { date: "2022-05-05" } });
  });
});
