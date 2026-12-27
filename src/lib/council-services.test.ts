import { describe, expect, it } from "vitest";
import { CURRENT_COUNCILS } from "@data/curated/councils";
import { NO_SURVEY, RESIDENTS_SURVEYS, WITHHELD } from "@data/curated/residents-surveys";
import { SERVICES, WELSH_GAPS, WELSH_MEASURES, WELSH_SPENDING_LINES } from "@data/curated/service-figures";
import type { CouncilServicesState, ReadFigure } from "../../pipeline/jobs/council-services";
import type { NationFigures } from "../../pipeline/jobs/planning-figures";
import { councilServices, headlines, periodWords, rounded, span, SURVEY_HEADLINES } from "./council-services";

const welsh = CURRENT_COUNCILS.filter((c) => c.nation === "Wales");
const read = (period: string, before: string | null, over: Record<string, [number | null, number | null]> = {}): ReadFigure => ({
  period,
  before,
  wales: [68.38802, before ? 66.6 : null],
  councils: { ...Object.fromEntries(welsh.map((c) => [c.id, [50.04, before ? 49.96 : null] as [number | null, number | null]])), ...over },
  readAt: "2026-12-24T17:00:00.000Z",
});
const CODES = { "school-year": ["2025/26", "2024/25"], year: ["202425", "202324"], "year-end": ["202425", "202324"], day: ["20260930", "20250930"] } as const;
const state: CouncilServicesState = {
  updatedAt: "2026-12-24T17:00:00.000Z",
  figures: Object.fromEntries(WELSH_MEASURES.map((m) => [m.key, read(CODES[m.period][0], CODES[m.period][1], m.key === "attendance-primary" ? { powys: [null, 93] } : {})])),
  spending: Object.fromEntries(WELSH_SPENDING_LINES.map((l) => [l.key, read("202526", "202425", { cardiff: [106.07, 104.5] })])),
};
const pair = (a: number, b: number): [number, number] => [a, b];
const planning = { page: "https://www.gov.wales/survey", from: "2025-04-01", to: "2026-03-31", total: { all: pair(9000, 1000) }, authorities: [{ id: "cardiff", name: "Cardiff", all: pair(1700, 300) }] } as unknown as NationFigures;
const rows = councilServices(CURRENT_COUNCILS, state, planning);
const of = (council: string) => rows.find((r) => r.council === council)!;
const service = (council: string, id: string) => of(council).services.find((s) => s.service === id)!;

