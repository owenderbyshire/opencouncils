/**
 * Summaries that call someone "he" or "she" though the council's papers don't. A name or a post doesn't say whether a
 * person is a man or a woman, and a wrong guess about a real councillor is a wrong fact. The model has been told so
 * since 25 December 2026 and guesses all the same. So the guess is turned into "they" here (he-or-she.ts), with no AI
 * and at no cost, as a summary is written and in those held (mendSummary). What can't be turned safely stays, and
 * `summaries --repair` finds it.
 *
 * What the papers say counts by the word and by the agenda item: "he" of an officer in one report doesn't tell us
 * about the councillor in another, and doesn't make a "she" right.
 */
import { sql } from "drizzle-orm";
import type { Db } from "../../src/db/client";
import type { MeetingSummaryContent } from "../../src/lib/summary";
import { isDeclarationsItem } from "../sources/moderngov";
import { ANY, guesses, HE, heOrShe, SHE, withoutGuesses, type HeOrShe } from "./he-or-she";

/** What a meeting's papers say of people, by agenda item, with null for papers that belong to none. An item whose papers have none of the words isn't here. */
export type PapersSay = ReadonlyMap<number | null, HeOrShe>;

const together = (all: Iterable<HeOrShe | undefined>): HeOrShe => {
  const some = [...all];
  return { he: some.some((s) => s?.he), she: some.some((s) => s?.she) };
};
/** What the papers of some agenda items say, with those that belong to none. */
const ofItems = (papers: PapersSay, ids: readonly number[]): HeOrShe => together([...ids, null].map((id) => papers.get(id)));

interface Both {
  en: string;
  cy: string;
}
/** A text in both languages without its guesses. Outside Wales the second language is the English again, so it changes with it; a Welsh council's Welsh stays. */
function bothWithoutGuesses(en: string | null | undefined, cy: string | null | undefined, papers: HeOrShe): Both {
  const they = withoutGuesses(en ?? "", papers);
  return { en: they, cy: cy === en ? they : (cy ?? "") };
}

/* -------------------------------------------------------------------------- */
/* Summaries                                                                  */
/* -------------------------------------------------------------------------- */

const ENGLISH = ["headlineEn", "decidedEn", "whyEn", "proposedEn"] as const;
const saysEither = (text: string | null | undefined): boolean => !!text && Object.values(heOrShe(text)).includes(true);

/** Whether a summary says "he" or "she" of anyone. Only then does it matter what the papers say. */
export const callsHeOrShe = (s: MeetingSummaryContent): boolean => saysEither(s.overviewEn) || (s.items ?? []).some((i) => ENGLISH.some((k) => saysEither(i[k])));

/** A summary without its guesses: each item's lines go by its own papers, and the overview by all of them. */
export function summaryWithoutGuesses(s: MeetingSummaryContent, papers: PapersSay): MeetingSummaryContent {
  if (!callsHeOrShe(s)) return s;
  const overview = bothWithoutGuesses(s.overviewEn, s.overviewCy, together(papers.values()));
  return {
    ...s,
    overviewEn: overview.en,
    overviewCy: overview.cy,
    items: (s.items ?? []).map((i) => {
      const say = ofItems(papers, [Number(i.agendaItemId)]);
      const headline = bothWithoutGuesses(i.headlineEn, i.headlineCy, say);
      const decided = bothWithoutGuesses(i.decidedEn, i.decidedCy, say);
      const why = bothWithoutGuesses(i.whyEn, i.whyCy, say);
      const proposed = bothWithoutGuesses(i.proposedEn, i.proposedCy, say);
      return {
        ...i,
        headlineEn: headline.en,
        headlineCy: headline.cy,
        decidedEn: decided.en,
        decidedCy: decided.cy,
        whyEn: why.en,
        whyCy: why.cy,
        ...(i.proposedEn === undefined ? {} : { proposedEn: proposed.en, proposedCy: proposed.cy }),
      };
    }),
  };
}

/** Whether a summary still guesses. */
const summaryGuesses = (s: MeetingSummaryContent, papers: PapersSay): boolean =>
  guesses(s.overviewEn, together(papers.values())) || (s.items ?? []).some((i) => ENGLISH.some((k) => guesses(i[k] ?? "", ofItems(papers, [Number(i.agendaItemId)]))));

/* -------------------------------------------------------------------------- */
/* Declarations of interest, which councillors' own pages show                */
/* -------------------------------------------------------------------------- */

