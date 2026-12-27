import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REGISTER } from "../../data/curated/councils";
import type { JobContext } from "../lib/job";
import { careRatings, reportsDue, type CareRatings } from "./regulators";

const SITE = "https://www.cqc.org.uk";
const REPORTS = `${SITE}/care-services/local-authority-assessment-reports/`;

/** The Commission's site as a test has it: an address's page, or the status it answers with. Anything else isn't found. */
let site: Record<string, string | number>;
const asked: string[] = [];
vi.mock("../lib/http", () => ({
  fetchText: async (url: string) => {
    asked.push(url);
    const page = site[url] ?? 404;
    return typeof page === "string" ? { ok: true, status: 200, url, text: page } : { ok: false, status: page, url, error: `HTTP ${page}` };
  },
}));

const index = (day: string) => `<sitemap><loc>https://cqc.org.uk/sitemap.xml?page=1</loc><lastmod>${day}</lastmod></sitemap>`;
const map = (pages: Record<string, string>) => Object.entries(pages).map(([slug, day]) => `<url><loc>https://cqc.org.uk/care-services/local-authority-assessment-reports/${slug}</loc><lastmod>${day}</lastmod></url>`).join("\n");
const report = (name: string, rating: string, published = "1 July 2026") => `<h1>${name}: rated ${rating}</h1><h2>Overview</h2><p>Latest assessment published: ${published}</p>`;

/** Six councils stand in for the 153 with these duties. */
const SOME = ["kent", "ealing", "slough", "luton", "barnet", "leeds"];
let warnings: string[];
const run = (held: CareRatings | null, among = SOME) => {
  warnings = [];
  asked.length = 0;
  return careRatings({ args: {}, warn: (m: string) => warnings.push(m), count: () => {} } as unknown as JobContext, held, REGISTER.filter((c) => among.includes(c.id)));
};
const reportsAsked = () => asked.filter((u) => u.startsWith(REPORTS)).map((u) => u.slice(REPORTS.length));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-26T12:00:00Z") });
  site = {};
});
afterEach(() => vi.useRealTimers());

describe("the care reports read tonight", () => {
  it("are those never read, those changed since and those not looked at for some time", () => {
    const pages = {
      new: {},
      "changed-since": { changed: "2026-12-20", read: "2026-12-18" },
      "changed-the-same-day": { changed: "2026-12-19", read: "2026-12-19" },
      unchanged: { changed: "2026-09-10", read: "2026-12-18" },
      "four-weeks-ago": { changed: "2026-09-10", read: "2026-11-28" },
      "off-the-map-a-week-ago": { read: "2026-12-19" },
      "off-the-map": { read: "2026-12-20" },
    };
    expect(reportsDue(pages, "2026-12-26")).toEqual(["new", "four-weeks-ago", "changed-since", "changed-the-same-day", "off-the-map-a-week-ago"]);
  });
});

