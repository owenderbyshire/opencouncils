import { NO_SURVEY, RESIDENTS_SURVEYS, SURVEYS_LOOKED_FOR, WITHHELD, type OverallQuestion, type ResidentsSurvey, type WhyWithheld } from "../../data/curated/residents-surveys";
import {
  SERVICES,
  WELSH_GAPS,
  WELSH_MEASURES,
  WELSH_SPENDING_LINES,
  WELSH_SPENDING_SOURCE,
  type ServiceId,
  type ServicePeriod,
  type ServiceUnit,
} from "../../data/curated/service-figures";
import type { CouncilServicesState } from "../../pipeline/jobs/council-services";
import type { NationFigures } from "../../pipeline/jobs/planning-figures";

/**
 * What a council's services look like in official figures, beside what residents told the council. The same services
 * in the same order for every council, each figure beside its nation's own, and no word for whether it is good or
 * bad. A gap is shown as a gap.
 */
interface Source {
  title: string;
  url: string;
}

/** One figure for the council and for what it is set beside. Null is a gap: the publisher has none for that place and period. */
export interface ServiceFigure {
  key: string;
  label: string;
  explain: string;
  unit: ServiceUnit;
  /** The period in words: "April 2024 to March 2025". */
  when: string;
  value: number | null;
  /** The figure it is set beside: its nation's own or, in England, sometimes that of all councils of its kind. */
  nation: number | null;
  /** Whose figure that is: "Wales", "All district councils". Null where the publisher advises against setting it beside another. */
  beside: string | null;
  /** The same figure a year earlier. Null where there was none for the nation. */
  before: { when: string; value: number | null; nation: number | null } | null;
  /** A level set in law for the period. */
  target: { label: string; value: number } | null;
  /** The publisher's caution about the figure. */
  note: string | null;
  source: Source;
}

/** What an inspector says about a service, in its own words. England only so far. */
export interface Judgement {
  by: string;
  about: string;
  /** What the inspector looks at, and the words it can choose from. */
  explain: string;
  /** Null where the inspector hasn't published a rating of this council. */
  words: string | null;
  /** When it inspected the council or published its report, or the day we last saw the rating there. */
  when: string;
  /** How many councils have each rating, best first, so that one council's isn't read on its own. */
  councils: { words: string; councils: number }[];
  url: string;
}

/** An answer from people who use a service, in a survey that asks the same question everywhere. England only so far. */
export interface UsersSurvey {
  key: string;
  /** "64% of {who} {said}." */
  who: string;
  said: string;
  explain: string;
  when: string;
  /** Out of every 100 asked. Null is a gap. */
  value: number | null;
  nation: number | null;
  beside: string | null;
  before: { when: string; value: number | null; nation: number | null } | null;
  /** The survey's own margin of error for the council's answer, in points either way. Null where it gives none. */
  margin: number | null;
  note: string | null;
  source: Source;
}

export interface ServiceRow {
  service: ServiceId;
  name: string;
  about: string;
  /** The county council, where it runs the service instead. Everything here is then about the whole county. */
  runBy: { council: string; councilName: string } | null;
  /** What else a reader needs to know about who does what, or what isn't counted. */
  remarks: string[];
  judgements: Judgement[];
  surveys: UsersSurvey[];
  figures: ServiceFigure[];
  /**
   * Pounds spent for each person living there, to the penny under £1. `spendingAbout` on the council says what is in it.
   * `beforeIncome` is the council's own spending before fees and other income came off it: null where we don't hold it.
   */
  spending: (Pick<ServiceFigure, "key" | "label" | "when" | "value" | "nation" | "beside" | "before" | "note"> & { beforeIncome: number | null })[];
  /** Out of every 100 people who answered the council's own survey. Null where the council published only the other. */
  residents: { about: string; satisfied: number | null; dissatisfied: number | null; who: string | null }[];
  /** How many more answers about this service are in the council's report and not here (`SURVEY_HEADLINES`). */
  answersLeftOut: number;
  /** Why there is nothing official to show. Null where there is a figure, a rating or an answer. */
  gap: { text: string; source: Source | null } | null;
}

