import { sql } from "drizzle-orm";
import type { MeetingSummaryContent } from "../../src/lib/summary";
import { callsHeOrShe, declarationsWithoutGuesses, papersSay } from "./guessed-pronouns";
import type { JobContext } from "./job";
import { mendSummary, type MeetingForSummary } from "./mend-summary";
import { openingFor } from "./openings";

/**
 * The version of mendSummary's rules. Raise it when they change, or when what counts as a minute does
 * (src/lib/minuted.ts), and the next run looks at every summary held once more.
 */
export const MEND_RULES = 2;

/** pipeline_state: by council, the rules its summaries were last put through, and when. */
const MENDED_KEY = "summaries:mended";
/** pipeline_state: what a council's summaries and declarations said before they were mended. Those words couldn't be had again without paying. */
export const beforeMendingKey = (councilId: string): string => `summaries:before-mending:${councilId}`;

type Mended = Record<string, { rules: number; at: string }>;

/** How much of a minute mendSummary has to see: whether there is one, and whether it is a short form or a long record. */
const MINUTE_LETTERS = 1600;

/** Outside Wales a summary's second language is the English again, and so is its opening. */
export function openingOf(m: { committee: string; committeeCy: string | null; date: string }, welsh: boolean): { en: string; cy: string } {
  const opening = openingFor(m.committee, m.committeeCy, m.date);
  return welsh ? opening : { en: opening.en, cy: opening.en };
}

/**
 * Puts the summaries held through mendSummary: all of them once for each version of the rules, then those of meetings
 * read again since. The declarations of interest that were written with them lose a guessed "he" or "she" as well.
 * Nothing is written by AI and nothing costs money. What each said before is kept.
 */
export async function mendStored(ctx: JobContext, councils: ReadonlyArray<{ id: string; nation: string }>, dryRun = false): Promise<void> {
  const done = (await ctx.getState<Mended>(MENDED_KEY)) ?? {};
  for (const council of councils) {
    const last = done[council.id]?.rules === MEND_RULES ? done[council.id].at : null;
    const [{ now }] = await ctx.db.execute<{ now: string }>(sql`select now()::text as now`);
    const held = await ctx.db.execute<{
      id: number;
      meetingId: number;
      date: string;
      committee: string;
      committeeCy: string | null;
      content: MeetingSummaryContent;
      items: MeetingForSummary["items"] | null;
    }>(sql`
      select s.id, s.meeting_id as "meetingId", m.date::text as date, c.name_en as committee, c.name_cy as "committeeCy", s.content,
        (select json_agg(json_build_object('id', a.id, 'title', a.title, 'minutes', left(a.minutes, ${MINUTE_LETTERS}::int)) order by a.seq)
          from agenda_items a where a.council_id = s.council_id and a.meeting_id = s.meeting_id) as items
      from summaries s
      join meetings m on m.council_id = s.council_id and m.id = s.meeting_id
      join committees c on c.council_id = m.council_id and c.id = m.committee_id
      where s.council_id = ${council.id} ${last ? sql`and m.detail_fetched_at > ${last}::timestamptz` : sql``}`);
    const papers = await papersSay(ctx.db, council.id, held.filter((s) => callsHeOrShe(s.content)).map((s) => Number(s.meetingId)));
    const changed = held.flatMap((s) => {
      const next = mendSummary(s.content, { items: s.items ?? [], opening: openingOf(s, council.nation === "Wales"), papers: papers.get(Number(s.meetingId)) });
      return same(next, s.content) ? [] : [{ id: Number(s.id), meeting: Number(s.meetingId), was: s.content, content: next }];
    });
    for (const c of changed) {
      ctx.count(dryRun ? "toMend" : "mended");
      if (c.content.mode === "preview" && c.was.mode !== "preview") ctx.count("withoutTheMinutes");
      if (c.content.overviewEn !== c.was.overviewEn) ctx.count("overviewsMended");
      ctx.count("linesDropped", (c.was.items ?? []).length - c.content.items.length);
    }
    const declared = await declarationsWithoutGuesses(ctx.db, council.id, last);
    if (declared.length) ctx.count(dryRun ? "declarationsToMend" : "declarationsMended", declared.length);
    if (dryRun) continue;
    if (changed.length || declared.length) {
      const before = [
        ...changed.map((c) => ({ meeting: c.meeting, mended: now.slice(0, 10), was: wordsLost(c.was, c.content) })),
        ...declared.map((d) => ({ meeting: d.meeting, mended: now.slice(0, 10), declaration: d.was })),
      ];
      await ctx.db.transaction(async (tx) => {
        await tx.execute(sql`
          insert into pipeline_state (key, value, updated_at)
          values (${beforeMendingKey(council.id)}, ${JSON.stringify(before)}::text::jsonb, now())
          on conflict (key) do update set value = pipeline_state.value || excluded.value, updated_at = now()`);
        await tx.execute(sql`
          update summaries s set content = v.content
          from jsonb_to_recordset(${JSON.stringify(changed.map(({ id, content }) => ({ id, content })))}::text::jsonb) as v(id bigint, content jsonb)
          where s.id = v.id`);
        await tx.execute(sql`
          update declarations d set nature_en = v.en, nature_cy = v.cy
          from jsonb_to_recordset(${JSON.stringify(declared.map(({ id, en, cy }) => ({ id, en, cy })))}::text::jsonb) as v(id bigint, en text, cy text)
          where d.id = v.id`);
      });
      for (const c of [...changed, ...declared]) ctx.touched.add(`meeting:${council.id}:${c.meeting}`);
      ctx.touched.add("meetings");
      if (declared.length) ctx.touched.add("councillors");
    }
    done[council.id] = { rules: MEND_RULES, at: now };
  }
  if (!dryRun) await ctx.setState(MENDED_KEY, done);
}

/** What a summary said that its mended form doesn't: its overview, and the lines that changed or went. */
function wordsLost(was: MeetingSummaryContent, now: MeetingSummaryContent): Partial<MeetingSummaryContent> {
  const kept = new Set(now.items.map((l) => JSON.stringify(l)));
  return { mode: was.mode, overviewEn: was.overviewEn, overviewCy: was.overviewCy, items: (was.items ?? []).filter((l) => !kept.has(JSON.stringify(l))) };
}

/** Whether two summaries say the same: a field that is missing and one that is empty are one. */
function same(a: MeetingSummaryContent, b: MeetingSummaryContent): boolean {
  const plain = (s: MeetingSummaryContent) =>
    JSON.stringify([
      s.mode ?? "minutes",
      s.overviewEn ?? "",
      s.overviewCy ?? "",
      ...(s.items ?? []).map((l) => [l.agendaItemId, l.headlineEn, l.headlineCy, l.decidedEn, l.decidedCy, l.whyEn, l.whyCy, l.proposedEn, l.proposedCy].map((v) => v ?? "")),
    ]);
  return plain(a) === plain(b);
}