describe("careRatings", () => {
  /** What the older job kept: the ratings and nothing about the pages. */
  const before: CareRatings = { readAt: "2026-12-25T12:20:00.000Z", councils: { kent: { rating: "good", url: `${REPORTS}kent-council` }, ealing: { rating: "good", url: `${REPORTS}ealing-council` } } };

  it("finds the reports on the site map, and those held that aren't on it", async () => {
    site = {
      [`${SITE}/sitemap.xml`]: index("2026-12-17"),
      [`${SITE}/sitemap.xml?page=1`]: map({ "kent-council": "2026-09-10", "slough-council": "2026-09-10" }),
      [`${REPORTS}kent-council`]: report("Kent County Council", "requires improvement", "16 May 2025"),
      [`${REPORTS}slough-council`]: report("Slough Borough Council", "requires improvement"),
      [`${REPORTS}ealing-council`]: report("London Borough of Ealing", "good", "4 December 2026"),
    };
    const three = ["kent", "ealing", "slough"];
    const next = await run(before, three);
    expect(warnings).toEqual([]);
    expect(next).toMatchObject({
      readAt: "2026-12-26T12:00:00.000Z",
      map: "2026-12-17",
      councils: {
        kent: { rating: "requires improvement", url: `${REPORTS}kent-council`, published: "2025-05-16", seen: "2026-12-26" },
        slough: { rating: "requires improvement", published: "2026-07-01" },
        ealing: { rating: "good", published: "2026-12-04" },
      },
    });

    // The next night the map is the same, so nothing but its index is asked for.
    vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
    const after = await run(next, three);
    expect(asked).toEqual([`${SITE}/sitemap.xml`]);
    expect(after).toMatchObject({ readAt: "2026-12-27T12:00:00.000Z", councils: next!.councils });

    // Then it is drawn up again, with a new report on Kent. Ealing's isn't on it, so it is looked at each week.
    vi.setSystemTime(new Date("2027-01-04T12:00:00Z"));
    site[`${SITE}/sitemap.xml`] = index("2027-01-03");
    site[`${SITE}/sitemap.xml?page=1`] = map({ "kent-council": "2027-01-02", "slough-council": "2026-09-10" });
    site[`${REPORTS}kent-council`] = report("Kent County Council", "good", "2 January 2027");
    const later = await run(after, three);
    expect(reportsAsked()).toEqual(["ealing-council", "kent-council"]);
    expect(later!.councils.kent).toEqual({ rating: "good", url: `${REPORTS}kent-council`, published: "2027-01-02", seen: "2027-01-04" });
  });

  it("looks for a council with no rating at its usual address, once a week", async () => {
    site = { [`${SITE}/sitemap.xml`]: index("2026-12-17"), [`${SITE}/sitemap.xml?page=1`]: map({ "kent-council": "2026-09-10" }), [`${REPORTS}kent-council`]: report("Kent County Council", "good") };
    const next = await run(null, ["kent", "luton"]);
    expect(reportsAsked()).toEqual(["kent-council", "luton-council"]);
    expect([Object.keys(next!.councils), warnings]).toEqual([["kent"], []]);
    vi.setSystemTime(new Date("2026-12-30T12:00:00Z"));
    await run(next, ["kent", "luton"]);
    expect(reportsAsked()).toEqual([]);

    vi.setSystemTime(new Date("2027-01-02T12:00:00Z"));
    site[`${REPORTS}luton-council`] = report("Luton Borough Council", "good", "2 January 2027");
    expect((await run(next, ["kent", "luton"]))!.councils.luton).toMatchObject({ rating: "good", published: "2027-01-02" });
    expect(reportsAsked()).toEqual(["luton-council"]);
  });

  it("keeps what is held when the site can't be read, and says when each rating was last seen", async () => {
    site = { [`${SITE}/sitemap.xml`]: 503, [`${REPORTS}kent-council`]: 503, [`${REPORTS}ealing-council`]: 503 };
    const next = await run(before, ["kent", "ealing"]);
    expect(next!.readAt).toBe(before.readAt);
    expect(next!.councils).toEqual({ kent: { ...before.councils.kent, seen: "2026-12-25" }, ealing: { ...before.councils.ealing, seen: "2026-12-25" } });
    expect(warnings).toHaveLength(3);
  });

  it("asks for nothing more once the site turns it away", async () => {
    site = { [`${SITE}/sitemap.xml`]: index("2026-12-17"), [`${SITE}/sitemap.xml?page=1`]: map({ "kent-council": "2026-09-10" }), [`${REPORTS}ealing-council`]: 403, [`${REPORTS}kent-council`]: report("Kent County Council", "good") };
    const next = await run(before, ["kent", "ealing"]);
    expect(reportsAsked()).toEqual(["ealing-council"]);
    expect(Object.keys(next!.councils)).toEqual(["kent", "ealing"]);

    site[`${SITE}/sitemap.xml`] = 403;
    expect(await run(before)).toBe(before);
    expect(asked).toEqual([`${SITE}/sitemap.xml`]);
  });

  it("takes a rating off when its report is gone, unless many go at once", async () => {
    site = { [`${SITE}/sitemap.xml`]: index("2026-12-17"), [`${SITE}/sitemap.xml?page=1`]: map({ "kent-council": "2026-09-10" }), [`${REPORTS}kent-council`]: report("Kent County Council", "good") };
    expect(Object.keys((await run(before))!.councils)).toEqual(["kent"]);
    expect(warnings).toEqual(["CQC: took off the ratings of ealing, whose reports are no longer there"]);

    const many: CareRatings = { readAt: before.readAt, councils: Object.fromEntries(SOME.map((id) => [id, { rating: "good" as const, url: `${REPORTS}${id}-council` }])) };
    site = { [`${SITE}/sitemap.xml`]: index("2026-12-17"), [`${SITE}/sitemap.xml?page=1`]: "" };
    const next = await run(many);
    expect(Object.keys(next!.councils)).toHaveLength(6);
    expect(warnings).toEqual(["CQC: 6 reports are no longer at their addresses; keeping their ratings, as the pages may have moved"]);
  });

  it("goes by the later report where a council has two pages", async () => {
    site = {
      [`${SITE}/sitemap.xml`]: index("2026-12-17"),
      [`${SITE}/sitemap.xml?page=1`]: map({ "leeds-council": "2026-09-10", "leeds-city-council": "2026-09-10" }),
      [`${REPORTS}leeds-council`]: report("Leeds City Council", "requires improvement", "3 March 2025"),
      [`${REPORTS}leeds-city-council`]: report("Leeds City Council", "good", "2 October 2026"),
    };
    expect((await run(null))!.councils.leeds).toMatchObject({ rating: "good", url: `${REPORTS}leeds-city-council` });
  });

  it("leaves out a name that isn't one council's, and a report with no clear rating", async () => {
    site = {
      [`${SITE}/sitemap.xml`]: index("2026-12-17"),
      [`${SITE}/sitemap.xml?page=1`]: map({ "nowhere-council": "2026-09-10", "kent-council": "2026-09-10" }),
      [`${REPORTS}nowhere-council`]: report("Nowhere Council", "good"),
      [`${REPORTS}kent-council`]: "<h1>Kent County Council</h1>",
    };
    const held = { ...before, councils: { kent: before.councils.kent } };
    expect((await run(held, ["kent"]))!.councils).toEqual({ kent: { ...before.councils.kent, seen: "2026-12-25" } });
    expect(warnings).toEqual(['CQC: no one council matches "Nowhere Council"', "CQC: no clear rating on 1 reports (kent-council); keeping what was held"]);
  });
});
