import { registerEntry, type RegisterEntry } from "../../data/curated/councils";
import { SERVICES, type ServiceId, type ServicePeriod } from "../../data/curated/service-figures";
import {
  BESIDE,
  ENGLAND_NOTES,
  ENGLAND_SPENDING_SOURCE,
  ENGLISH_GAPS,
  ENGLISH_MEASURES,
  ENGLISH_SPENDING_LINES,
  ENGLISH_SURVEYS,
  NOT_A_LANDLORD,
  TWO_TIERS,
  type Beside,
} from "../../data/curated/service-figures-england";
import type { EnglandServicesState } from "../../pipeline/jobs/council-services-england";
import type { NationFigures } from "../../pipeline/jobs/planning-figures";
import type { RegulatorsState } from "../../pipeline/jobs/regulators";
import type { Rating } from "../../pipeline/sources/regulators";
import type { EnglandFigure } from "../../pipeline/sources/service-figures-england";
import { approved, day, periodWords, pounds, rounded, span, type Council, type CouncilServices, type Judgement, type ServiceFigure, type ServiceRow, type UsersSurvey } from "./council-services";

/**
 * England's rows of council services (council-services.ts). Much of England has a county council and district councils
 * for the same place. A district's row shows the services its county council runs too, under the county council's name.
 */

/** What a council's figure is set beside. A gap still has the other figure next to it. */
function besideOf(f: EnglandFigure, council: string): Beside | null {
  const v = f.councils[council];
  if (v.beside || v.now !== null) return v.beside;
  const kind = registerEntry(council)?.kind as Beside;
  return f.beside.england ? "england" : f.beside[kind] ? kind : null;
}

/** One figure from the job's state, for one council that runs the service. */
function held(f: EnglandFigure, council: string, kind: ServicePeriod, round: (v: number | null | undefined) => number | null): Pick<ServiceFigure, "when" | "value" | "nation" | "beside" | "before"> {
  const v = f.councils[council];
  const beside = besideOf(f, council);
  const other = (i: 0 | 1) => (beside ? round(f.beside[beside]?.[i]) : null);
  return {
    when: periodWords(f.period, kind),
    value: round(v.now),
    nation: other(0),
    beside: beside && BESIDE[beside],
    before: f.before && beside ? { when: periodWords(f.before, kind), value: round(v.then), nation: other(1) } : null,
  };
}

/** The council's own caution about its figure, then the publisher's about all of them. */
const noted = (f: EnglandFigure, council: string, note: string | undefined) => {
  const own = f.councils[council].note;
  return [own ? ENGLAND_NOTES[own] : "", note ?? ""].filter(Boolean).join(" ") || null;
};

/** Applications decided, from the Government's figures for every district. A council missing a quarter is a gap. */
function planning(council: string, figures: NationFigures | undefined): ServiceFigure[] {
  if (!figures) return [];
  const mine = figures.authorities.find((a) => a.id === council);
  const inTime = (t: [number, number, number] | undefined) => (t && t[0] + t[1] + t[2] > 0 ? rounded((100 * (t[0] + t[1])) / (t[0] + t[1] + t[2]), 0) : null);
  const both = {
    unit: "percent",
    when: span(figures.from.slice(0, 7), figures.to.slice(0, 7)),
    beside: BESIDE.england,
    before: null,
    target: null,
    note: null,
    source: { title: "Ministry of Housing, Communities and Local Government, planning applications", url: figures.page },
  } as const;
  return [
    { key: "planning-approved", label: "Planning applications approved", explain: "Out of every 100 applications the council decided, how many it approved. A national park decides the ones inside it.", ...both, value: mine ? approved(mine.all) : null, nation: approved(figures.total.all) },
    {
      key: "planning-in-time",
      label: "Planning applications decided on time",
      explain: "Out of every 100 applications the council decided, how many it decided within the legal time limit, or within a longer one the applicant had agreed to.",
      ...both,
      value: inTime(mine?.time),
      nation: inTime(figures.total.time),
    },
  ];
}

