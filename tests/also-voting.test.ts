/**
 * The councils voting on the next election day: Democracy Club's list, and the councils it doesn't have yet. York was
 * missing from it in December 2026, so the site said that 279 councils were voting and York's page said nothing.
 */
import { createElement } from "react";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";
import ElectionsPage from "@/app/[lang]/elections/page";
import RegisterPage from "@/app/[lang]/councils/[id]/page";
import FindPage from "@/app/[lang]/find/page";
import { NextElection } from "@/components/next-election";
import { withAlsoVoting } from "@/lib/also-voting";
import { CURRENT_COUNCILS } from "@/lib/register";
import { ALSO_VOTING } from "@data/curated/also-voting";
import { ELECTION_DAY } from "@data/curated/elections";

const held = vi.hoisted(() => ({ day: null as unknown, today: "2026-12-29", councils: [] as string[], ward: null as { slug: string; nameEn: string } | null, official: null as string | null }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("@/data/db", () => ({ sql: () => "", one: async () => held.day && { value: held.day }, rows: async () => [], leftOut: (nothing: unknown) => () => nothing }));
vi.mock("@/data/party-balance", () => ({ partyBalanceRows: async () => [] }));
// The other sources on a basic council's page, which read tables of their own.
vi.mock("@/components/ombudsman", () => ({ Ombudsman: () => null }));
vi.mock("@/components/regulators", () => ({ Regulators: () => null }));
vi.mock("@/components/council-tax", () => ({ CouncilTax: () => null }));
vi.mock("@/components/planning-permission", () => ({ PlanningPermission: () => null }));
vi.mock("@/data/postcode", async (original) => ({ ...(await original<typeof import("@/data/postcode")>()), lookupPostcodeUk: async (postcode: string) => ({ ok: true, postcode, councils: held.councils.map((councilId) => ({ councilId, onsWard: held.official, wardSlug: held.ward?.slug ?? null, held: false })) }) }));
vi.mock("@/data/council", async (original) => ({ ...(await original<typeof import("@/data/council")>()), getWard: async () => ({ ...held.ward, nameCy: null, councillors: [] }) }));
vi.mock("@/i18n/format", async (original) => ({ ...(await original<typeof import("@/i18n/format")>()), ukToday: () => held.today }));

const listed = { id: "local.leeds.2027-05-06", wards: 33, system: "fptp" as const, ballots: ["headingley"] };
const list = (councils: Record<string, typeof listed>, date: string = ELECTION_DAY) => ({ date, readAt: "2026-12-29T09:00:00.000Z", councils });

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const markup = async (node: React.ReactNode) => new Response((await prerender(node)).prelude as ReadableStream).text();
const words = async (node: React.ReactNode) => plain(await markup(node));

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

  it("says so where we don't read its records", async () => {
    held.day = list({ leeds: listed });
    held.today = "2026-12-29";
    const page = (id: string) => words(createElement(() => RegisterPage({ params: Promise.resolve({ lang: "en", id }) } as never) as never));
    expect(await page("leeds")).toContain("Next election: Thursday, 6 May 2027. Every council voting that day");
    expect(await page("surrey")).not.toContain("Next election");
  });
});

describe("a reader who asks about the place where they live", () => {
  const find = async () => words(await FindPage({ searchParams: Promise.resolve({ postcode: "ZZ1 1ZZ" }) } as never));

  it("finds the box for a postcode on the page about the election day, until the day comes", async () => {
    held.day = list({ leeds: listed });
    held.today = "2027-05-05";
    expect(await words(await ElectionsPage({ unfiltered: true } as never))).toContain("1 day to go Is there a council election where you live?");
    held.today = ELECTION_DAY;
    expect(await words(await ElectionsPage({ unfiltered: true } as never))).not.toContain("Is there a council election where you live?");
  });

  it("is told for each of its councils, also where the answer is no", async () => {
    held.today = "2026-12-29";
    held.day = list({ canterbury: listed });
    held.councils = ["canterbury", "kent"];
    const text = await find();
    expect(text).toMatch(/ZZ1 1ZZ is in the area of Canterbury City Council\. Next election: Thursday, 6 May 2027\. Every council voting that day/);
    expect(text).toMatch(/ZZ1 1ZZ is in the area of Kent County Council\. This council isn't due to hold an election on Thursday, 6 May 2027, unless a seat falls empty before then\. Every council voting that day/);
  });

  it("is told which council takes over, where theirs ends before the day", async () => {
    held.councils = ["guildford", "surrey"];
    const text = await find();
    expect(text).toContain("This council isn't due to hold an election on Thursday, 6 May 2027. West Surrey Council will replace it on 1 April 2027, and the new councillors were elected on 7 May 2026. How councils are being reorganised");
    expect(text).toContain("East Surrey Council and West Surrey Council will replace it on 1 April 2027, and the new councillors were elected on 7 May 2026.");
    expect(text).not.toContain("unless a seat falls empty");
  });

  it("is told whether their own ward is on the list, with a link to its page", async () => {
    held.day = list({ kent: { ...listed, ballots: ["exampleton"] } });
    held.councils = ["kent"];
    held.ward = { slug: "exampleton", nameEn: "Exampleton" };
    const html = await markup(await FindPage({ searchParams: Promise.resolve({ postcode: "ZZ1 1ZZ" }) } as never));
    expect(html).toContain('ZZ1 1ZZ is in <a href="/kent/wards/exampleton">Exampleton</a>, Kent County Council.');
    expect(plain(html)).toContain("This division votes next on Thursday, 6 May 2027.");
    held.ward = { slug: "madeup-green", nameEn: "Madeup Green" };
    expect(await find()).toContain("ZZ1 1ZZ is in Madeup Green , Kent County Council. The council's next election is on Thursday, 6 May 2027. We can't yet tell whether this division votes that day.");
    held.ward = null;
  });

  it("is told of their ward by its official name, where the council's own isn't held", async () => {
    held.day = list({ leeds: listed, kent: { ...listed, ballots: ["exampleton"] } });
    held.councils = ["leeds"];
    held.official = "Headingley";
    expect(await find()).toContain("ZZ1 1ZZ is in the area of Leeds City Council. Headingley ward votes next on Thursday, 6 May 2027. Every council voting that day");
    held.official = "Madeup Green";
    expect(await find()).toContain("The council's next election is on Thursday, 6 May 2027. We can't yet tell whether Madeup Green ward votes that day.");
    held.councils = ["kent"];
    held.official = "Exampleton";
    expect(await find()).toContain("Exampleton division votes next on Thursday, 6 May 2027.");
    held.official = null;
  });

  it("isn't told of new councils that take over only after the day", async () => {
    held.day = list({ canterbury: listed }, "2027-03-25");
    held.councils = ["guildford"];
    expect(await find()).toContain("This council isn't due to hold an election on Thursday, 25 March 2027, unless a seat falls empty before then.");
  });

  it("is told nothing while the list hasn't been read, or once the day has come", async () => {
    held.councils = ["kent"];
    held.day = null;
    expect(await find()).not.toMatch(/Next election|hold an election/);
    held.day = list({ canterbury: listed });
    held.today = ELECTION_DAY;
    expect(await find()).not.toMatch(/Next election|hold an election/);
  });
});
