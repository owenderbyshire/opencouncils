/** What the figures a reader opens on a council's page are made from. */
import type { CouncilGuide } from "@/lib/planning-guide";
import type { Kind, PlaceFacts } from "@/lib/planning-pages";
import type { NationKey, PlaceWords } from "@/lib/planning-places";
import type { Guidance } from "@/planning-guide/guidance";
import { planningFiguresMessages } from "@/i18n/messages/planning-figures";
import { fill } from "@/lib/fill";
import type { ProjectId } from "@/lib/planning-projects";

const t = planningFiguresMessages.en;

/** What a page gives about its place. The council's decisions hold addresses, so they are fetched only once a reader asks for figures. */
export type FiguresProps = {
  id: string;
  name: string;
  words: PlaceWords;
  nation: NationKey;
  /** A national park, where the limits on building without permission are tighter. */
  park: boolean;
  /** Whether the guide has its decisions, reads them from the council's own register, and has the reasons for refusals. */
  held: boolean;
  register: boolean;
  reasons: boolean;
  figures: PlaceFacts["figures"];
  /** England's alone, as the rest here is but for how many councils' reasons we read. */
  appeals: PlaceFacts["appeals"];
  guidance: Guidance | null;
  /** Whether that guidance is the council's own, typed in from its pages. */
  typed: boolean;
  /** The local plan, as the page itself has it, and the Government's list of plans. */
  plan: React.ReactNode;
  plans: string | null;
  /** What the policies this council cites most are about. */
  policies: Record<string, string> | null;
  reading: number;
};

/** What each part is told: the place, the kind of project, and the council's decisions where they could be fetched. */
export type Shown = FiguresProps & {
  project: ProjectId;
  /** A project at someone's own home. */
  home: boolean;
  /** The official count this kind of project is in. */
  kind: Kind;
  decisions: CouncilGuide | null;
};

export const KIND: Record<ProjectId, Kind> = { extension: "hh", loft: "hh", outbuilding: "hh", "new-homes": "nh", major: "mj", "change-of-use": "cu" };

/** What a kind of project is called, and what our records and the official figures call it. Northern Ireland counts new homes in its own way. */
export const wordsFor = (nation: NationKey, project: ProjectId): { name: string; projects: string; kind: string } =>
  nation === "ni" && project in t.projectsNi ? t.projectsNi[project as keyof typeof t.projectsNi] : t.projects[project];

/** The council's own records of this kind of project. Schemes of ten homes or more can't be told apart in them. */
export const counted = ({ project, decisions }: Pick<Shown, "project" | "decisions">) => (project === "change-of-use" ? decisions?.uses : project === "major" ? null : decisions?.themes[project]) ?? null;

/**
 * What became of the notices of a larger rear extension, which England's rules allow without an application. Null where a
 * council has answered fewer than ten: some councils never say which of their records are notices.
 */
export function noticesSay(nation: NationKey, themes: CouncilGuide["themes"] | undefined, words: PlaceWords): string | null {
  const c = themes?.notice;
  if (nation !== "england" || !c || c.approved + c.refused < 10) return null;
  return apart(c, fill(t.approval.notices, { ...words, yes: c.approved, no: refusedSay(c.refused) }));
}

/**
 * What became of requests for permission in principle, England's first step towards new homes, which the figures for new
 * homes leave out. Null where a council has answered none.
 */
export function principleSays(nation: NationKey, themes: CouncilGuide["themes"] | undefined): string | null {
  const c = themes?.["in-principle"];
  if (nation !== "england" || !c || !(c.approved + c.refused)) return null;
  const x = t.approval;
  const yes = c.approved === 0 ? x.noneGiven : c.approved === 1 ? x.oneGiven : fill(x.someGiven, { n: c.approved });
  return apart(c, fill(x.principle, { yes, no: refusedSay(c.refused) }));
}

const refusedSay = (n: number) => (n === 0 ? t.approval.noneRefused : n === 1 ? t.approval.oneRefused : fill(t.approval.someRefused, { n }));
/** With how soon half were answered, where enough are old enough to tell. */
const apart = (c: { median: number | null; speedBase: number }, said: string) => (c.median !== null && c.speedBase >= 10 ? `${said} ${fill(t.approval.halfAnswered, { n: c.median })}` : said);

/** Under this many decisions a share says little. */
export const FEW = 30;
