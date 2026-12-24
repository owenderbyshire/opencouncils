import { NO_SURVEY, RESIDENTS_SURVEYS, SURVEYS_LOOKED_FOR, type OverallQuestion, type ResidentsSurvey } from "../../data/curated/residents-surveys";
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

/** One figure for the council and for its nation. Null is a gap: the publisher has none for that place and period. */
export interface ServiceFigure {
  key: string;
  label: string;
  explain: string;
  unit: ServiceUnit;
  /** The period in words: "April 2024 to March 2025". */
  when: string;
  value: number | null;
  nation: number | null;
  /** The same figure a year earlier. Null where there was none for the nation. */
  before: { when: string; value: number | null; nation: number | null } | null;
  /** A level set in law for the period. */
  target: { label: string; value: number } | null;
  /** The publisher's caution about the figure. */
  note: string | null;
  source: Source;
}

export interface ServiceRow {
  service: ServiceId;
  name: string;
  about: string;
  figures: ServiceFigure[];
  /** Pounds spent for each person living there, to the penny under £1. `spendingAbout` on the council says what is in it. */
  spending: Pick<ServiceFigure, "key" | "label" | "when" | "value" | "nation" | "before" | "note">[];
  /** Out of every 100 people who answered the council's own survey. Null where the council published only the other. */
  residents: { about: string; satisfied: number | null; dissatisfied: number | null; who: string | null }[];
  /** Why there is no official figure. Null where there is one. */
  gap: { text: string; source: Source | null } | null;
}

export interface CouncilServices {
  council: string;
  councilName: string;
  nation: string;
  gss: string | null;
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
  } | null;
  /** Where there is no survey: what we found when we looked, and when. */
  noSurvey: { text: string; url: string | null; lookedOn: string } | null;
}

interface Council {
  id: string;
  name: string;
  nation: string;
  gss: string | null;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2025-09-23" gives "23 September 2025", "2025-09" gives "September 2025" and "2025" stays as it is. */
const day = (d: string) => {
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

const rounded = (v: number | null | undefined, decimals: number) => (v === null || v === undefined ? null : Number(v.toFixed(decimals)));
/** Whole pounds, or pence under £1, so that a small sum never reads as nothing. */
const pounds = (v: number | null | undefined) => rounded(v, Math.abs(v ?? 0) < 1 ? 2 : 0);

/** One figure from the job's state, for one council. */
function held(f: CouncilServicesState["figures"][string], council: string, kind: ServicePeriod, round: (v: number | null | undefined) => number | null): Pick<ServiceFigure, "when" | "value" | "nation" | "before"> {
  const [now, then] = f.councils[council] ?? [null, null];
  return {
    when: periodWords(f.period, kind),
    value: round(now),
    nation: round(f.wales[0]),
    before: f.before ? { when: periodWords(f.before, kind), value: round(then), nation: round(f.wales[1]) } : null,
  };
}

const approved = ([yes, no]: [number, number]) => (yes + no > 0 ? rounded((100 * yes) / (yes + no), 0) : null);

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
      before: null,
      target: null,
      note: null,
      source: { title: "Welsh Government, development management quarterly survey", url: figures.page },
    },
  ];
}

function residents(council: string): Pick<CouncilServices, "survey" | "noSurvey"> {
  const s = RESIDENTS_SURVEYS.find((x) => x.council === council);
  if (s) {
    const overall = s.overall.map((o) => ({ question: o.question, yes: rounded(o.yes, 0)!, no: rounded(o.no, 0) }));
    return { survey: { name: s.name, url: s.url, when: span(s.from, s.to), responses: s.responses, dontKnow: s.dontKnow, fewer: s.fewer ?? null, overall }, noSurvey: null };
  }
  const why = NO_SURVEY[council];
  return { survey: null, noSurvey: { text: why?.text ?? "We found no published results of a survey asking residents about the council's services.", url: why?.url ?? null, lookedOn: SURVEYS_LOOKED_FOR } };
}

/** Wales's councils, in the order given. */
export function councilServices(councils: readonly Council[], state: CouncilServicesState, planningWales: NationFigures | undefined): CouncilServices[] {
  return councils
    .filter((c) => c.nation === "Wales")
    .map((c) => {
      const answers = RESIDENTS_SURVEYS.find((s) => s.council === c.id)?.answers ?? [];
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
          figures,
          spending: WELSH_SPENDING_LINES.flatMap((l) => (l.service === s.id && state.spending[l.key] ? [{ key: l.key, label: l.label, ...held(state.spending[l.key], c.id, "year", pounds), note: l.note ?? null }] : [])),
          residents: answers.filter((a) => a.service === s.id).map((a) => ({ about: a.about, satisfied: rounded(a.satisfied, 0), dissatisfied: rounded(a.dissatisfied, 0), who: a.who ?? null })),
          gap: figures.length ? null : { text: WELSH_GAPS[s.id]?.text ?? "We have no official figure for this service yet.", source: WELSH_GAPS[s.id]?.source ?? null },
        };
      });
      return {
        council: c.id,
        councilName: c.name,
        nation: c.nation,
        gss: c.gss,
        services,
        spendingAbout: { text: "What the council spent on the service for each person living in its area, after income such as fees. It includes what grants paid for. Spending more or less than other councils doesn't show how good a service is.", source: WELSH_SPENDING_SOURCE },
        ...residents(c.id),
      };
    });
}
