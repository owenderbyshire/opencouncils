import type { MeetingDetail, PapersHeld } from "@/data/council";
import { agreesMinutes } from "@/lib/agenda";

/*
 * What a meeting's page shows where part of its record is missing.
 *
 * We know only what we hold. Some councils' systems give us no agendas or minutes at all, and some publish their
 * minutes as documents, so a page says that we hold none, or can't read them. It never says that the council hasn't
 * published them: Birmingham's pages did, for papers that are on its own website.
 */

/** Minutes usually come one to six weeks after a meeting. Past four months, a page no longer says they are on their way. */
export const AWAITED_DAYS = 120;

/** Minutes held word for word, under the items of the agenda. */
export const minutesHeld = (m: Pick<MeetingDetail, "items">) => m.items.some((i) => i.minutes);

/**
 * An item with its decision held word for word: from the minutes, or as the council published it before its minutes.
 * Agreeing the last meeting's minutes is one too, but not one to list as what was decided. It stays under the agenda.
 */
export const decidedOn = (i: Pick<MeetingDetail["items"][number], "title" | "decision">): boolean => Boolean(i.decision) && !agreesMinutes(i.title);

/** We hold none of the council's papers, and nothing for this meeting: one sentence stands for its agenda and its minutes. */
export function papersUnread(m: Pick<MeetingDetail, "items" | "summary">, held: PapersHeld): boolean {
  return !held.agendas && !m.items.length && !m.summary;
}

/**
 * Why a meeting has no summary of what was decided: the key of a sentence in the council messages, in meeting.gaps, or
 * in meeting.afterDecisions where the page has given the decisions the council published on their own.
 */
export type DecidedGap = "unsummarised" | "unread" | "asDocument" | "awaited" | "none";

/**
 * - "unsummarised": we hold the minutes, and no summary has been written.
 * - "unread": we can't read any of this council's minutes.
 * - "asDocument": the council has marked them as published, but its data holds no words of them.
 * - "awaited": the meeting is still to come, or was held lately enough for the minutes to be on their way.
 * - "none": it was held longer ago than that.
 */
export function decidedGap(m: Pick<MeetingDetail, "items" | "status" | "daysAgo">, held: PapersHeld): DecidedGap {
  if (minutesHeld(m)) return "unsummarised";
  if (!held.minutes) return "unread";
  if (m.status === "minuted") return "asDocument";
  return m.daysAgo >= AWAITED_DAYS ? "none" : "awaited";
}

/** What to say about declarations of interest, or null to leave the part out: it says nothing without the minutes. */
export type DeclarationsPart = "list" | "none" | "noEntry" | "unsummarised" | null;

/** Declarations are read from the minutes as a summary is written, so without one we can't say that there were none. */
export function declarationsPart(m: Pick<MeetingDetail, "items" | "summary" | "declarations" | "hasDeclarationsMinute">): DeclarationsPart {
  if (m.declarations.length) return "list";
  if (!minutesHeld(m)) return null;
  if (!m.summary || m.summary.mode === "preview") return "unsummarised";
  return m.hasDeclarationsMinute ? "none" : "noEntry";
}

/** Before a meeting: go, speak, ask. The keys of sentences in the taking part messages. */
export function adviceBefore(kind: string): Array<"watch" | "speakPlanning" | "question" | "tellCouncillor"> {
  if (kind === "planning") return ["watch", "speakPlanning", "tellCouncillor"];
  if (kind === "council") return ["watch", "question", "tellCouncillor"];
  return ["watch", "tellCouncillor"];
}

/** Councils hold a Cabinet decision back for a few working days, so that scrutiny councillors can call it in. */
const CALL_IN_DAYS = 28;

/** After a meeting: only what can still be done. Minutes can be put right until the committee meets again and approves them. */
export function adviceAfter(m: Pick<MeetingDetail, "kind" | "minutesPublished" | "daysAgo" | "metSince">): Array<"callIn" | "minutes" | "followUp"> {
  const lines: ReturnType<typeof adviceAfter> = [];
  if (m.kind === "cabinet" && m.daysAgo <= CALL_IN_DAYS) lines.push("callIn");
  if (m.minutesPublished && !m.metSince) lines.push("minutes");
  lines.push("followUp");
  return lines;
}
