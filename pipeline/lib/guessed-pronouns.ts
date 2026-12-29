/**
 * Summaries that call someone "he" or "she" though nothing we hold of the meeting does. A name or a post doesn't say
 * whether a person is a man or a woman, and a wrong guess about a real councillor is a wrong fact. The instructions
 * have ruled it out since 25 December 2026, so `summaries --repair` finds the ones written before.
 */
import { sql } from "drizzle-orm";
import type { Db } from "../../src/db/client";
import type { MeetingSummaryContent } from "../../src/lib/summary";

/** Read alike by JavaScript and by Postgres, once each has its own mark for the edge of a word. "His Majesty's Inspectorate" is a name. */
const words = (edge: string) => `${edge}(?:he|she|him|hers|himself|herself)${edge}|${edge}(?:his|her)${edge}(?!\\s+majesty)`;
const OURS = new RegExp(words("\\b"), "i");
const PAPERS = words("\\y");

const englishOf = (s: MeetingSummaryContent) =>
  [s.overviewEn, ...(s.items ?? []).flatMap((i) => [i.headlineEn, i.decidedEn, i.whyEn, i.proposedEn])].filter(Boolean).join("\n");

export const callsHeOrShe = (text: string) => OURS.test(text);

/** Of a council's meetings with a summary, those where ours says it of someone, there or in a declaration of interest, and no title, minute, decision, agenda or report of the meeting does. */
export async function withGuessedPronouns(db: Db, councilId: string, held: readonly { meetingId: number; content: MeetingSummaryContent }[]): Promise<Set<number>> {
  const declared = await db.execute<{ id: number }>(sql`
    select distinct meeting_id as id from declarations where council_id = ${councilId} and nature_en ~* ${PAPERS}`);
  const inDeclaration = new Set(declared.map((r) => Number(r.id)));
  const ids = held.filter((s) => callsHeOrShe(englishOf(s.content)) || inDeclaration.has(Number(s.meetingId))).map((s) => Number(s.meetingId));
  if (!ids.length) return new Set();
  const these = sql`council_id = ${councilId} and meeting_id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`;
  const told = await db.execute<{ id: number }>(sql`
    select meeting_id as id from agenda_items where ${these} and (title ~* ${PAPERS} or minutes ~* ${PAPERS} or agenda_text ~* ${PAPERS})
    union select meeting_id from decisions where ${these} and text ~* ${PAPERS}
    union select meeting_id from documents where ${these} and text ~* ${PAPERS}`);
  const papersSay = new Set(told.map((r) => Number(r.id)));
  return new Set(ids.filter((id) => !papersSay.has(id)));
}
