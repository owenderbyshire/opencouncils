/**
 * What a written overview says of councils being merged or replaced, and which
 * of it to leave out.
 *
 * In 21 areas of England new councils may replace the ones there now, and the
 * plans have been decided, withdrawn and put forward again. The writer works
 * partly from web pages that carry no date, and gave a decision of July 2026,
 * withdrawn that October, as if it still stood. The line at the top of each
 * council's page says where things stand, and /reorganisation has the whole
 * picture, both from a list kept by hand (src/lib/reorganisation.ts). So an
 * overview leaves that to them. What a council itself did about it, from the
 * record of its own meetings, stays.
 */
import { COUNCIL_BRIEF_SECTIONS, type CouncilBriefContent } from "./council-brief";
import { reorgAreaOf } from "./reorganisation";
import { splitSentences } from "./summary";
import type { BriefPoint } from "./topic-brief";

/** Reorganisation by name. A school's, a team's or one "of the waste rounds" is something else. */
const NAMED = /\bLGR\b|\breorgani[sz]\w* (?:of )?(?:local government|councils)\b|(?<!\b(?:schools?|staff|staffing|management|service|services) )\breorgani[sz]ation\b(?! of\b)/i;

/** What is to come of it: the new councils, or the end of one there now. "It is a unitary council" says what a council is already. */
const OUTCOME =
  /(?<!\b(?:is|as) a )\bunitar(?:y|ies)\b|\bnew (?:councils|authorit(?:y|ies))\b|\b(?:shadow|successor) (?:councils?|authorit(?:y|ies)|elections?)\b|\bvesting day\b|\bcease (?:to exist|in name)\b|\bcouncils? (?:will|would|could|may|is|are)(?: due| set| likely)?(?: to)? (?:merge|be (?:abolished|brought together|dissolved|merged|replaced|split))\b/i;

interface Source {
  id: string;
  kind: string;
  date: string | null;
}

/**
 * Whether a sentence says what is to become of councils, or rests on a web
 * page for anything about it. From a council's own meetings alone it may speak
 * of reorganisation, unless it names a year later than the meetings it cites.
 */
function tells(sentence: string, cited: Source[], written: string): boolean {
  if (OUTCOME.test(sentence)) return true;
  if (!NAMED.test(sentence)) return false;
  const latest = [written, ...cited.flatMap((s) => s.date ?? [])].map((d) => d.slice(0, 4)).sort().at(-1)!;
  return cited.some((s) => s.kind === "web") || (sentence.match(/\b20\d\d\b/g) ?? []).some((year) => year > latest);
}

/**
 * An overview without what it says of that. A point goes whole, since its
 * sentences lean on one another. The summary keeps what comes before: it opens
 * with who runs the council, which rests on our own count. `written` is the day
 * or the month it was written. One with nothing to leave out comes back as it is.
 */
export function withoutReorganisation<K extends string, C extends { summary: BriefPoint | null; sources: Source[] } & Record<K, BriefPoint[]>>(c: C, sections: readonly K[], written: string): C {
  const byId = new Map(c.sources.map((s) => [s.id, s]));
  /** A point's words before the first sentence that tells, or null where none does. */
  const before = (p: BriefPoint): string | null => {
    const sentences = splitSentences(p.en);
    const cited = p.sources.flatMap((id) => byId.get(id) ?? []);
    const at = sentences.findIndex((s) => tells(s, cited, written));
    return at < 0 ? null : sentences.slice(0, at).join(" ");
  };
  const clear = (p: BriefPoint) => before(p) === null;
  const opening = c.summary && before(c.summary);
  if (opening === null && sections.every((k) => c[k].every(clear))) return c;

  let summary = c.summary;
  if (summary && opening !== null) {
    const counted = summary.sources.filter((id) => byId.get(id)?.kind === "fact");
    summary = opening ? { en: opening, cy: opening, sources: counted.length ? counted : summary.sources } : null;
  }
  const kept = Object.fromEntries(sections.map((k) => [k, c[k].filter(clear)])) as Record<K, BriefPoint[]>;
  const used = new Set([...(summary?.sources ?? []), ...sections.flatMap((k) => kept[k].flatMap((p) => p.sources))]);
  return { ...c, ...kept, summary, sources: c.sources.filter((s) => used.has(s.id)) };
}

/** A council's overview, to keep and to show. Only a council whose page has the line on reorganisation loses anything. */
export const councilOverview = (councilId: string, c: CouncilBriefContent, written: string): CouncilBriefContent =>
  reorgAreaOf(councilId) ? withoutReorganisation(c, COUNCIL_BRIEF_SECTIONS, written) : c;
