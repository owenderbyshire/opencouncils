/**
 * Northern Ireland's postcodes need a licence of their own, which we don't have (ons.gov.uk/methodology/geography/licences).
 * So none is looked up, and a reader there chooses the council.
 */
import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import FindPage from "@/app/[lang]/find/page";
import { inNorthernIreland, lookupPostcode, lookupPostcodeUk } from "@/data/postcode";
import { councilsIn } from "@/lib/register";
import { ELECTION_DAY } from "@data/curated/elections";

const held = vi.hoisted(() => ({ day: null as unknown, today: "2026-12-29" }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("@/data/db", () => ({ sql: () => "", one: async () => held.day && { value: held.day }, rows: async () => [], leftOut: (nothing: unknown) => () => nothing }));
vi.mock("@/i18n/format", async (original) => ({ ...(await original<typeof import("@/i18n/format")>()), ukToday: () => held.today }));

const asked = vi.fn(async () => new Response(JSON.stringify({ status: 404 }), { status: 404 }));
beforeEach(() => void vi.stubGlobal("fetch", asked));
afterEach(() => {
  vi.unstubAllGlobals();
  asked.mockClear();
  held.day = null;
});

const COUNCILS = councilsIn("Northern Ireland");
const list = (councils: string[]) => ({ date: ELECTION_DAY, readAt: "2026-12-29T09:00:00.000Z", councils: Object.fromEntries(councils.map((id) => [id, { id: `local.${id}`, wards: 7, system: "stv", ballots: [] }])) });
const find = async (postcode: string) => {
  const html = await new Response((await prerender(await FindPage({ searchParams: Promise.resolve({ postcode }) } as never))).prelude as ReadableStream).text();
  return { html, words: html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ") };
};

describe("a postcode in Northern Ireland", () => {
  it("is known by its first two letters, whole or half typed, and no other place's is taken for one", () => {
    for (const typed of ["BT1 5GS", "bt15gs", " bt 1", "BT43"]) expect(inNorthernIreland(typed), typed).toBe(true);
    for (const typed of ["B1 1BB", "BA1 1LZ", "BB1 7DY", "BD1 1HY", "TS1 9BT", "BT", "Btown"]) expect(inNorthernIreland(typed), typed).toBe(false);
  });

  it("is asked about nowhere, and one elsewhere still is", async () => {
    expect(await lookupPostcodeUk("BT1 5GS")).toEqual({ ok: false, reason: "northernIreland" });
    expect(await lookupPostcode("BT1 5GS")).toEqual({ ok: false, reason: "notWales" });
    expect(asked).not.toHaveBeenCalled();
    expect(await lookupPostcodeUk("ZZ1 1ZZ")).toEqual({ ok: false, reason: "notFound" });
    expect(asked).toHaveBeenCalledOnce();
  });

  it("gets the 11 councils to choose from, each leading to its own page", async () => {
    expect(COUNCILS).toHaveLength(11);
    for (const typed of ["BT1 5GS", "bt1"]) {
      const { html, words } = await find(typed);
      expect(words, typed).toContain("We can't look up Northern Ireland postcodes yet. Choose your council below.");
      for (const c of COUNCILS) expect(html, `${typed}: ${c.id}`).toMatch(new RegExp(`href="/(?:councils/)?${c.id}"[^>]*>${c.name}<`));
      expect(words).not.toContain("Postcode lookup by");
    }
    expect(asked).not.toHaveBeenCalled();
  });

  it("says when they vote next only while all of them are on the list for a day to come", async () => {
    held.day = list(COUNCILS.map((c) => c.id));
    expect((await find("BT1 5GS")).words).toContain("All 11 vote next on Thursday, 6 May 2027.");
    held.day = list(COUNCILS.slice(1).map((c) => c.id));
    expect((await find("BT1 5GS")).words).not.toContain("vote next");
    held.day = list(COUNCILS.map((c) => c.id));
    held.today = ELECTION_DAY;
    expect((await find("BT1 5GS")).words).not.toContain("vote next");
  });
});
