/**
 * Who has the most seats on each council voting next. The page went by Open Council Data UK's count of May and called it
 * "now": by the end of December 2026 seven councils had changed since. It goes by the same rows as the open data, so that
 * a figure quoted from one is on the other. The seats here are made up.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";
import Picture from "@/app/[lang]/elections/opengraph-image";
import ElectionsPage, { generateMetadata } from "@/app/[lang]/elections/page";
import { electionDay } from "@/data/election-day";
import { absUrl } from "@/i18n/config";
import { electionCard } from "@/lib/og/election-picture";
import { PARTY_COLOURS } from "@/lib/og/party-colours";
import { balanceOf } from "@/lib/largest-group";
import { partyBalance } from "@/lib/party-balance";
import { NO_PARTY } from "@/lib/seats";
import { votingCouncils } from "@/lib/voting-councils";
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

const words = (html: string) =>
  html
    .replace(/<svg[^]*?<\/svg>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

async function page() {
  const { prelude } = await prerender(await ElectionsPage({ unfiltered: true } as never));
  return words(await new Response(prelude as ReadableStream).text());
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
      row("pembrokeshire", 9, [["Labour", "lab", 9]], [["Independent", "ind", 5], ["Labour", "lab", 4]]),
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

  it("names nobody that the council's own page doesn't", async () => {
    const lists: Record<string, Line[]> = {
      // Two are listed without a party: with them Conservatives could be level.
      luton: [["Labour", "lab", 9], ["Conservative", "con", 8], ["", null, 2]],
      // An empty seat is nobody's.
      leeds: [["Labour", "lab", 9], ["Conservative", "con", 8], ["Green", "green", 2]],
      // People in no group are neither a group nor more independents.
      pembrokeshire: [["Not affiliated to any group", null, 7], ["Independent", "ind", 5], ["Conservative", "con", 6], ["Labour", "lab", 2]],
      ashfield: [["Unaligned", null, 6], ["Independent", "ind", 8], ["Conservative", "con", 6]],
      // Whatever party they sit for, someone else would still be behind.
      melton: [["Labour", "lab", 9], ["Conservative", "con", 6], ["", null, 2], ["Green", "green", 3]],
    };
    voting(...Object.keys(lists));
    held.balances = Object.entries(lists).map(([id, own]) => row(id, 20, [["Labour", "lab", 20]], own));
    const text = await page();
    const said = {
      luton: /Luton No one group ahead 9/,
      leeds: /Leeds Labour, no majority 9/,
      pembrokeshire: /Pembrokeshire Conservative, no majority 9/,
      ashfield: /Ashfield Independents, no majority 9/,
      melton: /Melton Labour, no majority 9/,
    };
    for (const [id, own] of Object.entries(lists)) {
      expect(text, id).toMatch(said[id as keyof typeof said]);
      // The council's page: each wording on its list by itself, as src/lib/seats-query.ts gives them.
      const top = balanceOf(own.map(([label, partyId, seats]) => ({ partyId, label: partyId ? null : label || NO_PARTY, seats })), 20);
      const lead = votingCouncils((await electionDay())!, held.balances as never).leads.get(id);
      expect(lead && lead.seats, id).toBe(top?.kind === "largest" ? top.seats : null);
    }
  });
});

describe("the picture a shared link to the page shows", () => {
  it("says what the page says, from the same sums", async () => {
    voting("luton", "leeds", "torridge", "belfast");
    held.balances = [
      row("luton", 20, [["Labour", "lab", 12], ["Conservative", "con", 8]], [["Labour", "lab", 9], ["Conservative", "con", 8], ["Independent", "ind", 3]]),
      row("leeds", 20, [["Labour", "lab", 12], ["Conservative", "con", 8]], [["Labour", "lab", 12], ["Conservative", "con", 8]]),
      row("torridge", 20, [["Independent", "ind", 12], ["Liberal Democrat", "ld", 8]]),
      row("belfast", 20, [["Sinn Féin", "sf", 9], ["DUP", "dup", 8], ["Alliance", "alliance", 3]]),
    ];
    const html = renderToStaticMarkup(electionCard("en", (await electionDay())!, held.balances as never));
    const text = words(html);
    // The four, and York (data/curated/also-voting.ts), whose seats aren't given here.
    expect(text).toContain("5 councils are due to hold an election on 6 May 2027");
    expect(text).toContain("On 3 of them, no party or local group has more than half the seats.");
    expect(await page()).toContain("On 3 of them, no party or local group has more than half the seats.");
    expect(text).toContain("Elections: Democracy Club and the Government's timetable. Seats: the councils' own lists and Open Council Data UK. Last read on 29 December 2026.");
    const drawn = (attribute: string) => html.split(attribute).length - 1;
    // Labour has a majority in Leeds and none in Luton. Independents are never a majority, and Belfast's parties share power.
    expect(drawn(`fill="${PARTY_COLOURS.lab}"`)).toBe(1);
    expect(drawn(`stroke="${PARTY_COLOURS.lab}"`)).toBe(1);
    expect(drawn(`stroke="${PARTY_COLOURS.sf}"`)).toBe(0);
    // Luton, Torridge, Belfast and York.
    expect(drawn('stroke-width="2"')).toBe(4);
  });

  it("is the one the page names, and the site's own until the list has been read", async () => {
    const picture = () => Picture({ params: Promise.resolve({ lang: "en" }) });
    voting("leeds");
    held.balances = [];
    expect(((await generateMetadata()).openGraph!.images as { url: string }[])[0].url).toBe(absUrl("en", "/elections/opengraph-image"));
    expect((await picture()).headers.get("cache-control")).toBe("public, max-age=3600, s-maxage=86400");
    held.day = null;
    expect((await picture()).headers.get("cache-control")).toBe("public, max-age=600, s-maxage=600");
  });
});
