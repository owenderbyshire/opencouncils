/** The open data's rows on who holds each council: what our own pages work out from them stays out. The seats are made up. */
import { expect, it, vi } from "vitest";
import { apiPartyBalance, partyBalanceRows } from "@/data/party-balance";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@/data/cabinets", () => ({ allCabinets: async () => [], leadersOf: () => [] }));
vi.mock("@/data/outside", () => ({
  listCompositions: async () => ["leeds", "luton"].map((councilId) => ({ councilId, year: 2026, seats: 20, control: null, parties: [{ label: "Labour Party", partyId: "lab", seats: 12 }, { label: "Conservative and Unionist", partyId: "con", seats: 7 }] })),
}));
vi.mock("@/data/db", () => ({
  sql: () => "",
  rows: async () => [["Labour", "lab", 9], ["Conservative", "con", 8], [null, null, 2]].map(([label, partyId, seats]) => ({ councilId: "luton", ward: "exampleton", label, partyId, seats, readOn: "2026-12-29" })),
}));

it("a row has the counts, and not who is ahead", async () => {
  // Two of Luton's are listed without a party, so nobody is certain to be ahead there.
  expect((await partyBalanceRows()).map((r) => [r.council, r.source, r.top?.kind ?? null, r.notGiven])).toEqual([
    ["leeds", "open-council-data", "largest", 1],
    ["luton", "council", null, 3],
  ]);
  const { total, rows } = await apiPartyBalance(null, 1, 10);
  expect(total).toBe(2);
  for (const r of rows)
    expect(Object.keys(r).sort()).toEqual(
      ["cabinet", "cabinetUrl", "council", "councilName", "gss", "leader", "majority", "mayor", "nation", "notGiven", "page", "parties", "readOn", "seats", "source", "sourceUrl", "year", "yearly"],
    );
});
