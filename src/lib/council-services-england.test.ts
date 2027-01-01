import { describe, expect, it } from "vitest";
import { CURRENT_COUNCILS, registerEntry } from "@data/curated/councils";
import { SERVICES } from "@data/curated/service-figures";
import { ENGLAND_NOTES, ENGLISH_GAPS, ENGLISH_MEASURES, ENGLISH_SPENDING_LINES, ENGLISH_SURVEYS, NOT_A_LANDLORD, TWO_TIERS, type Beside } from "@data/curated/service-figures-england";
import type { EnglandServicesState, ReadEnglandFigure } from "../../pipeline/jobs/council-services-england";
import type { NationFigures } from "../../pipeline/jobs/planning-figures";
import type { RegulatorsState } from "../../pipeline/jobs/regulators";
import { runs, type EnglandValue } from "../../pipeline/sources/service-figures-england";
import { englishCouncilServices } from "./council-services-england";

const english = CURRENT_COUNCILS.filter((c) => c.nation === "England");
const PERIODS = { "school-year": ["2025/26", "2024/25"], year: ["2025-26", "2024-25"], "year-end": ["2025-26", "2024-25"], day: ["20260630", "20250630"] } as const;

/** A figure of 50 for every council that runs the service, 40 the year before, beside England's 52 and 51. */
const read = (tier: "county" | "district", periods: readonly [string, string | null], over: Record<string, Partial<EnglandValue> | null> = {}): ReadEnglandFigure => {
  const councils = Object.fromEntries(runs(tier).map((id) => [id, { now: 50.04, then: 40, beside: "england" as Beside | null, ...over[id] }]));
  for (const [id, v] of Object.entries(over)) if (v === null) delete councils[id];
  return { period: periods[0], before: periods[1], beside: { england: [52.2, periods[1] ? 51 : null] }, councils, readAt: "2026-12-24T19:00:00.000Z" };
};
const money = (tier: "county" | "district", over: Record<string, Partial<EnglandValue>> = {}): ReadEnglandFigure => ({
  ...read(tier, ["2025-26", null], Object.fromEntries(runs(tier).map((id) => [id, { now: 20.4, then: null, beside: registerEntry(id)!.kind as Beside, gross: 30.6, ...over[id] }]))),
  beside: Object.fromEntries(["county", "district", "unitary", "metropolitan", "london-borough", "city-corporation"].map((k) => [k, [25.6, null]])),
});
const services: EnglandServicesState = {
  updatedAt: "2026-12-24T19:00:00.000Z",
  figures: {
    ...Object.fromEntries(ENGLISH_MEASURES.map((m) => [m.key, read(m.tier, PERIODS[m.period])])),
    ...Object.fromEntries(ENGLISH_SURVEYS.map((m) => [m.key, read(m.tier, ["2025-26", "2024-25"], { kent: { now: 63.6, margin: 4.9 } })])),
    "roads-a": read("county", ["2025-26", "2024-25"], { slough: { now: null, then: 7, beside: "england" }, nottinghamshire: { now: 4, then: null, beside: null, note: "other-method" } }),
    "roads-minor": read("county", ["2025-26", "2024-25"], { cambridgeshire: { then: null, note: "other-method-before" } }),
    tenants: read("district", ["2025-26", null], { adur: { beside: "landlord" }, bromsgrove: null }),
    "homes-not-decent": read("district", ["2025-26", null], { bromsgrove: null }),
  },
  spending: {
    ...Object.fromEntries(ENGLISH_SPENDING_LINES.map((l) => [l.key, money(l.tier)])),
    "spend-roads": money("county", { "blackburn-with-darwen": { now: 0.09, gross: 28.13 }, dudley: { now: null, gross: undefined } }),
    "spend-streets": money("district", { havant: { now: null, gross: undefined, note: "nothing-entered" } }),
  },
};
const planning = {
  page: "https://www.gov.uk/planning",
  from: "2025-10-01",
  to: "2026-09-30",
  total: { all: [870, 130], time: [500, 400, 100] },
  authorities: [{ id: "ashfield", name: "Ashfield", all: [84, 16], time: [60, 34, 6] }],
} as unknown as NationFigures;
const regulators: RegulatorsState = {
  cqc: { readAt: "2026-12-24T12:00:00.000Z", councils: { kent: { rating: "requires improvement", url: "https://www.cqc.org.uk/kent", published: "2025-05-16", seen: "2026-12-20" }, slough: { rating: "good", url: "https://www.cqc.org.uk/slough" } } },
  ofsted: { readAt: "2026-12-24T12:00:00.000Z", asAt: "2026-03-31", page: "https://www.gov.uk/ofsted", councils: { slough: { judgement: "Requires improvement to be good", rating: "requires improvement", inspected: "2025-01-14", published: null, url: null } } },
  bestValue: { readAt: "2026-12-24T12:00:00.000Z", councils: { ashfield: [{ title: "Ashfield District Council: Best Value Notice", url: "https://www.gov.uk/ashfield", updated: "2026-12-09" }] } },
  interventions: { readAt: "2026-12-24T12:00:00.000Z", councils: { nottinghamshire: { kind: "inspection", title: "Inspection", url: "https://www.gov.uk/nottinghamshire", updated: "2026-11-02" }, croydon: { kind: "intervention", title: "Croydon", url: "https://www.gov.uk/croydon", updated: "2026-11-25" } } },
};
const rows = englishCouncilServices(CURRENT_COUNCILS, { services, planning, regulators });
const of = (council: string) => rows.find((r) => r.council === council)!;
const service = (council: string, id: string) => of(council).services.find((s) => s.service === id)!;
const figure = (council: string, id: string, key: string) => service(council, id).figures.find((f) => f.key === key)!;

