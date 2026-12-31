/** In a list of councils or authorities, those whose records we don't have are folded away under one line (Owen, 31 December 2026). */
import { prerender } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CouncilCabinet } from "@/data/cabinets";
import type { ForwardPlanCoverage } from "@/data/forward-plans";
import { AUTHORITIES } from "@data/curated/authorities";
import { CURRENT_COUNCILS } from "@data/curated/councils";

vi.mock("server-only", () => ({}));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
const held = vi.hoisted(() => ({ papers: {} as Record<string, { minutes: boolean }>, cabinets: [] as unknown[], plans: [] as unknown[] }));
vi.mock("@/data/council", async (own) => ({ ...(await own<object>()), papersHeld: async () => held.papers }));
vi.mock("@/data/authorities", () => ({ authoritiesHeld: async () => ({}) }));
vi.mock("@/data/cabinets", async (own) => ({ ...(await own<object>()), allCabinets: async () => held.cabinets }));
vi.mock("@/data/forward-plans", async (own) => ({
  ...(await own<object>()),
  forwardPlanCoverage: async () => held.plans,
  plannedDecisions: async () => ({ today: "2027-01-10", ahead: [], period: [], undated: [], overdue: [], taken: [] }),
}));

const pages = {
  councils: (await import("@/app/[lang]/councils/page")).default,
  authorities: (await import("@/app/[lang]/authorities/page")).default,
  cabinets: (await import("@/app/[lang]/cabinets/page")).default,
  plans: (await import("@/app/[lang]/forward-plans/page")).default,
};

/** The line that a page's missing records are behind, the names there, and those on view, which are behind no line at all. */
async function read(page: keyof typeof pages, filters: Record<string, string> = {}) {
  const made = await (pages[page] as (props: object) => Promise<React.JSX.Element>)({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve(filters) });
  const html = (await new Response((await prerender(made)).prelude).text()).replaceAll("<!-- -->", "").replaceAll("&#x27;", "'");
  const from = html.search(/<details[^>]*><summary[^>]*>[^<]*don't have/);
  const fold = from < 0 ? "" : html.slice(from, html.indexOf("</details>", from));
  const names = (part: string) => [...part.matchAll(/<a [^>]*>([^<]+)</g)].map((m) => m[1]);
  expect(fold).not.toMatch(/^<details[^>]* open/);
  return { line: /<summary[^>]*>(.*?)<\/summary>/.exec(fold)?.[1].replace(/<[^>]+>/g, ""), folded: names(fold), onView: names(html.replace(/<details[^]*?<\/details>/g, "")) };
}

describe("the list of every council", () => {
  beforeEach(() => {
    held.papers = { bolton: { minutes: true }, york: { minutes: false } };
  });

  it("has those whose records we have, and the others under one line", async () => {
    const { line, folded, onView } = await read("councils");
    expect(line).toBe(`${CURRENT_COUNCILS.length - 2} councils whose records we don't have yet`);
    expect(folded).toHaveLength(CURRENT_COUNCILS.length - 2);
    expect(folded).toContain("Leeds");
    expect(onView).toEqual(expect.arrayContaining(["Bolton", "York"]));
    expect(onView).not.toContain("Leeds");
  });

  it("folds nothing away where that would leave the list empty, or where there is nothing to fold", async () => {
    const wales = await read("councils", { nation: "wales" });
    expect(wales.line).toBeUndefined();
    expect(wales.onView).toEqual(expect.arrayContaining(["Cardiff", "Wrexham"]));
    held.papers = Object.fromEntries(CURRENT_COUNCILS.map((c) => [c.id, { minutes: true }]));
    expect((await read("councils")).line).toBeUndefined();
  });
});

it("is so for who runs each council, for all topics and for one", async () => {
  const none = { byCommittees: null, electedMayor: false, leaders: [], chairedBy: null, alsoListed: [], cabinet: null, officialUrl: null, members: [], chairs: [], postsReadOn: null, postsStaleSince: null };
  held.cabinets = [{ ...none, councilId: "bolton", readOn: "2027-01-09" }, { ...none, councilId: "wrexham", readOn: null }, { ...none, councilId: "anglesey", readOn: null }] satisfies CouncilCabinet[];
  for (const filters of [{}, { topic: "housing" }] as Array<Record<string, string>>) {
    const { line, folded, onView } = await read("cabinets", filters);
    expect(line).toBe("2 councils whose records we don't have yet");
    expect(folded).toEqual(["Anglesey", "Wrexham"]);
    expect(onView).toContain("Bolton");
    expect(onView).not.toContain("Wrexham");
  }
});

it("is so for what is coming to Cabinet, but not for a list we have with nothing on it", async () => {
  const none = { shown: false, readOn: null, listed: 0, paper: null };
  held.plans = [
    { ...none, councilId: "bolton", shown: true, gap: null, readOn: "2027-01-09", listed: 3 },
    { ...none, councilId: "york", gap: "empty", readOn: "2027-01-09" },
    { ...none, councilId: "wrexham", gap: "robots" },
  ] satisfies ForwardPlanCoverage[];
  const { line, folded, onView } = await read("plans", { show: "councils" });
  expect(line).toBe("We don't have their current list yet (1)");
  expect(folded).toEqual(["Wrexham"]);
  expect(onView).toEqual(expect.arrayContaining(["Bolton", "York"]));
  expect(onView).not.toContain("Wrexham");
});

it("is so for England's strategic authorities", async () => {
  const without = AUTHORITIES.filter((a) => !a.sources.length);
  const { line, folded } = await read("authorities");
  expect(line).toBe(`The ${without.length} we don't have yet`);
  expect(folded).toEqual(without.filter((a) => a.site).map((a) => a.name).sort((a, b) => a.localeCompare(b)));
});
