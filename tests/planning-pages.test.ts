/**
 * The planning guide's pages, made from small made-up figures. planning.edau.uk is open to search engines, so these
 * hold what they may read: a page for every council, counts only, and never a single application.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { councilGuide, type GuideApp } from "@/lib/planning-guide";
import { councilPlanning, fill, frontPage, missingPage, placePage, planHtml, REASONS, ROBOTS, sitemap, type PlaceFacts } from "@/lib/planning-pages";
import { byGroup, guidePlaces, nearby, placeSaid, saidName, theName, whereName } from "@/lib/planning-places";
import { GENERAL, GUIDANCE } from "@/planning-guide/guidance";
import { proxy } from "@/proxy";
import robots from "@/app/robots";
import type { AuthorityFigures } from "../pipeline/sources/planning-figures";

const file = (name: string) => readFileSync(join(__dirname, "../src/planning-guide", name), "utf8");
const [front, council, css] = [file("front.html"), file("council.html"), file("style.css")];

const some = (id: string, name: string, more: Partial<AuthorityFigures> = {}): AuthorityFigures => ({ id, name, all: [861, 97], hh: [401, 23], nh: [93, 35], mj: [16, 2], cu: [31, 4], time: [401, 499, 58], ...more });
const nation = (authorities: AuthorityFigures[]) => ({ readAt: "2026-12-23T08:00:00Z", from: "2025-10-01", to: "2026-09-30", page: "https://example.org/figures", total: some("", ""), authorities, gaps: [] });
const figures = {
  england: nation([some("ashford", "Ashford"), some("dover", "Dover", { all: [5, 0], mj: [0, 0] }), some("city-of-bristol", "City of Bristol"), some("isle-of-wight", "Isle of Wight"), some("peak-district-national-park", "Peak District National Park"), some("ebbsfleet-development-corporation", "Ebbsfleet Development Corporation")]),
  wales: nation([some("cardiff", "Cardiff", { cu: undefined, time: undefined }), some("anglesey", "Isle of Anglesey", { cu: undefined, time: undefined })]),
  ni: nation([some("belfast", "Belfast", { time: undefined })]),
};
const places = guidePlaces(figures, { cardiff: { read: "2026-12-24" }, highland: { read: "2026-12-24" } }, { ashford: { day: "2026-12-22", reasons: true }, anglesey: { day: "2026-12-22", reasons: false } });
const place = (id: string) => places.find((p) => p.id === id)!;

const app = (n: number, more: Partial<GuideApp> = {}): GuideApp => ({ reference: `EX/${n}/26`, description: "Two storey rear extension", type: null, state: "Rejected", start: "2026-07-01", decided: "2026-08-20", decision: "Refused", ward: "Example Ward", address: `${n} Example Lane`, url: `https://example.org/${n}`, ...more });
const decisions = councilGuide([app(1), app(2, { state: "Permitted", decision: "Granted" }), app(3, { description: "Erection of 3 dwellings" })], { "EX/1/26": { reasons: ["The extension would harm the character of 9 Example Lane."] } }, "2026-12-22");
const facts = (id: string, more: Partial<PlaceFacts> = {}): PlaceFacts => {
  const p = place(id);
  const f = p.nation === "scotland" ? null : figures[p.nation];
  return {
    figures: f && { from: f.from, to: f.to, page: f.page, total: f.total, own: f.authorities.find((x) => x.id === id) ?? null },
    appeals: { from: "2025-11-01", to: "2026-10-31", page: "https://example.org/appeals", england: { homes: [34, 66], others: [31, 69] }, own: null },
    plans: { page: "https://example.org/plans", readAt: "2026-12-23T08:00:00Z", own: null },
    decisions: null,
    ...more,
  };
};
const page = (id: string, more: Partial<PlaceFacts> = {}) => placePage(council, css, place(id), facts(id, more), places);
/** What a reader, or a search engine, sees before pressing anything. */
const seen = (html: string) => html.replace(/<template[\s\S]*?<\/template>/, "").replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("a council's page in the planning guide", () => {
  const ashford = page("ashford", { decisions });

  it("can be found by a search engine, at one address, under a title of its own", () => {
    expect(ashford).toContain("<title>Planning permission in Ashford: approval rates and decision times</title>");
    expect(ashford).toContain('<link rel="canonical" href="https://planning.edau.uk/ashford">');
    expect(ashford).not.toMatch(/noindex/);
    expect(seen(ashford)).toContain("Ashford decided 958 planning applications in the year to September 2026 and approved 90% of them.");
  });
  it("shows counts and reasons, and no single application, address or council record", () => {
    expect(seen(ashford)).toContain("Home extensions 1 1");
    expect(seen(ashford)).toContain("1 home project was refused. We could read the reasons for it.");
    for (const x of ["Example Lane", "EX/1/26", "Example Ward", "https://example.org/1"]) expect(ashford).not.toContain(x);
  });
  it("leaves nothing unfilled, on any kind of page", () => {
    for (const p of places) {
      const html = page(p.id, p.decisions ? { decisions: { ...decisions, why: p.register } } : {});
      expect(seen(html), p.id).not.toMatch(/undefined|NaN|null|\{\{/);
      expect(html.match(/<h1/g), p.id).toHaveLength(2); // the page's own, and the one inside the figures
    }
  });
  it("says that refusals take longer where the recent decisions are all we hold, in Scotland", () => {
    const later = /Refusals often take longer than approvals, so more may follow/;
    expect(seen(page("highland", { decisions: { ...decisions, why: false } }))).toMatch(later);
    for (const id of ["ashford", "cardiff"]) expect(seen(page(id, { decisions })), id).not.toMatch(later);
  });
  it("never rounds away an exception, or gives a share of nothing", () => {
    expect(seen(page("dover"))).toContain("Dover decided 5 planning applications in the year to September 2026 and approved all of them.");
    expect(seen(page("dover"))).toContain("Ten homes or more None decided");
    const close = facts("dover");
    close.figures!.own = some("dover", "Dover", { all: [999, 1] });
    expect(seen(placePage(council, css, place("dover"), close, places))).toContain("approved over 99% of them");
  });
  it("gives England's rules to England alone, and sets a council beside its own nation only", () => {
    expect(seen(ashford)).toContain("The national fee is £575");
    for (const id of ["cardiff", "belfast", "highland"]) expect(seen(page(id, id === "belfast" ? {} : { decisions: { ...decisions, why: false } }))).not.toMatch(/£|England/);
    expect(seen(page("cardiff", { decisions: { ...decisions, why: false } }))).toContain("Across Wales it was 90%.");
  });
  it("counts appeals in words that fit one, none or many", () => {
    const appeals = (homes: [number, number], others: [number, number]) => seen(page("dover", { appeals: { ...facts("dover").appeals!, own: { homes, others } } }));
    expect(appeals([4, 13], [0, 1])).toContain("In Dover, 4 of 17 appeals about home projects were allowed, and the one appeal about other planning applications was dismissed in the year.");
    expect(appeals([0, 0], [1, 0])).toContain("In Dover, no appeals about home projects were decided, and the one appeal about other planning applications was allowed in the year.");
    expect(seen(page("dover"))).toContain("We found no decided appeals in Dover in the year.");
  });
  it("promises only what it holds", () => {
    expect(page("belfast")).toContain("<title>Planning permission in Belfast: approval rates</title>");
    expect(seen(page("highland", { decisions: { ...decisions, why: false } }))).not.toMatch(/of decisions were approvals|decided \d+ planning/);
    expect(seen(page("dover"))).not.toContain("Why applications are refused");
  });
  it("offers no reasons where the council's register lists no decision notices", () => {
    const html = page("anglesey", { decisions: councilGuide([app(1)], {}, "2026-12-22") });
    expect(seen(html)).toContain("See what gets approved and how long it takes, before you pay");
    expect(seen(html)).toContain("Anglesey has refused 1 of the applications it received since 15 June 2026, leaving out tree work. We could not find the decision notices on its register, so we can’t say why.");
    expect(seen(html)).not.toMatch(/Read why others|Search (the )?refusals|From the council’s own decision notices/);
    expect(html).toContain("<li>The council’s public planning register, for recent decisions</li>");
    expect(seen(page("anglesey", { decisions: councilGuide([app(1, { state: "Permitted", decision: "Granted" })], {}, "2026-12-22") }))).not.toContain("Why applications are refused");
  });
  it("calls a park or a corporation what it is, and sends its readers to its own advice page", () => {
    const park = page("peak-district-national-park");
    expect(seen(park)).toContain("Ask the park authority first");
    expect(seen(park)).toContain("The limits are tighter in a national park.");
    expect(park).toContain('"park":true');
    expect(seen(park)).toContain("A planning inspector can overturn the park authority’s decision.");
    expect(park).toContain('href="https://www.peakdistrict.gov.uk/planning/advice/pre-application-advice"');
    for (const id of ["peak-district-national-park", "ebbsfleet-development-corporation"]) expect(page(id), id).not.toMatch(/\b([Tt]he|[Tt]his) council\b|find-local-council|OpenCouncils/);
    expect(seen(ashford)).toContain("Ask the council first");
  });
  it("gives a council's advice once where it is the same for every project", () => {
    const epping = { ...place("dover"), id: "epping-forest", name: "Epping Forest" };
    expect(seen(placePage(council, css, epping, facts("dover"), places)).match(/charges £250 an hour/g)).toHaveLength(1);
    expect(seen(ashford)).toContain("For one to four homes Ashford charges £574");
  });
  it("escapes the Government's words", () => {
    const own = { adopted: [{ name: 'A <b>plan</b> & "more"', adopted: "2020-01-02", until: 2036, url: "javascript:alert(1)" }], coming: null };
    const html = planHtml(place("dover"), { page: "https://example.org/plans", readAt: "2026-12-23T08:00:00Z", own });
    expect(html).toContain("A &#60;b&#62;plan&#60;/b&#62; &#38; &#34;more&#34;, adopted on 2 January 2020, covering the years to 2036");
    expect(html).not.toContain("javascript:");
  });
});

describe("the guide's front page", () => {
  const html = frontPage(front, css, { figures, appeals: { ...facts("ashford").appeals!, readAt: "", councils: {} }, reasons: [decisions] }, places);
  it("links to every council and park", () => {
    for (const p of places) expect(html).toContain(`<a href="/${p.id}">`);
  });
  it("counts only the councils whose reasons we have read", () => {
    expect(seen(html)).toContain("recent decisions for 4. For 1 of those, Ashford, we also read the reasons for refusal.");
  });
  it("shows the national figures without any script", () => {
    expect(seen(html)).toContain("90% of decisions were approvals: 861 out of 958.");
    expect(seen(html)).toContain("Look and size 1");
    expect(html).not.toMatch(/noindex/);
  });
});

describe("what a council's page on OpenCouncils says of its planning", () => {
  const of = (id: string) => councilPlanning(place(id), figures);
  it("gives the official year beside its own nation's, and leads to its page in the guide", () => {
    expect(of("ashford")).toEqual({
      url: "https://planning.edau.uk/ashford",
      where: "in Ashford",
      shows: "what gets approved, how long it takes, why applications are refused, what it costs and what to do first",
      year: { to: "2026-09-30", approved: 861, refused: 97, share: "90%", nation: "England", nationShare: "90%", page: "https://example.org/figures", source: "the Government’s planning statistics" },
    });
    expect(of("cardiff").year).toMatchObject({ nation: "Wales", source: "the Welsh Government’s survey" });
  });
  it("promises only what the page there shows", () => {
    for (const p of places) expect(seen(page(p.id, p.decisions ? { decisions: { ...decisions, why: p.register } } : {})), p.id).toContain(`See ${of(p.id).shows}`);
    expect(["dover", "cardiff", "anglesey", "belfast", "highland"].map((id) => of(id).shows)).toEqual([
      "what gets approved, how long it takes, what it costs and what to do first",
      "what gets approved and how long it takes",
      "what gets approved and how long it takes",
      "what gets approved",
      "what has been approved and refused since June 2026 and how long it takes",
    ]);
  });
  it("gives no official year where none is held, or where nothing was decided", () => {
    expect(of("highland").year).toBeNull();
    const none = { england: nation([some("dover", "Dover", { all: [0, 0] })]) };
    expect(councilPlanning(place("dover"), none).year).toBeNull();
  });
});

describe("places in the guide", () => {
  it("are named as people say them", () => {
    expect(["City of Bristol", "City of London", "Glasgow City", "Kingston upon Hull", "The Vale of Glamorgan", "Newry, Mourne and Down "].map(saidName)).toEqual(["Bristol", "City of London", "Glasgow", "Hull", "Vale of Glamorgan", "Newry, Mourne and Down"]);
    expect(["Ashford", "Isle of Wight", "Forest of Dean", "The Broads", "Dartmoor National Park", "Peak District National Park", "Ebbsfleet Development Corporation"].map(whereName)).toEqual(["in Ashford", "on the Isle of Wight", "in the Forest of Dean", "in the Broads", "in Dartmoor National Park", "in the Peak District National Park", "in the Ebbsfleet Development Corporation area"]);
    expect(theName("The Broads")).toBe("the Broads Authority");
    expect(placeSaid("bristol", places)?.id).toBe("city-of-bristol");
  });
  it("say what is held for each, and the day it was read", () => {
    expect(place("ashford")).toMatchObject({ official: true, decisions: true, reasons: true, group: "South East", read: "2026-12-23" });
    expect(place("cardiff")).toMatchObject({ official: true, decisions: true, reasons: false, register: false, read: "2026-12-24" });
    expect(place("anglesey")).toMatchObject({ decisions: true, reasons: false, register: true });
    expect(place("highland")).toMatchObject({ nation: "scotland", official: false, decisions: true });
  });
  it("are listed by name within their part of the country", () => {
    expect(byGroup(places).map(([g, l]) => [g, l.map((p) => p.name)])).toEqual([["South East", ["Ashford", "Dover", "Isle of Wight"]], ["South West", ["Bristol"]], ["Northern Ireland", ["Belfast"]], ["Scotland", ["Highland"]], ["Wales", ["Anglesey", "Cardiff"]], ["National parks", ["Peak District National Park"]], ["Development corporations", ["Ebbsfleet Development Corporation"]]]);
  });
  it("link to what is near, and not across the sea", () => {
    expect(nearby(place("ashford"), places).map((p) => p.id)).toEqual(["dover", "ebbsfleet-development-corporation"]);
    expect(nearby(place("belfast"), places)).toEqual([]);
  });
});

describe("the guidance typed in", () => {
  it("links only to secure addresses, and covers councils with a page", () => {
    for (const [id, g] of Object.entries({ ...GUIDANCE, general: GENERAL })) for (const [url] of JSON.stringify(g).matchAll(/https?:[^"\\]+/g)) expect(url, id).toMatch(/^https:/);
  });
  it("names every reason a refusal can be sorted under", () => {
    for (const x of [decisions.homes, decisions.others]) for (const [k] of x.kinds) expect(REASONS[k]).toBeTruthy();
  });
});

describe("what search engines are told", () => {
  it("opens the pages and closes the data they fetch, which holds addresses", () => {
    expect(ROBOTS).toBe("User-agent: *\nAllow: /\nAllow: /planning-guide/*.\nDisallow: /planning-guide/\n\nSitemap: https://planning.edau.uk/sitemap.xml\n");
    expect(robots()).toMatchObject({ rules: [{ userAgent: "*", allow: "/", disallow: ["/api/"] }] });
  });
  it("lists every page once, with the day it was read", () => {
    const xml = sitemap(places);
    expect(xml.match(/<loc>/g)).toHaveLength(places.length + 1);
    expect(xml).toContain("<url><loc>https://planning.edau.uk/cardiff</loc><lastmod>2026-12-24</lastmod></url>");
  });
  it("is told a missing page is missing", () => {
    expect(missingPage(css)).toContain('<meta name="robots" content="noindex">');
  });
});

describe("planning.edau.uk", () => {
  const go = (path: string, host = "planning.edau.uk") => {
    const res = proxy(new NextRequest(`https://${host}${path}`, { headers: { host } }));
    const to = res.headers.get("x-middleware-rewrite") ?? res.headers.get("location");
    return `${res.status} ${to ? to.replace(`https://${host}`, "") : "as asked"}`;
  };
  it("serves the guide and nothing else of this site", () => {
    expect(go("/")).toBe("200 /planning-guide");
    expect(go("/cardiff")).toBe("200 /planning-guide/council/cardiff");
    expect(go("/robots.txt")).toBe("200 /planning-guide/robots");
    expect(go("/sitemap.xml")).toBe("200 /planning-guide/sitemap");
    expect(go("/planning-guide/cardiff")).toBe("200 as asked");
    expect(go("/Cardiff")).toBe("308 /cardiff");
    for (const path of ["/cardiff/meetings", "/api/v1/councils", "/en", "/planning-guide", "/planning-guide/council/cardiff"]) expect(go(path)).toMatch(/^200 \/planning-guide\/council\/(-|en|planning-guide)$/);
  });
  it("keeps the guide off this site's own address when live", () => {
    const was = process.env.VERCEL_ENV;
    process.env.VERCEL_ENV = "production";
    try {
      expect(go("/planning-guide", "www.opencouncils.com")).toBe("200 /en/planning-guide");
      expect(go("/planning-guide/council/cardiff", "www.opencouncils.com")).toBe("200 /en/planning-guide/council/cardiff");
      expect(go("/cardiff", "www.opencouncils.com")).toBe("200 /en/cardiff");
    } finally {
      if (was === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = was;
    }
  });
});

it("fill complains about a slot with nothing to put in it, and about words with nowhere to go", () => {
  expect(fill("{{a}} b", { a: "$1" })).toBe("$1 b");
  expect(() => fill("{{a}}", {})).toThrow("{{a}}");
  expect(() => fill("x", { a: "" })).toThrow("no place for a");
});
