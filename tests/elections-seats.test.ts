/**
 * Who has the most seats on each council voting next. The page went by Open Council Data UK's count of May and called it
 * "now": by the end of December 2026 seven councils had changed since. It goes by the same rows as the open data, so that
 * a figure quoted from one is on the other. The seats here are made up.
 */
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";
import ElectionsPage from "@/app/[lang]/elections/page";
import { partyBalance } from "@/lib/party-balance";
import { ELECTION_DAY } from "@data/curated/elections";

const held = vi.hoisted(() => ({ day: null as unknown, balances: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("@/data/db", () => ({ sql: () => "", one: async () => held.day && { value: held.day }, rows: async () => [], leftOut: (nothing: unknown) => () => nothing }));
vi.mock("@/data/party-balance", () => ({ partyBalanceRows: async () => held.balances }));

type Line = [party: string, partyId: string | null, seats: number];
const line = ([label, partyId, seats]: Line) => ({ label, partyId, seats });

/** A council's row as the open data has it: from its own list where one is given, and from May's count otherwise. */
const row = (council: string, seats: number, may: Line[], own?: Line[]) => ({
  council,
  ...partyBalance({
    council: { id: council, mayor: false },
    own: (own ?? []).map((l) => ({ ward: "exampleton", ...line(l) })),
    ownReadOn: own ? "2026-12-29" : null,
    yearly: { year: 2026, seats, parties: may.map(line), control: null },
  })!,
});

async function page() {
  const { prelude } = await prerender(await ElectionsPage({ unfiltered: true } as never));
  return (await new Response(prelude as ReadableStream).text())
    .replace(/<svg[^]*?<\/svg>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
}

const voting = (...ids: string[]) => {
  held.day = { date: ELECTION_DAY, readAt: "2026-12-29T09:00:00.000Z", councils: Object.fromEntries(ids.map((id) => [id, { id: `local.${id}`, wards: 9, system: "fptp", ballots: [] }])) };
};

describe("who has the most seats on the councils voting next", () => {
  it("is what each council's own list says today, and May's count where that can't be used", async () => {
    voting("luton", "leeds", "torridge");
    held.balances = [
      row("luton", 20, [["Labour", "lab", 12], ["Conservative", "con", 8]], [["Labour", "lab", 9], ["Conservative", "con", 8], ["Independent", "ind", 3]]),
      row("leeds", 20, [["Labour", "lab", 12], ["Conservative", "con", 8]], [["Labour", "lab", 12], ["Conservative", "con", 8]]),
      row("torridge", 20, [["Independent", "ind", 9], ["Liberal Democrat", "ld", 8], ["Our Torridge", null, 3]]),
    ];
    const text = await page();
    expect(text).toMatch(/Luton Labour, no majority 9/);
    expect(text).toMatch(/Leeds Labour, majority 9/);
    expect(text).toMatch(/Torridge Independents or others, no majority 9/);
    expect(text).toContain("On 2 of them, no party or local group has more than half the seats.");
    // The three, and York (data/curated/also-voting.ts), whose seats aren't given here.
    expect(text).toMatch(/England 4 of 317 councils No majority on 2 Scotland 0 of 32 councils Wales/);
    expect(text).toMatch(/Labour 2 Independents and local groups 1/);
    expect(text).toContain("Seats are from each council's own list of councillors, which we ask for every night. Where we can't use a council's list, as at 1 of these councils, they are from Open Council Data UK , May 2026.");
  });

  it("names a local group that is ahead, and never calls independents a majority", async () => {
    voting("ashfield", "pembrokeshire", "broxtowe", "melton");
    held.balances = [
      row("ashfield", 9, [["Labour", "lab", 9]], [["Ashfield Independents", null, 6], ["Labour", "lab", 3]]),
      row("pembrokeshire", 9, [["Labour", "lab", 9]], [["Independent", "ind", 4], ["Unaffiliated", null, 1], ["Labour", "lab", 4]]),
      // Two local groups with more than half between them are still two groups.
      row("broxtowe", 9, [["Labour", "lab", 9]], [["Labour", "lab", 4], ["Broxtowe Alliance", null, 3], ["Broxtowe Independent Group", null, 2]]),
      row("melton", 9, [["Labour", "lab", 9]], [["Labour", "lab", 4], ["Conservative", "con", 4], ["Green", "green", 1]]),
    ];
    const text = await page();
    expect(text).toMatch(/Ashfield Ashfield Independents, majority 9/);
    expect(text).toMatch(/Pembrokeshire Independents, more than half 9/);
    expect(text).toMatch(/Broxtowe Labour, no majority 9/);
    expect(text).toMatch(/Melton No one group ahead 9/);
    expect(text).toContain("On 3 of them, no party or local group has more than half the seats.");
    expect(text).not.toContain("Open Council Data UK");
  });
});
