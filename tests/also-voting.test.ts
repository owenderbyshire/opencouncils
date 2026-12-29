/**
 * The councils voting on the next election day: Democracy Club's list, and the councils it doesn't have yet. York was
 * missing from it in December 2026, so the site said that 279 councils were voting and York's page said nothing.
 */
import { createElement } from "react";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";
import ElectionsPage from "@/app/[lang]/elections/page";
import { NextElection } from "@/components/next-election";
import { withAlsoVoting } from "@/lib/also-voting";
import { CURRENT_COUNCILS } from "@/lib/register";
import { ALSO_VOTING } from "@data/curated/also-voting";
import { ELECTION_DAY } from "@data/curated/elections";

const held = vi.hoisted(() => ({ day: null as unknown, today: "2026-12-29" }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("@/data/db", () => ({ sql: () => "", one: async () => held.day && { value: held.day }, rows: async () => [], leftOut: (nothing: unknown) => () => nothing }));
vi.mock("@/data/party-balance", () => ({ partyBalanceRows: async () => [] }));
vi.mock("@/i18n/format", async (original) => ({ ...(await original<typeof import("@/i18n/format")>()), ukToday: () => held.today }));

const listed = { id: "local.leeds.2027-05-06", wards: 33, system: "fptp" as const, ballots: ["headingley"] };
const list = (councils: Record<string, typeof listed>, date: string = ELECTION_DAY) => ({ date, readAt: "2026-12-29T09:00:00.000Z", councils });

async function words(node: React.ReactNode) {
  const { prelude } = await prerender(node);
  return (await new Response(prelude as ReadableStream).text()).replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
}

describe("a council that Democracy Club's list doesn't have yet", () => {
  it("is one of today's councils, votes on the next election day, and has its sources", () => {
    const current = new Set(CURRENT_COUNCILS.map((c) => c.id));
    for (const [id, c] of Object.entries(ALSO_VOTING)) {
      expect(current.has(id), id).toBe(true);
      // Once ELECTION_DAY moves on, those that voted come off data/curated/also-voting.ts.
      expect(c.date, id).toBe(ELECTION_DAY);
      expect(c.sources.length, id).toBeGreaterThan(0);
      expect(c.checked, id).toMatch(/^\d{4}-\d\d-\d\d$/);
    }
  });

  it("is added to it, with no number of wards", () => {
    expect(withAlsoVoting(list({ leeds: listed })).councils).toEqual({ leeds: listed, york: { wards: 0, system: "fptp", added: true } });
  });

  it("goes by the list once it is there, and isn't added to another day's", () => {
    expect(withAlsoVoting(list({ york: { ...listed, wards: 21 } })).councils).toEqual({ york: { ...listed, wards: 21 } });
    expect(withAlsoVoting(list({ leeds: listed }, "2028-05-04")).councils).toEqual({ leeds: listed });
  });
});

describe("the page about the election day", () => {
  it("counts it, lists it, and says where it comes from", async () => {
    held.day = list({ leeds: listed });
    const text = await words(await ElectionsPage({ unfiltered: true } as never));
    expect(text).toContain("2 of the UK's 382 councils are due to hold an election");
    expect(text).toMatch(/York Not listed yet First past the post/);
    expect(text).toContain("York is not on Democracy Club's list yet. It is here because it is due to vote that day in the Government's timetable of council elections .");
  });

  it("says nothing of it once the list has it", async () => {
    held.day = list({ york: { ...listed, wards: 21 } });
    const text = await words(await ElectionsPage({ unfiltered: true } as never));
    expect(text).toContain("1 of the UK's 382 councils are due to hold an election");
    expect(text).not.toContain("list yet");
  });
});

describe("a council's own page", () => {
  const line = (councilId: string) => words(createElement(NextElection, { locale: "en", councilId }));

  it("says when it votes next, until the day comes", async () => {
    held.day = list({ leeds: listed });
    held.today = "2027-05-05";
    expect(await line("york")).toBe("Next election: Thursday, 6 May 2027. Every council voting that day");
    expect(await line("leeds")).toBe("Next election: Thursday, 6 May 2027. Every council voting that day");
    expect(await line("barnsley")).toBe("");
    held.today = ELECTION_DAY;
    expect(await line("york")).toBe("");
  });
});
