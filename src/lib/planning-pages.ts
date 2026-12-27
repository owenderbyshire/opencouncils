/**
 * What the planning guide says of each council, national park and development corporation, and of the nations, worked
 * out from the figures held. The pages are made of counts alone. Single applications, with their addresses, are fetched
 * when a reader opens a council's figures, so they stay out of search results.
 */
import type { PlanningAppeals } from "../../pipeline/jobs/planning-appeals";
import type { NationFigures, PlanningFigures } from "../../pipeline/jobs/planning-figures";
import type { PlanningPlans } from "../../pipeline/jobs/planning-plans";
import type { AuthorityFigures, Pair } from "../../pipeline/sources/planning-figures";
import { formatDate, formatList, formatNumber } from "@/i18n/format";
import { planningFiguresMessages } from "@/i18n/messages/planning-figures";
import { planningGuideMessages } from "@/i18n/messages/planning-guide";
import { fill } from "./fill";
import type { CouncilGuide } from "./planning-guide";
import { NATION_NAMES, placeWords, whereName, type GuidePlace } from "./planning-places";
import { guidePath } from "./planning-projects";
import { approvedShare, sum, type FiguresNation } from "./planning-sums";
import type { Nation } from "./register";

/** The guide is in English, as the site is. */
const t = planningGuideMessages.en;

/** The kinds of application each nation counts, in the order they are shown. */
export type Kind = "hh" | "nh" | "mj" | "cu";
export const kindsOf = (nation: FiguresNation): [Kind, string][] => Object.entries(t.place.approval.kinds[nation]) as [Kind, string][];

/** What a council's page shows of its decisions: counts, and none of the applications themselves, which hold addresses. */
export type GuideCounts = Pick<CouncilGuide, "read" | "total" | "why" | "themes" | "uses" | "homes" | "others"> & {
  /** How many refusals a reader can search. */
  searchable: number;
};
export const countsOf = ({ read, total, why, themes, uses, homes, others, refusals }: CouncilGuide): GuideCounts => ({ read, total, why, themes, uses, homes, others, searchable: refusals.length });

/** What the guide holds about one place. */
export type PlaceFacts = {
  /** Its nation's figures, and its own where they are published. */
  figures: (Pick<NationFigures, "from" | "to" | "page" | "total"> & { own: AuthorityFigures | null }) | null;
  appeals: (Pick<PlanningAppeals, "from" | "to" | "page" | "england"> & { own: PlanningAppeals["councils"][string] | null }) | null;
  plans: (Pick<PlanningPlans, "page" | "readAt"> & { own: PlanningPlans["councils"][string] | null }) | null;
  decisions: GuideCounts | null;
};

export type ReasonTally = Pick<CouncilGuide["homes"], "refused" | "read" | "kinds">;
export type FrontFacts = { figures: PlanningFigures; appeals: PlanningAppeals | null; reasons: { homes: ReasonTally; others: ReasonTally }[] };

/** Its official year, where it has one with anything decided in it. */
const yearOf = (own: AuthorityFigures | null | undefined): Pair | null => (own && sum(own.all) > 0 ? own.all : null);

/** What a place's page shows, as the page itself puts it and as the council's own page on this site does. */
function shows(place: GuidePlace, year: Pair | null, decisions: boolean): string {
  const s = t.place.shows;
  const england = place.nation === "england";
  return formatList("en", [year ? s.approved : s.recent, ...(england || decisions ? [s.time] : []), ...(decisions && place.reasons ? [s.why] : []), ...(england ? [s.cost, s.first] : [])]);
}

/** The title, the opening and the description in a search result. */
export function placeSays(place: GuidePlace, { figures, decisions }: PlaceFacts): { title: string; metaTitle: string; lead: string; description: string } {
  const w = placeWords(place);
  const year = yearOf(figures?.own);
  const title = fill(t.place.title, w);
  const see = shows(place, year, !!decisions);
  const metaTitle = fill(!year ? t.place.metaRecent : place.nation === "england" || decisions ? t.place.metaBoth : t.place.metaRates, { title });
  if (!year || !figures) return { title, metaTitle, lead: fill(t.place.leadWhere, { ...w, shows: see }), description: fill(t.place.metaSee, { shows: see }) };
  const [yes, no] = year;
  const values = { ...w, n: formatNumber("en", yes + no), month: formatDate("en", figures.to, "month"), share: approvedShare(year) };
  const p = t.place;
  const decided = yes + no === 1 ? (yes ? p.decidedOne : p.decidedOneNone) : no === 0 ? p.decidedAll : yes === 0 ? p.decidedNone : p.decided;
  return {
    title,
    metaTitle,
    lead: `${fill(decided, values)} ${fill(p.lead, { shows: see })}`,
    description: `${fill(p.metaDecided, { ...values, share: no === 0 ? "all" : yes === 0 ? "none" : values.share })} ${fill(p.metaSee, { shows: see })}`,
  };
}

/** What a council's own page on this site says of its planning. */
export type CouncilPlanning = {
  /** Its page in the guide, and what that shows. */
  path: string;
  where: string;
  shows: string;
  /** Its decisions in the official year, beside its nation's. Null where no official figures are held. */
  year: { to: string; approved: number; refused: number; share: string; nation: Nation; nationShare: string; page: string; source: string } | null;
};

export function councilPlanning(place: GuidePlace, figures: PlanningFigures): CouncilPlanning {
  const f = place.nation === "scotland" ? undefined : figures[place.nation];
  const year = yearOf(f?.authorities.find((x) => x.id === place.id));
  return {
    path: guidePath(place.id),
    where: whereName(place.name),
    shows: shows(place, year, place.decisions),
    year:
      f && year
        ? { to: f.to, approved: year[0], refused: year[1], share: approvedShare(year), nation: NATION_NAMES[place.nation], nationShare: approvedShare(f.total.all), page: f.page, source: planningFiguresMessages.en.publishers[place.nation as FiguresNation] }
        : null,
  };
}

/** The places to choose from, by id and name: those whose refusal reasons we read, then the rest by nation. */
export type PlaceGroup = { label: string; places: [id: string, name: string][] };
export function placeGroups(places: GuidePlace[]): PlaceGroup[] {
  const pairs = (list: GuidePlace[]): PlaceGroup["places"] => list.map((p) => [p.id, p.name]);
  const nations = (["england", "scotland", "wales", "ni"] as const).map((k) => ({ label: NATION_NAMES[k], places: pairs(places.filter((p) => p.nation === k && !p.reasons)) }));
  return [{ label: t.front.withReasons, places: pairs(places.filter((p) => p.reasons)) }, ...nations].filter((g) => g.places.length);
}

/** What several councils' refusals are about, added up, the commonest first. */
export function addReasons(councils: ReasonTally[]): ReasonTally {
  const kinds = new Map<string, number>();
  for (const c of councils) for (const [reason, n] of c.kinds) kinds.set(reason, (kinds.get(reason) ?? 0) + n);
  const over = (f: "refused" | "read") => councils.reduce((all, c) => all + c[f], 0);
  return { refused: over("refused"), read: over("read"), kinds: [...kinds].sort((a, b) => b[1] - a[1]) };
}