describe("England's list of measures", () => {
  it("puts each one under a service, in the hands of the council that runs it", () => {
    const all = [...ENGLISH_MEASURES, ...ENGLISH_SPENDING_LINES, ...ENGLISH_SURVEYS];
    const ids = new Set<string>(SERVICES.map((s) => s.id));
    expect(all.filter((m) => !ids.has(m.service)).map((m) => m.key)).toEqual([]);
    expect(all.filter((m) => TWO_TIERS[m.service]?.run !== m.tier).map((m) => m.key)).toEqual([]);
    expect(new Set(all.map((m) => m.key)).size).toBe(all.length);
  });
});

describe("an English council's services", () => {
  it("are the same ones in the same order everywhere, each with something official or the reason there is nothing", () => {
    expect(rows.map((r) => r.council)).toEqual(english.map((c) => c.id));
    for (const r of rows) {
      expect(r.services.map((s) => s.service)).toEqual(SERVICES.map((s) => s.id));
      for (const s of r.services) expect(s.gap === null, `${r.council} ${s.service}`).toBe(s.figures.length + s.surveys.length + s.judgements.length > 0);
    }
    expect(service("slough", "leisure").gap?.text).toBe(ENGLISH_GAPS.leisure);
    expect([of("slough").survey, of("slough").noSurvey]).toEqual([null, null]);
  });

  it("puts what the county council runs under its name on a district's page, with the county's own figures", () => {
    const [care, roads, housing, schools] = ["social-care", "roads", "housing", "schools"].map((id) => service("ashford", id));
    expect(care.runBy).toEqual({ council: "kent", councilName: "Kent County Council" });
    expect(care.surveys[0]).toMatchObject({ value: 64, nation: 52, beside: "England", margin: 5 });
    expect(care.judgements[0]).toMatchObject({ by: "Care Quality Commission", words: "Requires improvement", when: "Latest assessment published 16 May 2025.", url: "https://www.cqc.org.uk/kent" });
    expect(care.spending[0]).toMatchObject({ beside: "All county councils" });
    expect(roads.runBy?.council).toBe("kent");
    expect(schools.runBy?.council).toBe("kent");
    expect(schools.figures.map((f) => f.key)).toEqual(["persistent-absence", "expected-standard-11", "english-maths-19"]);
    expect(schools.figures[1]).toMatchObject({ value: 50, nation: 52, beside: "England", when: "2025/26 school year", before: { when: "2024/25 school year", value: 40, nation: 51 } });
    expect(housing.runBy).toBeNull();
    expect(service("ashford", "waste").remarks).toEqual(["Kent County Council is responsible for getting rid of the waste once it has been collected, and for the recycling centres."]);
    expect(service("ashford", "waste").spending[0].beside).toBe("All district councils");
  });

  it("says who runs a service that the county council doesn't, and has no figures for it", () => {
    const housing = service("kent", "housing");
    expect(housing).toMatchObject({ runBy: null, figures: [], surveys: [], spending: [], gap: { text: "District councils run this service in Kent." } });
    expect(service("kent", "leisure").remarks).toEqual(["Kent County Council is responsible for the libraries."]);
    expect(service("kent", "roads").figures.length).toBeGreaterThan(0);
    expect(service("kent", "economy").gap?.text).toBe(ENGLISH_GAPS.economy);
    for (const id of ["kent", "ashford"]) expect(service(id, "economy")).toMatchObject({ runBy: null, remarks: ["Kent County Council and the district councils there all do some of this."] });
  });

  it("has one council for everything, and nothing about a county, elsewhere", () => {
    for (const id of ["slough", "barnsley", "camden", "city-of-london"]) {
      expect(of(id).services.filter((s) => s.runBy || s.remarks.length)).toEqual([]);
    }
  });
});

