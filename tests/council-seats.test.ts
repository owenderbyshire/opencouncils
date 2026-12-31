/** Who sits on a council, on its own page: the council's list where that gives parties, the yearly count with its date where it doesn't. */
import { createElement } from "react";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";
import { CouncilSeats } from "@/components/council-seats";
import type { PartySeats } from "@/data/elections";
import { liveCouncil } from "@/lib/councils";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const held = vi.hoisted(() => ({ list: [] as unknown[], yearly: null as unknown }));
vi.mock("@/data/elections", () => ({ seatsNow: async () => held.list }));
vi.mock("@/data/outside", async () => ({ ...(await import("@/lib/composition")), getComposition: async () => held.yearly, getClimate: async () => null, getWdtkUrl: async () => null }));

const seats = (partyId: string | null, label: string | null, n: number): PartySeats => ({ councilId: "north-somerset", partyId, label, seats: n });
const yearly = {
  councilId: "north-somerset",
  year: 2026,
  seats: 10,
  parties: [
    { label: "Labour", partyId: "lab", seats: 6 },
    { label: "Conservative", partyId: "con", seats: 4 },
  ],
  control: null,
};

async function words() {
  const { prelude } = await prerender(createElement(CouncilSeats, { locale: "en", council: liveCouncil("north-somerset")! }));
  return (await new Response(prelude as ReadableStream).text()).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
}

describe("who sits on the council", () => {
  it("comes from the council's own list where that gives parties", async () => {
    Object.assign(held, { list: [seats("lab", "Labour", 3), seats("ld", "Liberal Democrat", 7)], yearly });
    const text = await words();
    expect(text).toContain("Who sits on the council");
    expect(text).toContain("From the council's own list of councillors");
    expect(text).not.toContain("Open Council Data");
  });

  it("comes from the yearly count, with its date, where the council's list gives no parties or we hold no list", async () => {
    for (const list of [[seats(null, null, 10)], []]) {
      Object.assign(held, { list, yearly });
      const text = await words();
      expect(text).toContain("Who sits on the council");
      expect(text).toContain("Labour has a majority.");
      expect(text).toContain("From Open Council Data UK's list of councillors, May 2026.");
      expect(text).not.toContain("the council's own list");
    }
  });

  it("is left out where neither says", async () => {
    Object.assign(held, { list: [seats(null, null, 10)], yearly: null });
    expect(await words()).toBe("");
  });
});
