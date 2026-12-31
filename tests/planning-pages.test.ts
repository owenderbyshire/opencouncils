/**
 * The planning guide's pages, made from small made-up figures. Search engines read them, so they hold what those may
 * read: a page for every council, counts only, and never a single application.
 */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Approval, Time } from "@/components/planning-guide/chances";
import { GuideFront } from "@/components/planning-guide/front";
import Figures from "@/components/planning-guide/figures";
import { Elsewhere, PlanAndAppeal, Steps } from "@/components/planning-guide/next-steps";
import { figuresFor, PlaceGuide } from "@/components/planning-guide/place";
import { HomeWhy, RecentDecisions, SchemesWhy, Search, Themes } from "@/components/planning-guide/refusals";
import { counted, KIND, type Shown } from "@/components/planning-guide/shown";
import { Unknowns } from "@/components/planning-guide/unknowns";
import { planningFiguresMessages } from "@/i18n/messages/planning-figures";
import { fill } from "@/lib/fill";
import { councilGuide, type GuideApp } from "@/lib/planning-guide";
import { councilPlanning, countsOf, placeGroups, placeSays, type PlaceFacts } from "@/lib/planning-pages";
import { byGroup, guidePlaces, nearby, placeSaid, saidName, theName, whereName } from "@/lib/planning-places";
import { projectsFor, type ProjectId } from "@/lib/planning-projects";
import { GENERAL, GUIDANCE } from "@/planning-guide/guidance";
import type { AuthorityFigures } from "../pipeline/sources/planning-figures";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("next/navigation", async (real) => ({ ...(await real<object>()), useRouter: () => ({ push: () => {} }) }));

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
const granted = { state: "Permitted", decision: "Granted" };
const REASON = "The extension would harm the character of 9 Example Lane, contrary to policy HOU8.";
const decisions = councilGuide([app(1), app(2, granted), app(3, { description: "Erection of 3 dwellings" })], { "EX/1/26": { reasons: [REASON] }, "EX/3/26": { reasons: ["No drainage report was sent."] } }, "2026-12-22");
const counts = countsOf(decisions);
/** Ten home extensions approved, and as many more whose outcome the records leave out. */
const patchy = (blank: number) => councilGuide([...Array(10 + blank)].map((_, i) => app(i, i < 10 ? granted : { state: null, decided: null, decision: null })), null, "2026-12-22");
const facts = (id: string, more: Partial<PlaceFacts> = {}): PlaceFacts => {
  const p = place(id);
  const f = p.nation === "scotland" ? null : figures[p.nation];
  return {
    figures: f && { from: f.from, to: f.to, page: f.page, total: f.total, own: f.authorities.find((x) => x.id === id) ?? null },
    appeals: { from: "2025-11-01", to: "2026-10-31", page: "https://example.org/appeals", england: { homes: [34, 66], others: [31, 69] }, own: null },
    plans: { page: "https://example.org/plans", readAt: "2026-12-23T08:00:00Z", own: null },
    decisions: p.decisions ? { ...counts, why: p.register } : null,
    ...more,
  };
};

