/** A monthly topic overview, as stored by pipeline/jobs/topic-briefs.ts and shown on each topic's page. */

export type BriefSourceKind = "record" | "consultation" | "web";

export interface BriefSource {
  /** "r3", "c1", "w2": what points cite. */
  id: string;
  kind: BriefSourceKind;
  title: string;
  url: string | null;
  councilId: string | null;
  meetingId: number | null;
  date: string | null;
}

export interface BriefPoint {
  en: string;
  cy: string;
  sources: string[];
}

export interface TopicBriefContent {
  summary: BriefPoint | null;
  happening: BriefPoint[];
  issues: BriefPoint[];
  policy: BriefPoint[];
  sources: BriefSource[];
  /** How far back the council records go, "2026-09-20". */
  recordsFrom: string;
}

export const BRIEF_SECTIONS = ["happening", "issues", "policy"] as const;

/** A point that only makes sense after the one before it: "The same Cabinet agenda includes..." */
const LEANS = /^(?:(?:the|that|this) same|(?:it|they) also|these|those)\b/i;

/**
 * The points that make sense where they stand. Each is checked by itself, and
 * one that leans on a point left out (`null`) goes with it.
 */
export function withoutOrphans<P extends { en: string } | { text: string }>(points: (P | null)[]): P[] {
  const kept: P[] = [];
  let before = false;
  for (const p of points) {
    before = p !== null && (before || !LEANS.test("en" in p ? p.en : p.text));
    if (before) kept.push(p!);
  }
  return kept;
}
