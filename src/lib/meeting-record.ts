import type { MeetingDetail, PapersHeld } from "@/data/council";
import { agreesMinutes, isRoutineItem } from "@/lib/agenda";
import { businessMinuted, isBlankForm } from "@/lib/minuted";
import { saysNone } from "@/lib/summary";

/*
 * What a meeting's page shows where part of its record is missing.
 *
 * We know only what we hold. Some councils' systems give us no agendas or minutes at all, and some publish their
 * minutes as documents, so a page says that we hold none, or can't read them. It never says that the council hasn't
 * published them: Birmingham's pages did, for papers that are on its own website.
 */

/** Minutes usually come one to six weeks after a meeting. Past four months, a page no longer says they are on their way. */
export const AWAITED_DAYS = 120;

/** Minutes of the meeting's business held word for word, under the items of the agenda. */
export const minutesHeld = (m: Pick<MeetingDetail, "items">): boolean => businessMinuted(m.items);

type Item = MeetingDetail["items"][number];

/**
 * A meeting that has been held, or was called off, of which we hold its day and nothing else: no agenda, no papers, no
 * summary, nobody who came. Its page says only that, so search engines are asked to leave it out and no sitemap lists
 * it. One still to come stays in, because its day is what people look for. Once we hold more, the page is let in again.
 * `emptyMeetingSql` in src/data/sitemap.ts is the same rule for Postgres.
 */
export const emptyMeeting = (m: Pick<MeetingDetail, "items" | "summary" | "attendance" | "declarations" | "papers" | "recordingUrl" | "daysAgo">): boolean =>
  m.daysAgo > 0 && !m.items.length && !m.summary && !m.attendance.length && !m.declarations.length && !m.papers.length && !m.recordingUrl;

/** An item with its decision held word for word: from the minutes, or as the council published it before its minutes. */
const recorded = (i: Pick<Item, "title" | "decision">): boolean => Boolean(i.decision) && !agreesMinutes(i.title);

/**
 * Whether a decision under this title is listed as what was decided. What a meeting settles about itself (its chair, its
 * work programme, going into private) stays under the agenda: 607 of 8,780 decisions listed on 25 December 2026 were
 * only that.
 */
export const isListedDecision = (title: string): boolean => !agreesMinutes(title) && !isRoutineItem(title);

export const decidedOn = (i: Pick<Item, "title" | "decision">): boolean => Boolean(i.decision) && isListedDecision(i.title);

/**
 * What a line of an AI summary of the minutes can say was decided:
 * - "written": the summary's own words.
 * - "recorded": it has none, and we hold the council's decision, which the page gives word for word.
 * - "notFound": we hold the item's minute, and found no decision in it.
 * - "noMinute": we hold no minute for the item, so we can't say.
 */
export type LineOutcome = "written" | "recorded" | "notFound" | "noMinute";

export function lineOutcome(decided: string, item: Pick<MeetingDetail["items"][number], "title" | "decision" | "minutes"> | undefined): LineOutcome {
  if (decided) return "written";
  if (item && recorded(item)) return "recorded";
  return item?.minutes && !isBlankForm(item.minutes) ? "notFound" : "noMinute";
}

/**
 * Whether a meeting decided something: what the lines of its summary say was decided, and the titles of the items with
 * a decision in the council's own words. Agreeing the last minutes, or going into private, isn't one to list it for.
 */
export function decidedSomething(written: ReadonlyArray<string | null>, recorded: readonly string[]): boolean {
  return written.some((d) => d && !saysNone(d)) || recorded.some(isListedDecision);
}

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
 * - "none": it was held longer ago than that, or `more` is false: we no longer read this council, so none will come.
 */
export function decidedGap(m: Pick<MeetingDetail, "items" | "status" | "daysAgo">, held: PapersHeld, more = true): DecidedGap {
  if (minutesHeld(m)) return "unsummarised";
  if (!held.minutes) return "unread";
  if (m.status === "minuted") return "asDocument";
  return !more || m.daysAgo >= AWAITED_DAYS ? "none" : "awaited";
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