const RATINGS: Rating[] = ["outstanding", "good", "requires improvement", "inadequate"];
const CQC_WORDS: Record<Rating, string> = { outstanding: "Outstanding", good: "Good", "requires improvement": "Requires improvement", inadequate: "Inadequate" };
const OFSTED_WORDS: Record<Rating, string> = { ...CQC_WORDS, "requires improvement": "Requires improvement to be good" };
const spread = (rated: Record<string, { rating: Rating }>, words: Record<Rating, string>) => RATINGS.map((r) => ({ words: words[r], councils: Object.values(rated).filter((c) => c.rating === r).length }));

/** What the inspectors say about social care at the council that runs it, in their own words. */
function judgements(council: string, r: RegulatorsState | null): Judgement[] {
  const found: Judgement[] = [];
  if (r?.cqc) {
    const mine = r.cqc.councils[council];
    const checked = day(r.cqc.readAt.slice(0, 10));
    found.push({
      by: "Care Quality Commission",
      about: "Care for adults",
      explain: "The Commission checks how each council meets its duties to adults who need care and support. It gives one of four ratings: outstanding, good, requires improvement or inadequate.",
      words: mine ? CQC_WORDS[mine.rating] : null,
      when: !mine ? `No report found on the Commission's site, last checked on ${checked}.` : mine.published ? `Latest assessment published ${day(mine.published)}.` : `On the Commission's site on ${mine.seen ? day(mine.seen) : checked}.`,
      councils: spread(r.cqc.councils, CQC_WORDS),
      url: mine?.url ?? "https://www.cqc.org.uk/search/content/7263",
    });
  }
  if (r?.ofsted) {
    const mine = r.ofsted.councils[council];
    const list = r.ofsted.asAt ? `Ofsted's list of ${day(r.ofsted.asAt)}` : "Ofsted's latest yearly list";
    found.push({
      by: "Ofsted",
      about: "Children's services",
      explain: "Ofsted inspects how each council helps and protects children, and looks after those in care. It gives one of four judgements: outstanding, good, requires improvement to be good, or inadequate.",
      words: mine?.judgement ?? null,
      when: mine ? `Inspected ${day(mine.inspected)}. From ${list}.` : `Not on ${list}.`,
      councils: spread(r.ofsted.councils, OFSTED_WORDS),
      url: mine?.url ?? r.ofsted.page,
    });
  }
  return found;
}

/** A name for the middle of a sentence: "the London Borough of Hillingdon". */
const inSentence = (name: string) => name.replace(/^(?=(?:London|Royal) Borough of )/, "the ");

const OVERSIGHT = {
  intervention: {
    text: (name: string) => `The Government has stepped in at ${name}.`,
    explain: "Ministers have used their legal powers over the council, usually by sending commissioners or envoys to oversee how it is run or by giving it directions it must follow.",
  },
  inspection: { text: (name: string) => `The Government has ordered an inspection of ${name}.`, explain: "Ministers have ordered an independent inspection of how the council is run, and will then decide whether to step in." },
  notice: { text: (name: string) => `The Government has given ${name} a Best Value Notice.`, explain: "This is the Government's formal way of telling a council it has concerns about how it is run, and asking it to show it is putting them right." },
};

function oversight(councils: RegisterEntry[], r: RegulatorsState | null): CouncilServices["oversight"] {
  return councils.flatMap((c) => {
    const step = r?.interventions?.councils[c.id];
    const all = [...(step ? [step] : []), ...(r?.bestValue?.councils[c.id] ?? []).map((n) => ({ ...n, kind: "notice" as const }))];
    return all.map(({ kind, updated, url }) => ({ council: c.id, councilName: c.name, kind, text: OVERSIGHT[kind].text(inSentence(c.name)), explain: OVERSIGHT[kind].explain, updated, url }));
  });
}