export interface CouncilServices {
  council: string;
  councilName: string;
  nation: string;
  gss: string | null;
  /** What the Government has done about how the council, or its county council, is run. In force now. England only. */
  oversight: { council: string; councilName: string; kind: "intervention" | "inspection" | "notice"; text: string; explain: string; updated: string; url: string }[];
  services: ServiceRow[];
  spendingAbout: { text: string; source: Source } | null;
  /** The survey the residents' answers come from. People chose to take part, so it is not a cross-section. */
  survey: {
    name: string;
    url: string;
    when: string;
    responses: number | null;
    dontKnow: ResidentsSurvey["dontKnow"];
    /** Who the council's report says is missing, or few, among those who answered. */
    fewer: string | null;
    /** Out of every 100, about the council as a whole. */
    overall: { question: OverallQuestion; yes: number; no: number | null }[];
    /** How many more answers are in the council's report and not here, about its services and the council as a whole. */
    answersLeftOut: number;
    /** The open licence the council publishes it under. Null where it gives none: the answers are then a short quotation, with credit. */
    licence: string | null;
  } | null;
  /**
   * Where there are no answers: what we found when we looked, or why we leave out the ones the council has published,
   * and when. Null in England, where we haven't looked yet.
   */
  noSurvey: { text: string; url: string | null; lookedOn: string } | null;
}