interface Titled {
  id: number;
  title: string;
}
/** What a councillor declared, without a guess. It is written from the minute of the meeting's declarations item, so that is where a "he" has to be. */
export const natureWithoutGuesses = (en: string | null | undefined, cy: string | null | undefined, items: readonly Titled[], papers: PapersSay): Both =>
  bothWithoutGuesses(en, cy, ofItems(papers, declarationsItems(items)));
const declarationsItems = (items: readonly Titled[]) => items.filter((i) => isDeclarationsItem(i.title)).map((i) => Number(i.id));

type Declared = { id: number; meeting: number; en: string; cy: string | null; items: Titled[] };
/** A council's declarations that say "he" or "she": all of them, or those of meetings read again since. */
const declaredHeOrShe = async (db: Db, councilId: string, since: string | null = null) =>
  db.execute<Declared>(sql`
    select d.id, d.meeting_id as meeting, d.nature_en as en, d.nature_cy as cy,
      coalesce((select json_agg(json_build_object('id', a.id, 'title', a.title)) from agenda_items a where a.council_id = d.council_id and a.meeting_id = d.meeting_id), '[]') as items
    from declarations d
    where d.council_id = ${councilId} and d.nature_en ~ ${ANY}
      ${since ? sql`and exists (select 1 from meetings m where m.council_id = d.council_id and m.id = d.meeting_id and m.detail_fetched_at > ${since}::timestamptz)` : sql``}`);

export interface MendedDeclaration {
  id: number;
  meeting: number;
  was: string;
  en: string;
  cy: string | null;
}
/** The declarations held whose words change once their guesses are out. */
export async function declarationsWithoutGuesses(db: Db, councilId: string, since: string | null): Promise<MendedDeclaration[]> {
  const declared = await declaredHeOrShe(db, councilId, since);
  const papers = await papersSay(db, councilId, declared.map((d) => Number(d.meeting)));
  return declared.flatMap((d) => {
    const { en, cy } = natureWithoutGuesses(d.en, d.cy, d.items, papers.get(Number(d.meeting))!);
    return en === d.en ? [] : [{ id: Number(d.id), meeting: Number(d.meeting), was: d.en, en, cy: d.cy === null ? null : cy }];
  });
}

/* -------------------------------------------------------------------------- */
/* What we hold of a meeting                                                  */
/* -------------------------------------------------------------------------- */

/** What the papers held of each meeting say: its titles, minutes, agenda, decisions and reports. */
export async function papersSay(db: Db, councilId: string, meetingIds: readonly number[]): Promise<Map<number, PapersSay>> {
  const out = new Map(meetingIds.map((id) => [Number(id), new Map<number | null, HeOrShe>()]));
  if (!out.size) return out;
  const these = sql`council_id = ${councilId} and meeting_id in (${sql.join([...out.keys()].map((id) => sql`${id}`), sql`, `)})`;
  const told = await db.execute<{ meeting: number; item: number | null; he: boolean; she: boolean }>(sql`
    select meeting, item, bool_or(text ~ ${HE}) as he, bool_or(text ~ ${SHE}) as she from (
      select meeting_id as meeting, id as item, concat_ws(' ', title, minutes, agenda_text) as text from agenda_items where ${these}
      union all select meeting_id, agenda_item_id, text from decisions where ${these}
      union all select meeting_id, agenda_item_id, text from documents where ${these}
    ) papers where text ~ ${ANY} group by 1, 2`);
  for (const r of told) out.get(Number(r.meeting))!.set(r.item === null ? null : Number(r.item), { he: r.he, she: r.she });
  return out;
}

/** Of a council's meetings with a summary, those where ours still guesses, there or in a declaration of interest. */
export async function withGuessedPronouns(db: Db, councilId: string, held: readonly { meetingId: number; content: MeetingSummaryContent }[]): Promise<Set<number>> {
  const summarised = new Set(held.map((s) => Number(s.meetingId)));
  const declared = (await declaredHeOrShe(db, councilId)).filter((d) => summarised.has(Number(d.meeting)));
  const say = held.filter((s) => callsHeOrShe(s.content));
  const papers = await papersSay(db, councilId, [...say.map((s) => Number(s.meetingId)), ...declared.map((d) => Number(d.meeting))]);
  return new Set([
    ...say.filter((s) => summaryGuesses(s.content, papers.get(Number(s.meetingId))!)).map((s) => Number(s.meetingId)),
    ...declared.filter((d) => guesses(d.en, ofItems(papers.get(Number(d.meeting))!, declarationsItems(d.items)))).map((d) => Number(d.meeting)),
  ]);
}