describe("one figure", () => {
  it("is rounded as it is shown, beside England's and the year before", () => {
    expect(figure("slough", "waste", "recycling")).toMatchObject({ value: 50, nation: 52.2, beside: "England", when: "April 2025 to March 2026", before: { when: "April 2024 to March 2025", value: 40, nation: 51 } });
    expect(figure("slough", "housing", "temporary-accommodation")).toMatchObject({ unit: "per-1000", when: "30 June 2026", before: { when: "30 June 2025" } });
    expect(figure("slough", "housing", "homes-not-decent")).toMatchObject({ when: "31 March 2026", before: null });
  });

  it("says which of the Department's two figures for England stands beside the tests at 11", () => {
    expect(figure("slough", "schools", "expected-standard-11").explain).toContain("England's figure is worked out the same way as a council's, so it can be a point away from the Department for Education's headline");
  });

  it("is a gap beside England's figure where the council has none", () => {
    expect(figure("slough", "roads", "roads-a")).toMatchObject({ value: null, nation: 52, beside: "England", before: { value: 7, nation: 51 } });
  });

  it("stands alone, with the reason, where the publisher says not to compare it", () => {
    expect(figure("nottinghamshire", "roads", "roads-a")).toMatchObject({ value: 4, nation: null, beside: null, before: null, note: ENGLAND_NOTES["other-method"] });
    const minor = figure("cambridgeshire", "roads", "roads-minor");
    expect(minor.before).toMatchObject({ value: null, nation: 51 });
    expect(minor.note).toContain(ENGLAND_NOTES["other-method-before"]);
    expect(minor.note).toContain("Councils check these roads in different ways");
  });

  it("leaves out a landlord's figures for a council with too few homes, and says why", () => {
    const housing = service("bromsgrove", "housing");
    expect(housing.surveys).toEqual([]);
    expect(housing.figures.map((f) => f.key)).not.toContain("homes-not-decent");
    expect(housing.remarks).toEqual([NOT_A_LANDLORD]);
    expect(service("adur", "housing").remarks).toEqual([]);
  });

  it("works out planning decisions made on time, and leaves a gap for a council missing a quarter", () => {
    expect(figure("ashfield", "planning", "planning-approved")).toMatchObject({ value: 84, nation: 87, when: "October 2025 to September 2026" });
    expect(figure("ashfield", "planning", "planning-in-time")).toMatchObject({ value: 94, nation: 90 });
    expect(figure("slough", "planning", "planning-in-time")).toMatchObject({ value: null, nation: 90 });
  });
});

describe("spending", () => {
  it("comes with what was spent before income, so that a very low sum can be understood", () => {
    expect(service("blackburn-with-darwen", "roads").spending[0]).toMatchObject({ value: 0.09, beforeIncome: 28, nation: 26, beside: "All unitary councils", before: null });
    expect(service("dudley", "roads").spending[0]).toMatchObject({ value: null, beforeIncome: null, nation: 26 });
    const streets = service("havant", "waste").spending.find((s) => s.key === "spend-streets")!;
    expect(streets.value).toBeNull();
    expect(streets.note).toContain(ENGLAND_NOTES["nothing-entered"]);
  });
});

describe("what the inspectors and the Government say", () => {
  it("is in their words, beside how many councils have each rating", () => {
    const [adults, children] = service("slough", "social-care").judgements;
    expect(adults).toMatchObject({ words: "Good", when: "On the Commission's site on 24 December 2026." });
    expect(adults.councils).toEqual([
      { words: "Outstanding", councils: 0 },
      { words: "Good", councils: 1 },
      { words: "Requires improvement", councils: 1 },
      { words: "Inadequate", councils: 0 },
    ]);
    expect(children).toMatchObject({ words: "Requires improvement to be good", when: "Inspected 14 January 2025. From Ofsted's list of 31 March 2026.", url: "https://www.gov.uk/ofsted" });
  });

  it("says so where a council hasn't been rated", () => {
    const [adults, children] = service("barnsley", "social-care").judgements;
    expect(adults).toMatchObject({ words: null, when: "No report found on the Commission's site, last checked on 24 December 2026.", url: "https://www.cqc.org.uk/search/content/7263" });
    expect(children).toMatchObject({ words: null, when: "Not on Ofsted's list of 31 March 2026." });
  });

  it("names the council the Government has acted on, the county's included", () => {
    expect(of("ashfield").oversight.map((o) => [o.council, o.kind, o.text])).toEqual([
      ["ashfield", "notice", "The Government has given Ashfield District Council a Best Value Notice."],
      ["nottinghamshire", "inspection", "The Government has ordered an inspection of Nottinghamshire County Council."],
    ]);
    expect(of("croydon").oversight.map((o) => o.text)).toEqual(["The Government has stepped in at the London Borough of Croydon."]);
    expect(of("slough").oversight).toEqual([]);
  });

  it("is left out when nothing is held", () => {
    const bare = englishCouncilServices(CURRENT_COUNCILS, { services: { updatedAt: "", figures: {}, spending: {} }, planning: undefined, regulators: null });
    expect(bare.flatMap((r) => r.services).filter((s) => s.gap === null || s.figures.length || s.judgements.length)).toEqual([]);
  });
});