export interface EnglandHeld {
  services: EnglandServicesState;
  planning: NationFigures | undefined;
  regulators: RegulatorsState | null;
}

function serviceRow(s: (typeof SERVICES)[number], me: RegisterEntry, county: RegisterEntry | null, { services: state, planning: decided, regulators }: EnglandHeld): ServiceRow {
  const upper = county ?? (me.kind === "county" ? me : null);
  const tiers = upper && TWO_TIERS[s.id];
  const row = { service: s.id, name: s.name, about: s.about, residents: [], answersLeftOut: 0, remarks: upper && tiers?.other ? [tiers.other.replace("{county}", upper.name)] : [] };
  if (me.kind === "county" && tiers?.run === "district") return { ...row, runBy: null, judgements: [], surveys: [], figures: [], spending: [], gap: { text: `District councils run this service in ${me.short}.`, source: null } };

  const by = county && tiers?.run === "county" ? county : me;
  /** The figures held for the council that runs the service. One on no landlords' list has none about its homes. */
  const mine = <T extends { key: string; service: ServiceId }>(list: readonly T[], from: Record<string, EnglandFigure>) => list.flatMap((m) => (m.service === s.id && from[m.key]?.councils[by.id] ? [{ m, f: from[m.key] }] : []));

  const figures = mine(ENGLISH_MEASURES, state.figures).map(({ m, f }): ServiceFigure => {
    const { key, label, explain, unit, source } = m;
    return { key, label, explain, unit, ...held(f, by.id, m.period, (v) => rounded(v, m.decimals)), target: null, note: noted(f, by.id, m.note), source };
  });
  if (s.id === "planning") figures.push(...planning(by.id, decided));
  const surveys = mine(ENGLISH_SURVEYS, state.figures).map(({ m, f }): UsersSurvey => {
    const { key, who, said, explain, source } = m;
    return { key, who, said, explain, ...held(f, by.id, "year", (v) => rounded(v, 0)), margin: rounded(f.councils[by.id].margin, 0), note: noted(f, by.id, m.note), source };
  });
  const rated = s.id === "social-care" ? judgements(by.id, regulators) : [];
  if (s.id === "housing" && state.figures.tenants && !state.figures.tenants.councils[by.id]) row.remarks.push(NOT_A_LANDLORD);
  return {
    ...row,
    runBy: by === me ? null : { council: by.id, councilName: by.name },
    judgements: rated,
    surveys,
    figures,
    spending: mine(ENGLISH_SPENDING_LINES, state.spending).map(({ m, f }) => ({ key: m.key, label: m.label, ...held(f, by.id, "year", pounds), beforeIncome: pounds(f.councils[by.id].gross), note: noted(f, by.id, m.note) })),
    gap: figures.length || surveys.length || rated.length ? null : { text: ENGLISH_GAPS[s.id] ?? "We have no official figure for this service yet.", source: null },
  };
}

/** England's councils, in the order given. */
export function englishCouncilServices(councils: readonly Council[], from: EnglandHeld): CouncilServices[] {
  return councils
    .filter((c) => c.nation === "England")
    .map((c) => {
      const me = registerEntry(c.id)!;
      const county = me.kind === "district" && me.county ? (registerEntry(me.county) ?? null) : null;
      return {
        council: c.id,
        councilName: c.name,
        nation: c.nation,
        gss: c.gss,
        oversight: oversight(county ? [me, county] : [me], from.regulators),
        services: SERVICES.map((s) => serviceRow(s, me, county, from)),
        spendingAbout: {
          text: "What the council spent on running the service for each person living in its area, after fees and other income. It includes what grants paid for, but not big building projects. It is set beside all councils of the same kind that sent the Government their figures. Spending more or less than other councils doesn't show how good a service is.",
          source: ENGLAND_SPENDING_SOURCE,
        },
        survey: null,
        noSurvey: null,
      };
    });
}
