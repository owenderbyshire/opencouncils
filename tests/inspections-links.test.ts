/** Every council named on /inspections opens its own page. A combined authority has none among the councils, so its name stands alone. */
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
    { id: "croydon", kind: "intervention", url, updated: "2026-11-25" },
    { id: "tees-valley", kind: "inspection", url, updated: "2026-12-15" },
  ],
  notices: [
    { id: "hillingdon", url, updated: "2026-07-15" },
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
  expect(links).toEqual(["Croydon /croydon", "Hillingdon /hillingdon"]);
  expect(html.split(">Tees Valley Combined Authority</span>")).toHaveLength(3);
});