export interface Council {
  id: string;
  name: string;
  nation: string;
  gss: string | null;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2025-09-23" gives "23 September 2025", "2025-09" gives "September 2025" and "2025" stays as it is. */
export const day = (d: string) => {
  const [y, m, n] = d.split("-");
  return [n && String(Number(n)), m && MONTHS[Number(m) - 1], y].filter(Boolean).join(" ");
};
/** "September to November 2025", or with both years where they differ. */
export function span(from: string, to: string): string {
  if (from === to) return day(from);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${sameYear ? day(from).replace(/ \d{4}$/, "") : day(from)} to ${day(to)}`;
}

/** A period's code in the table, in words. */
export function periodWords(code: string, kind: ServicePeriod): string {
  if (kind === "day") return day(`${code.slice(0, 4)}-${code.slice(4, 6)}-${code.slice(6, 8)}`);
  if (kind === "school-year") return `${code} school year`;
  const first = Number(code.slice(0, 4));
  return kind === "year" ? `April ${first} to March ${first + 1}` : `31 March ${first + 1}`;
}

export const rounded = (v: number | null | undefined, decimals: number) => (v === null || v === undefined ? null : Number(v.toFixed(decimals)));
/** Whole pounds, or pence under £1, so that a small sum never reads as nothing. */
export const pounds = (v: number | null | undefined) => rounded(v, Math.abs(v ?? 0) < 1 ? 2 : 0);

/** One figure from the job's state, for one council. */
function held(f: CouncilServicesState["figures"][string], council: string, kind: ServicePeriod, round: (v: number | null | undefined) => number | null): Pick<ServiceFigure, "when" | "value" | "nation" | "beside" | "before"> {
  const [now, then] = f.councils[council] ?? [null, null];
  return {
    when: periodWords(f.period, kind),
    value: round(now),
    nation: round(f.wales[0]),
    beside: "Wales",
    before: f.before ? { when: periodWords(f.before, kind), value: round(then), nation: round(f.wales[1]) } : null,
  };
}

/** Applications approved, out of every 100 decided. */
export const approved = ([yes, no]: [number, number]) => (yes + no > 0 ? rounded((100 * yes) / (yes + no), 0) : null);

/** Applications a council approved, from its nation's official figures. A council missing a quarter is a gap. */
function planning(council: string, figures: NationFigures | undefined): ServiceFigure[] {
  if (!figures) return [];
  const mine = figures.authorities.find((a) => a.id === council);
  return [
    {
      key: "planning-approved",
      label: "Planning applications approved",
      explain: "Out of every 100 applications the council decided, how many it approved. A national park decides the ones inside it.",
      unit: "percent",
      when: span(figures.from.slice(0, 7), figures.to.slice(0, 7)),
      value: mine ? approved(mine.all) : null,
      nation: approved(figures.total.all),
      beside: "Wales",
      before: null,
      target: null,
      note: null,
      source: { title: "Welsh Government, development management quarterly survey", url: figures.page },
    },
  ];
}

/** The most answers we give from one council's survey. The report is the council's: we quote from it and link to it. */
export const SURVEY_HEADLINES = 5;
/** How many of those can be about the council as a whole before its services have their turn. */
const WHOLE_FIRST = 2;
const QUESTIONS = ["runs", "services", "quality", "value", "trust"] as const satisfies readonly OverallQuestion[];

/**
 * The answers we give from a council's survey, picked by one rule for every council that never looks at what they say:
 * two about the council as a whole, then one for each service in turn, then any others, up to five. Answers from only
 * some of the people who took part are left out. Edau UK has the same rule (`headlinesOnly`), so change both.
 */
export function headlines(s: Pick<ResidentsSurvey, "answers" | "overall">) {
  const whole = QUESTIONS.flatMap((q) => s.overall.filter((o) => o.question === q));
  const byService = SERVICES.map((x) => s.answers.filter((a) => a.service === x.id && !a.who));
  const inTurn = [...whole.slice(0, WHOLE_FIRST), ...byService.flatMap((a) => a.slice(0, 1)), ...whole.slice(WHOLE_FIRST), ...byService.flatMap((a) => a.slice(1))];
  const kept = new Set<unknown>(inTurn.slice(0, SURVEY_HEADLINES));
  return { overall: whole.filter((o) => kept.has(o)), answers: s.answers.filter((a) => kept.has(a)), leftOut: s.overall.length + s.answers.length - kept.size };
}

const OGL = "Open Government Licence v3.0";
const WHY_WITHHELD: Record<WhyWithheld, string> = {
  ask: "Its terms ask for permission before anyone else publishes the answers, so we don't show them here.",
  unread: "We haven't been able to read its terms on reusing the answers, so we don't show them here.",
  "asked to stop": "It has asked us not to show the answers.",
};

type FromResidents = Pick<CouncilServices, "survey" | "noSurvey"> & { about: (service: ServiceId) => Pick<ServiceRow, "residents" | "answersLeftOut"> };

/** What residents told their council, or why there is nothing here. */
function fromResidents(council: string): FromResidents {
  const none = () => ({ residents: [], answersLeftOut: 0 });
  const s = RESIDENTS_SURVEYS.find((x) => x.council === council);
  if (!s) {
    const why = NO_SURVEY[council];
    return { survey: null, noSurvey: { text: why?.text ?? "We found no published results of a survey asking residents about the council's services.", url: why?.url ?? null, lookedOn: SURVEYS_LOOKED_FOR }, about: none };
  }
  const when = span(s.from, s.to);
  const why = WITHHELD[council];
  if (why) return { survey: null, noSurvey: { text: `The council has published what residents told its own survey, ${when}. ${WHY_WITHHELD[why]}`, url: s.url, lookedOn: s.terms.readOn }, about: none };
  const { overall, answers, leftOut } = headlines(s);
  return {
    survey: {
      name: s.name,
      url: s.url,
      when,
      responses: s.responses,
      dontKnow: s.dontKnow,
      fewer: s.fewer ?? null,
      overall: overall.map((o) => ({ question: o.question, yes: rounded(o.yes, 0)!, no: rounded(o.no, 0) })),
      answersLeftOut: leftOut,
      licence: s.terms.reuse === "open" ? OGL : null,
    },
    noSurvey: null,
    about: (service) => {
      const given = answers.filter((a) => a.service === service);
      return {
        residents: given.map((a) => ({ about: a.about, satisfied: rounded(a.satisfied, 0), dissatisfied: rounded(a.dissatisfied, 0), who: a.who ?? null })),
        answersLeftOut: s.answers.filter((a) => a.service === service).length - given.length,
      };
    },
  };
}

/** Wales's councils, in the order given. */
export function councilServices(councils: readonly Council[], state: CouncilServicesState, planningWales: NationFigures | undefined): CouncilServices[] {
  return councils
    .filter((c) => c.nation === "Wales")
    .map((c) => {
      const { survey, noSurvey, about } = fromResidents(c.id);
      const services = SERVICES.map((s): ServiceRow => {
        const figures = WELSH_MEASURES.flatMap((m): ServiceFigure[] => {
          const f = state.figures[m.key];
          if (m.service !== s.id || !f) return [];
          const { key, label, explain, unit, note, source, target } = m;
          return [{ key, label, explain, unit, ...held(f, c.id, m.period, (v) => rounded(v, m.decimals)), target: target?.period === f.period ? { label: target.label, value: target.value } : null, note: note ?? null, source }];
        });
        if (s.id === "planning") figures.push(...planning(c.id, planningWales));
        return {
          service: s.id,
          name: s.name,
          about: s.about,
          runBy: null,
          remarks: [],
          judgements: [],
          surveys: [],
          figures,
          spending: WELSH_SPENDING_LINES.flatMap((l) => (l.service === s.id && state.spending[l.key] ? [{ key: l.key, label: l.label, ...held(state.spending[l.key], c.id, "year", pounds), beforeIncome: null, note: l.note ?? null }] : [])),
          ...about(s.id),
          gap: figures.length ? null : { text: WELSH_GAPS[s.id]?.text ?? "We have no official figure for this service yet.", source: WELSH_GAPS[s.id]?.source ?? null },
        };
      });
      return {
        council: c.id,
        councilName: c.name,
        nation: c.nation,
        gss: c.gss,
        oversight: [],
        services,
        spendingAbout: { text: "What the council spent on the service for each person living in its area, after income such as fees. It includes what grants paid for. Spending more or less than other councils doesn't show how good a service is.", source: WELSH_SPENDING_SOURCE },
        survey,
        noSurvey,
      };
    });
}
