/** Every council named on /inspections opens its own page, and a combined authority, which has none, is a name alone. */
import { prerender } from "react-dom/static";
import { expect, it, vi } from "vitest";
import type { RegulatorsOverview } from "@/data/regulators";

vi.mock("server-only", () => ({}));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
// From the Government's own lists on 1 January 2027. Tees Valley is on two of them.
const url = "https://www.gov.uk/government/collections/statutory-best-value-inspections-and-interventions-in-england";
const overview: RegulatorsOverview = {
  interventions: [
    { id: "woking", kind: "intervention", url, updated: "2026-09-14" },
    { id: "tees-valley", kind: "inspection", url, updated: "2026-12-15" },
  ],
  notices: [
    { id: "ashfield", url, updated: "2026-12-09" },
    { id: "tees-valley", url, updated: "2026-04-23" },
  ],
  cqc: { outstanding: [], good: [], "requires improvement": [], inadequate: [] },
  ofsted: { outstanding: [], good: [], "requires improvement": [], inadequate: [] },
  ofstedAsAt: null,
  readAt: "2027-01-01T13:00:00Z",
};
vi.mock("@/data/regulators", () => ({ regulatorsOverview: async () => overview }));

it("names a combined authority in full, with no link", async () => {
  const page = (await import("@/app/[lang]/inspections/page")).default;
  const html = (await new Response((await prerender(await page())).prelude).text()).replaceAll("<!-- -->", "");
  const links = [...html.matchAll(/<a [^>]*href="(\/[^"]*)"[^>]*>([^<]*)</g)].map((m) => `${m[2]} ${m[1]}`);
  expect(links).toEqual(["Woking /woking", "Ashfield /ashfield"]);
  expect(html.split(">Tees Valley Combined Authority</span>")).toHaveLength(3);
});