describe("the lists typed in by hand", () => {
  it("put every measure, line of spending, gap and answer under a service we show", () => {
    const ids = new Set<string>(SERVICES.map((s) => s.id));
    const used = [...WELSH_MEASURES.map((m) => m.service), ...WELSH_SPENDING_LINES.map((l) => l.service), ...Object.keys(WELSH_GAPS), ...RESIDENTS_SURVEYS.flatMap((s) => s.answers.map((a) => a.service))];
    expect(used.filter((s) => !ids.has(s))).toEqual([]);
    const keys = [...WELSH_MEASURES, ...WELSH_SPENDING_LINES].map((m) => m.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("hold surveys that could be true, one for each council, each with its own address", () => {
    const ids = welsh.map((c) => c.id);
    const councils = [...RESIDENTS_SURVEYS.map((s) => s.council), ...Object.keys(NO_SURVEY)];
    expect(councils.filter((c) => !ids.includes(c))).toEqual([]);
    expect(new Set(councils).size).toBe(councils.length);
    for (const s of RESIDENTS_SURVEYS) {
      expect(s.url, s.council).toMatch(/^https:\/\/\S+$/);
      expect(s.from <= s.to, s.council).toBe(true);
      expect(s.answers.length + s.overall.length, s.council).toBeGreaterThan(0);
      // The code is public, so a figure is typed in for each answer we give and for no other.
      const given = headlines(s);
      for (const a of s.answers) {
        expect(a.satisfied !== null || a.dissatisfied !== null, `${s.council} ${a.about}`).toBe(given.answers.includes(a));
        for (const v of [a.satisfied, a.dissatisfied]) if (v !== null) expect(v > 1 && v < 100, `${s.council} ${a.about}`).toBe(true);
        expect((a.satisfied ?? 0) + (a.dissatisfied ?? 0), `${s.council} ${a.about}`).toBeLessThanOrEqual(100);
      }
      for (const o of s.overall) {
        expect(o.yes !== null, `${s.council} ${o.question}`).toBe(given.overall.includes(o));
        expect((o.yes ?? 0) + (o.no ?? 0), `${s.council} ${o.question}`).toBeLessThanOrEqual(100);
      }
    }
  });

  it("say what each survey's publisher allows, and leave out any that has to be asked and hasn't agreed", () => {
    const held = new Map(RESIDENTS_SURVEYS.map((s) => [s.council, s]));
    expect(Object.keys(WITHHELD).filter((c) => !held.has(c))).toEqual([]);
    for (const { council, terms } of RESIDENTS_SURVEYS) {
      expect(terms.url, council).toMatch(/^https:\/\/\S+$/);
      expect(terms.readOn, council).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(terms.says.length, council).toBeGreaterThan(10);
      // "asked to stop" can be said of any of them, so only the two reasons that come from the terms are tied to them.
      const why = WITHHELD[council];
      if ((terms.reuse === "ask" || terms.reuse === "unread") && !terms.agreed) expect(why, council).toBeDefined();
      if (why === "ask" || why === "unread") expect(why, council).toBe(terms.reuse);
    }
  });
});

describe("a council's services", () => {
  it("are the same ones in the same order for every Welsh council, each with a figure or the reason there is none", () => {
    expect(rows.map((r) => r.council)).toEqual(welsh.map((c) => c.id));
    for (const r of rows) {
      expect(r.services.map((s) => s.service)).toEqual(SERVICES.map((s) => s.id));
      for (const s of r.services) expect(Boolean(s.figures.length) !== Boolean(s.gap), `${r.council} ${s.service}`).toBe(true);
    }
    expect(service("cardiff", "roads").gap?.source?.url).toContain("road-lengths-and-conditions");
  });

  it("set each figure beside Wales and the year before, and keep a gap as a gap", () => {
    expect(service("cardiff", "waste").figures[0]).toMatchObject({
      key: "recycling",
      when: "April 2024 to March 2025",
      value: 50,
      nation: 68.4,
      before: { when: "April 2023 to March 2024", value: 50, nation: 66.6 },
      target: { label: "The target set in law for 2024-25", value: 70 },
    });
    expect(service("powys", "schools").figures.find((f) => f.key === "attendance-primary")).toMatchObject({ value: null, nation: 68.4, before: { value: 93 } });
    expect(service("cardiff", "waste").spending[0]).toMatchObject({ label: "Rubbish and recycling", when: "April 2025 to March 2026", value: 106, before: { value: 105 }, note: null });
  });

  it("keep a sum under £1 to the penny, so it never reads as nothing, and say what a line leaves out", () => {
    const small = councilServices(CURRENT_COUNCILS, { ...state, spending: { "spend-streets": read("202526", "202425", { flintshire: [0.4921, 0.5588], conwy: [-0.004, -5.047] }) } }, undefined);
    const streets = (council: string) => small.find((r) => r.council === council)!.services.find((s) => s.service === "waste")!.spending[0];
    expect(streets("flintshire")).toMatchObject({ value: 0.49, before: { value: 0.56 }, note: expect.stringContaining("roads budget") });
    expect(streets("conwy").before!.value).toBe(-5);
  });

  it("show a target only with the year it was set for", () => {
    const later = councilServices(CURRENT_COUNCILS, { ...state, figures: { recycling: read("202526", "202425") } }, undefined);
    expect(later[0].services.find((s) => s.service === "waste")!.figures[0].target).toBeNull();
  });

  it("take planning from the official survey, with a gap for a council that is missing a quarter", () => {
    expect(service("cardiff", "planning").figures).toMatchObject([{ key: "planning-approved", when: "April 2025 to March 2026", value: 85, nation: 90 }]);
    expect(service("newport", "planning").figures).toMatchObject([{ value: null, nation: 90 }]);
    expect(councilServices(CURRENT_COUNCILS, state, undefined)[0].services.find((s) => s.service === "planning")!.gap).not.toBeNull();
  });
});

describe("what residents said", () => {
  it("sits beside the service it is about, in whole numbers out of 100", () => {
    expect(service("ceredigion", "schools").residents).toEqual([{ about: "Education", satisfied: 24, dissatisfied: 38, who: null }]);
    expect(of("ceredigion").survey).toMatchObject({ when: "1 August to 31 October 2024", responses: 1961, dontKnow: "counted", overall: expect.arrayContaining([{ question: "runs", yes: 9, no: 82 }]) });
    // 487 of the 1,910 people Neath Port Talbot counts: 25.497, which is 25 and not 26.
    const social = RESIDENTS_SURVEYS.find((s) => s.council === "neath-port-talbot")!.answers.find((a) => a.service === "social-care")!;
    expect(rounded(social.dissatisfied, 0)).toBe(25);
  });

  it("is at most five answers, by one rule that never looks at what they say, with the rest counted", () => {
    const answer = (service: "schools" | "roads" | "waste", about: string, satisfied: number, who?: string) => ({ service, about, satisfied, dissatisfied: null, ...(who ? { who } : {}) });
    const made = (yes: number) => ({
      answers: [answer("waste", "Bins", yes), answer("roads", "Roads", yes), answer("roads", "Pavements", yes), answer("schools", "Their child's school", yes, "Only parents"), answer("schools", "Schools", yes)],
      overall: [{ question: "trust" as const, yes, no: null }, { question: "value" as const, yes, no: null }, { question: "runs" as const, yes, no: null }],
    });
    for (const yes of [3, 97]) {
      const { overall, answers, leftOut } = headlines(made(yes));
      expect([overall.map((o) => o.question), answers.map((a) => a.about), leftOut]).toEqual([["runs", "value"], ["Bins", "Roads", "Schools"], 3]);
    }
    const few = headlines({ ...made(50), answers: [answer("roads", "Roads", 50)] });
    expect([few.overall.map((o) => o.question), few.answers.length, few.leftOut]).toEqual([["runs", "value", "trust"], 1, 0]);

    for (const r of rows.filter((x) => x.survey)) {
      const given = r.services.flatMap((s) => s.residents);
      const all = RESIDENTS_SURVEYS.find((s) => s.council === r.council)!;
      expect(given.length + r.survey!.overall.length, r.council).toBeLessThanOrEqual(SURVEY_HEADLINES);
      expect(given.length + r.survey!.overall.length + r.survey!.answersLeftOut, r.council).toBe(all.answers.length + all.overall.length);
      for (const s of r.services) expect(s.residents.length + s.answersLeftOut, `${r.council} ${s.service}`).toBe(all.answers.filter((a) => a.service === s.service).length);
    }
  });

  it("names an open licence only where the council gives one", () => {
    expect(Object.fromEntries(rows.filter((r) => r.survey).map((r) => [r.council, r.survey!.licence]))).toEqual({
      bridgend: "Open Government Licence v3.0",
      carmarthenshire: "Open Government Licence v3.0",
      ceredigion: null,
      gwynedd: null,
    });
  });

  it("is left out where the council has to be asked first, with the reason and where to read it", () => {
    for (const council of Object.keys(WITHHELD)) {
      const r = of(council);
      expect(r.survey, council).toBeNull();
      expect(r.services.flatMap((s) => s.residents), council).toEqual([]);
      expect(r.services.reduce((n, s) => n + s.answersLeftOut, 0), council).toBe(0);
    }
    expect(of("powys").noSurvey).toEqual({
      text: "The council has published what residents told its own survey, 21 October to 13 December 2024. Its terms ask for permission before anyone else publishes the answers, so we don't show them here.",
      url: expect.stringContaining("powys.moderngov.co.uk"),
      lookedOn: "2026-12-27",
    });
    expect(of("cardiff").noSurvey!.text).toContain("We haven't been able to read its terms");
  });

  it("says why there is none, and when we looked", () => {
    expect(of("flintshire")).toMatchObject({ survey: null, noSurvey: { text: expect.stringContaining("fewer than 1 in 100"), url: expect.stringContaining("flintshire.gov.uk"), lookedOn: "2026-12-24" } });
    expect(of("wrexham").noSurvey).toMatchObject({ url: null, text: "We found no published results of a survey asking residents about the council's services." });
    for (const r of rows) expect(Boolean(r.survey) !== Boolean(r.noSurvey), r.council).toBe(true);
  });
});

it("puts periods into words", () => {
  expect([periodWords("2025/26", "school-year"), periodWords("202425", "year"), periodWords("199900", "year"), periodWords("202425", "year-end"), periodWords("20260930", "day")]).toEqual([
    "2025/26 school year",
    "April 2024 to March 2025",
    "April 1999 to March 2000",
    "31 March 2025",
    "30 September 2026",
  ]);
  expect([span("2025-09-23", "2025-10-31"), span("2024-09", "2024-11"), span("2025", "2025"), span("2025-10", "2026-01")]).toEqual(["23 September to 31 October 2025", "September to November 2024", "2025", "October 2025 to January 2026"]);
});

it("never ranks, scores or judges a council in its own words", () => {
  const ours = JSON.stringify([SERVICES, WELSH_MEASURES.map((m) => [m.label, m.explain, m.note]), WELSH_SPENDING_LINES, WELSH_GAPS, rows[0].spendingAbout]);
  expect(ours).not.toMatch(/—|\brank|\bworst\b|\bbest\b(?! results)|\bfailing\b|\bleague\b|\bpoor(ly)?\b|\bperform/i);
});
