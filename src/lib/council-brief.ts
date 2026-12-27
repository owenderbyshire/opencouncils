/** A monthly overview of one council, as stored by pipeline/jobs/council-briefs.ts and shown on its page. */
import { daysNamed } from "./days-named";
import { withoutOrphans, type BriefPoint } from "./topic-brief";

export type CouncilSourceKind = "fact" | "record" | "upcoming" | "consultation" | "web";

export interface CouncilBriefSource {
  /** "f1", "r3", "u2", "c1", "w4": what points cite. */
  id: string;
  kind: CouncilSourceKind;
  title: string;
  url: string | null;
  meetingId: number | null;
  date: string | null;
}

export interface CouncilBriefContent {
  summary: BriefPoint | null;
  priorities: BriefPoint[];
  recent: BriefPoint[];
  watch: BriefPoint[];
  sources: CouncilBriefSource[];
  /** How far back the council records go. */
  recordsFrom: string;
}

export const COUNCIL_BRIEF_SECTIONS = ["priorities", "recent", "watch"] as const;

/**
 * An overview as it should read `today`. It can stand for weeks, so "On 14
 * January, the Cabinet is due to decide on..." goes from "What to watch for"
 * once the day has passed. A point's days are those of the agendas it cites and
 * those its words name that were still to come when it was `written`. One with
 * no such day stays.
 */
export function asOfToday(c: CouncilBriefContent, today: string, written: string): CouncilBriefContent {
  const agendas = new Map(c.sources.flatMap((s) => (s.kind === "upcoming" && s.date ? [[s.id, s.date]] : [])));
  const over = (p: BriefPoint) => {
    const days = [...p.sources.flatMap((id) => agendas.get(id) ?? []), ...daysNamed(p.en, written).filter((d) => d >= written)];
    return days.length > 0 && days.every((d) => d < today);
  };
  return {
    ...c,
    priorities: withoutOrphans(c.priorities),
    recent: withoutOrphans(c.recent),
    watch: withoutOrphans(c.watch.map((p) => (over(p) ? null : p))),
  };
}