const html = (node: ReactNode) => renderToStaticMarkup(node).replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
/** What a reader sees of it. */
const words = (markup: string) => markup.replace(/<\/?(a|strong)( [^>]*)?>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const page = (id: string, more: Partial<PlaceFacts> = {}) => html(createElement(PlaceGuide, { place: place(id), facts: facts(id, more), places }));
const seen = (id: string, more: Partial<PlaceFacts> = {}) => words(page(id, more));

describe("a council's page in the planning guide", () => {
  it("has a title and a description of its own", () => {
    expect(placeSays(place("ashford"), facts("ashford"))).toMatchObject({
      metaTitle: "Planning permission in Ashford: approval rates and decision times",
      lead: "Ashford decided 958 planning applications in the year to September 2026 and approved 90% of them. See what gets approved, how long it takes, why applications are refused, what it costs and what to do first, before you pay for drawings or buy a site.",
    });
    expect(placeSays(place("belfast"), facts("belfast")).metaTitle).toBe("Planning permission in Belfast: approval rates");
  });
  it("shows counts and reasons, and no single application, address or council record", () => {
    expect(seen("ashford")).toContain("Home extensions 1 1");
    expect(seen("ashford")).toContain("1 home project was refused. We could read the reasons for it.");
    const sent = page("ashford") + JSON.stringify(figuresFor(place("ashford"), facts("ashford"), places), (key, value) => (key === "plan" ? null : value));
    for (const x of ["Example Lane", "EX/1/26", "Example Ward", "https://example.org/1"]) expect(sent).not.toContain(x);
  });
  it("leaves nothing unfilled, and has one main heading, on any kind of page", () => {
    for (const p of places) {
      const text = JSON.stringify(placeSays(p, facts(p.id))) + seen(p.id);
      expect(text, p.id).not.toMatch(/undefined|NaN|null|[{}]\w|\]\(/);
      expect(page(p.id).match(/<h1/g), p.id).toHaveLength(1);
    }
  });
  it("says that refusals take longer where the recent decisions are all we hold, in Scotland", () => {
    const later = /Refusals often take longer than approvals, so more may follow/;
    expect(seen("highland")).toMatch(later);
    for (const id of ["ashford", "cardiff"]) expect(seen(id), id).not.toMatch(later);
  });
  it("says why there is no typical time: records that leave too much out, or too few decisions", () => {
    const held = (x: ReturnType<typeof councilGuide>) => seen("highland", { decisions: countsOf(x) });
    expect(held(patchy(3))).toContain("Home extensions 10 0 Not known");
    expect(held(patchy(1))).toContain("Home extensions 10 0 50 days");
    expect(held(decisions)).toContain("Home extensions 1 1 Too few to say");
  });
  it("counts notices of larger extensions apart, in England, once ten or more have been answered", () => {
    const notice = (i: number, no = false): GuideApp => app(i, { description: "Single storey rear extension, maximum height 3m, eaves 3m", type: "Outline", decided: "2026-08-06", ...(no ? { decision: "Prior Approval Refused" } : { state: "Permitted", decision: "Prior Approval Not Required" }) });
    const of = (n: number, refused: number) => countsOf(councilGuide([app(900, granted), ...[...Array(n)].map((_, i) => notice(i, i < refused))], null, "2026-12-22"));
    const told = words(page("ashford", { decisions: of(12, 3) }));
    expect(told).toContain("Some larger rear extensions need only a notice to the council, which has 42 days to say no. We count those apart: 9 could go ahead and 3 were refused. Half were answered within 36 days.");
    expect(told).toContain("Home extensions 1 0");
    expect(words(page("ashford", { decisions: of(12, 0) }))).toContain("12 could go ahead and none were refused");
    expect(words(page("ashford", { decisions: of(12, 1) }))).toContain("11 could go ahead and 1 was refused");
    expect(page("ashford", { decisions: of(9, 3) })).not.toContain("only a notice");
    expect(page("cardiff", { decisions: of(12, 3) })).not.toContain("only a notice");
    // They are still somebody's home project, so why they were refused stays with the others.
    expect(of(12, 3).homes.refused).toBe(3);
    expect(of(12, 3).others.refused).toBe(0);
  });
  it("says that our days and the normal limit start on different days, where the two stand side by side and ours come from UK PlanIt", () => {
    const clock = "We count the days from when an application was logged. The normal limit runs from when it was complete, which can be later.";
    expect(page("dover", { decisions: { ...counts, why: false } })).toContain(clock);
    // Ashford's register gives us the day an application was complete, Highland has no official times and Dover no records.
    for (const id of ["ashford", "highland", "dover"]) expect(seen(id)).not.toContain(clock);
  });
  it("never rounds away an exception, or gives a share of nothing", () => {
    expect(seen("dover")).toContain("Dover decided 5 planning applications in the year to September 2026 and approved all of them.");
    expect(seen("dover")).toContain("Ten homes or more None decided");
    const close = facts("dover");
    close.figures!.own = some("dover", "Dover", { all: [999, 1] });
    expect(placeSays(place("dover"), close).lead).toContain("approved over 99% of them");
  });
  it("gives England's rules to England alone, and sets a council beside its own nation only", () => {
    expect(seen("ashford")).toContain("The national fee is £575");
    for (const id of ["cardiff", "belfast", "highland"]) expect(seen(id)).not.toMatch(/£|England/);
    expect(seen("cardiff")).toContain("Across Wales it was 90%.");
  });
  it("counts appeals in words that fit one, none or many", () => {
    const appeals = (homes: [number, number], others: [number, number]) => seen("dover", { appeals: { ...facts("dover").appeals!, own: { homes, others } } });
    expect(appeals([4, 13], [0, 1])).toContain("In Dover, 4 of 17 appeals about home projects were allowed, and the one appeal about other planning applications was dismissed in the year.");
    expect(appeals([0, 0], [1, 0])).toContain("In Dover, no appeals about home projects were decided, and the one appeal about other planning applications was allowed in the year.");
    expect(seen("dover")).toContain("We found no decided appeals in Dover in the year.");
  });
  it("offers no reasons where the council's register lists no decision notices", () => {
    const anglesey = seen("anglesey", { decisions: countsOf(councilGuide([app(1)], {}, "2026-12-22")) });
    expect(anglesey).toContain("Anglesey has refused 1 of the applications it received since 15 June 2026, leaving out tree work. We could not find the decision notices on its register, so we can't say why.");
    expect(anglesey).not.toMatch(/Read why others|From the council's own decision notices/);
    expect(seen("anglesey", { decisions: countsOf(councilGuide([app(1, granted)], {}, "2026-12-22")) })).not.toContain("Why applications are refused");
    expect(seen("dover")).not.toContain("Why applications are refused");
  });
  it("calls a park or a corporation what it is, and sends its readers to its own advice page", () => {
    const park = seen("peak-district-national-park");
    expect(park).toContain("Ask the park authority first");
    expect(park).toContain("The limits are tighter in a national park.");
    expect(park).toContain("A planning inspector can overturn the park authority's decision.");
    expect(page("peak-district-national-park")).toContain('href="https://www.peakdistrict.gov.uk/planning/advice/pre-application-advice"');
    for (const id of ["peak-district-national-park", "ebbsfleet-development-corporation"]) expect(page(id), id).not.toMatch(/\b([Tt]he|[Tt]his) council\b|find-local-council/);
    expect(seen("ashford")).toContain("Ask the council first");
  });
  it("gives a council's advice once where it is the same for every project", () => {
    const epping = { ...place("dover"), id: "epping-forest", name: "Epping Forest" };
    expect(words(html(createElement(PlaceGuide, { place: epping, facts: facts("dover"), places }))).match(/charges £250 an hour/g)).toHaveLength(1);
    expect(seen("ashford")).toContain("For one to four homes Ashford charges £574");
  });
  it("shows the Government's words as text, and links only to secure addresses", () => {
    const own = { adopted: [{ name: "A <b>plan</b> [here](https://example.org/x)", adopted: "2020-01-02", until: 2036, url: "javascript:alert(1)" }], coming: null };
    const dover = page("dover", { plans: { page: "https://example.org/plans", readAt: "2026-12-23T08:00:00Z", own } });
    expect(dover).toContain("A &lt;b&gt;plan&lt;/b&gt; [here](https://example.org/x), adopted on 2 January 2020, covering the years to 2036");
    expect(dover).not.toContain("javascript:");
  });
});

describe("the guide's front page", () => {
  const front = html(createElement(GuideFront, { facts: { figures, appeals: { ...facts("ashford").appeals!, readAt: "", councils: {} }, reasons: [decisions] }, places }));
  it("links to every council and park", () => {
    for (const p of places) expect(front).toContain(`href="/planning/${p.id}"`);
  });
  it("counts only the councils whose reasons we have read", () => {
    expect(words(front)).toContain("recent decisions for 4. For 1 of those, Ashford, we also read the reasons for refusal.");
    expect(placeGroups(places)[0].places).toEqual([["ashford", "Ashford"]]);
  });
  it("shows the national figures without any script", () => {
    expect(words(front)).toContain("90% of decisions were approvals: 861 out of 958.");
    expect(words(front)).toContain("Look and size 1");
  });
});

describe("the figures a reader opens on a council's page", () => {
  const show = (id: string, project: ProjectId, more: Partial<Shown> = {}): Shown => {
    const held = place(id).decisions ? { ...decisions, why: place(id).register } : null;
    return { ...figuresFor(place(id), facts(id), places), project, home: projectsFor("home").includes(project), kind: KIND[project], decisions: held, ...more };
  };
  const chances = (shown: Shown) => words(html([createElement(Approval, { key: 1, ...shown, recent: !shown.figures?.own || (!shown.figures.own[shown.kind] && !!counted(shown)) }), createElement(Time, { key: 2, ...shown })]));

  it("gives the official share and the legal limit, and says when too few were decided to tell", () => {
    expect(chances(show("ashford", "extension"))).toContain("95%");
    expect(chances(show("ashford", "extension"))).toContain("8 weeks");
    expect(chances(show("ashford", "major"))).toContain("13 weeks");
    expect(chances(show("ashford", "major"))).toContain("18 decisions");
    expect(chances(show("dover", "major"))).toContain("No figure Dover decided no schemes of ten homes or more in the year.");
  });
  it("says which day a typical time counts from: the day each was complete where we read the register ourselves", () => {
    const own = chances(show("ashford", "extension", { decisions: { ...patchy(0), why: true } }));
    expect(own).toContain("50 days Half of recent extensions in Ashford were decided within this time. It counts from the day each application was complete, and rests on 10 of them.");
    const planit = chances(show("highland", "extension", { decisions: patchy(0) }));
    expect(planit).toContain("It counts from the day the council logged them, and rests on 10 applications.");
    expect(planit).not.toContain("was complete, and rests");
  });
  it("says what became of notices after the figures for home extensions, and nowhere else", () => {
    const held = councilGuide([...Array(12)].map((_, i) => app(i, { description: "Prior approval for a larger home extension", type: "Outline", state: "Permitted", decision: "Prior Approval Not Required" })), null, "2026-12-22");
    expect(chances(show("ashford", "extension", { decisions: held }))).toContain("We count those apart: 12 could go ahead and none were refused.");
    for (const project of ["loft", "outbuilding", "new-homes", "change-of-use"] as const) expect(chances(show("ashford", project, { decisions: held }))).not.toContain("only a notice");
  });
  it("counts requests for permission in principle apart from new homes, in England, and says what they are", () => {
    const asked = (n: number, refused: number) =>
      councilGuide([app(900, { description: "Erection of 3 dwellings", ...granted }), ...[...Array(n)].map((_, i) => app(i, { description: "Permission in principle for up to 4 dwellings", type: "Outline", decided: "2026-08-06", ...(i < refused ? {} : granted) }))], null, "2026-12-22", undefined, true);
    const told = (id: string, ...x: [number, number]) => words(page(id, { decisions: countsOf(asked(...x)) }));
    expect(told("ashford", 12, 8)).toContain("Some people first ask for permission in principle, which settles only whether the land can have homes on it, and how many. The details need a second application. We count the first requests apart: 4 were given and 8 were refused. Half were answered within 36 days.");
    expect(told("ashford", 12, 8)).toContain("New homes 1 0");
    expect(told("ashford", 1, 1)).toContain("apart: none were given and 1 was refused.");
    expect(told("ashford", 1, 0)).toContain("apart: 1 was given and none were refused.");
    expect(told("ashford", 0, 0)).not.toContain("in principle");
    expect(told("cardiff", 12, 8)).not.toContain("in principle");
    expect(chances(show("ashford", "new-homes", { decisions: asked(12, 8) }))).toContain("We count the first requests apart: 4 were given and 8 were refused.");
    for (const project of ["extension", "loft", "outbuilding", "major", "change-of-use"] as const) expect(chances(show("ashford", project, { decisions: asked(12, 8) }))).not.toContain("in principle");
  });
  it("gives no typical time where the records leave out too many outcomes, and says so", () => {
    const why = (where: string) => `The records for too many recent extensions ${where} don't say what was decided, or when, so we can't give a typical time.`;
    expect(chances(show("highland", "extension", { decisions: patchy(3) }))).toContain(`No figure ${why("in Highland")}`);
    expect(chances(show("ashford", "extension", { decisions: patchy(3) }))).toContain(`8 weeks is the normal limit set in law. ${why("in Ashford")}`);
    expect(chances(show("ashford", "extension"))).toContain("We hold too few recent decisions of this kind in Ashford");
    expect(chances(show("dover", "extension"))).toContain("We have not read Dover's decisions");
  });
  it("counts what we hold where there is no official count, and never compares it", () => {
    const highland = chances(show("highland", "extension"));
    expect(highland).toContain("50%");
    expect(highland).not.toMatch(/Across|England/);
    expect(chances(show("cardiff", "change-of-use"))).not.toMatch(/NaN|undefined/);
  });
  it("gives the council's own reasons with each refusal, and searches them", () => {
    const why = words(html(createElement(HomeWhy, show("ashford", "extension"))));
    expect(why).toContain("Look and size 1");
    expect(words(html(createElement(RecentDecisions, show("ashford", "extension"))))).toContain(REASON);
    expect(words(html(createElement(Search, show("ashford", "new-homes"))))).toContain("No drainage report was sent.");
    expect(html(createElement(SchemesWhy, show("cardiff", "new-homes")))).toBe("");
  });
  it("leaves nothing unfilled, for any place and project", () => {
    for (const p of places)
      for (const project of [...projectsFor("home"), ...projectsFor("devel")])
        for (const more of [{}, { decisions: null }]) {
          const shown = show(p.id, project, more);
          const parts = [HomeWhy, SchemesWhy, Search, Themes, RecentDecisions, Steps, Elsewhere, Unknowns, ...(p.nation === "england" ? [PlanAndAppeal] : [])];
          const text = chances(shown) + parts.map((part) => words(html(createElement(part, shown)))).join(" ");
          expect(text, `${p.id} ${project}`).not.toMatch(/undefined|NaN|null|[{}]\w|\]\(/);
          if (p.nation !== "england") expect(text, p.id).not.toContain("£");
        }
  });
  it("calls a park or a corporation what it is there too", () => {
    const opened = (id: string, audience: "home" | "devel") => words(html(createElement(Figures, { ...figuresFor(place(id), facts(id), places), asked: { audience, project: null } })));
    expect(opened("peak-district-national-park", "home")).toContain("will the park authority say yes?");
    for (const id of ["peak-district-national-park", "ebbsfleet-development-corporation"])
      for (const audience of ["home", "devel"] as const) expect(opened(id, audience), id).not.toMatch(/\b([Tt]he|[Tt]his) council\b/);
    expect(opened("dover", "home")).toContain("will the council say yes?");
  });
});

describe("what a council's own page here says of its planning", () => {
  const of = (id: string) => councilPlanning(place(id), figures);
  it("gives the official year beside its own nation's, and leads to its page in the guide", () => {
    expect(of("ashford")).toEqual({
      path: "/planning/ashford",
      where: "in Ashford",
      shows: "what gets approved, how long it takes, why applications are refused, what it costs and what to do first",
      year: { to: "2026-09-30", approved: 861, refused: 97, share: "90%", nation: "England", nationShare: "90%", page: "https://example.org/figures", source: "the Government's planning statistics" },
    });
    expect(of("cardiff").year).toMatchObject({ nation: "Wales", source: "the Welsh Government's survey" });
  });
  it("promises only what the page there shows", () => {
    for (const p of places) expect(seen(p.id), p.id).toContain(`See ${of(p.id).shows}`);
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
    expect(["City of Bristol", "City of London", "Glasgow City", "Kingston upon Hull", "The Vale of Glamorgan", "Newry, Mourne and Down ", "Dorset Council"].map(saidName)).toEqual(["Bristol", "City of London", "Glasgow", "Hull", "Vale of Glamorgan", "Newry, Mourne and Down", "Dorset"]);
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
  it("links only to secure addresses", () => {
    for (const [id, g] of Object.entries({ ...GUIDANCE, general: GENERAL })) for (const [url] of JSON.stringify(g).matchAll(/https?:[^"\\]+/g)) expect(url, id).toMatch(/^https:/);
  });
  it("names every reason a refusal can be sorted under", () => {
    for (const x of [decisions.homes, decisions.others]) for (const [k] of x.kinds) expect(planningFiguresMessages.en.reasonNames[k]).toBeTruthy();
  });
});

it("a slot with nothing to put in it stays, to be seen", () => {
  expect(fill("{a} {b}", { a: "$1" })).toBe("$1 {b}");
});
