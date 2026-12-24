import { and, eq, sql } from "drizzle-orm";
import { topicsFor } from "../../data/curated/topics";
import { committees, searchItems } from "../../src/db/schema";
import type { JobContext } from "./job";

/** pipeline_state key holding a copy of each summary taken down, with the day and the reason. */
export const WITHDRAWN_KEY = "summaries:withdrawn";

/** A summary (s) that reports what was decided at a meeting with no minute held. Previews are left alone. */
const UNMINUTED = sql`coalesce(s.content->>'mode', 'minutes') = 'minutes'
  and not exists (
    select 1 from agenda_items a
    where a.council_id = s.council_id and a.meeting_id = s.meeting_id and a.minutes is not null)`;

type Withdrawn = { council: string; meeting: number; withdrawn: string; reason: string; summary: unknown };

/**
 * Takes down summaries written from minutes the council no longer publishes. A summary reports decisions on the
 * strength of the minutes, so when a council takes its minutes back (Hinckley and Bosworth's Audit Committee,
 * December 2026) nothing published supports it. A meeting of a minor committee without minutes is not looked at
 * again by the summaries job, so its old summary would otherwise stay up for good.
 *
 * The summary, the declarations drawn from the same minutes and the summary's words in the search index all go. A copy
 * of the summary is kept in pipeline_state. When the minutes come back, the meeting is summarised again as if new.
 */
export async function withdrawUnminuted(ctx: JobContext, dryRun = false): Promise<number> {
  if (dryRun) {
    const list = await ctx.db.execute<{ council: string; meeting: number }>(sql`
      select s.council_id as council, s.meeting_id as meeting from summaries s where ${UNMINUTED} order by 1, 2`);
    for (const l of list) ctx.log(`${l.council}: summary of meeting ${l.meeting} would be taken down: the meeting has no minutes`);
    ctx.count("toWithdraw", list.length);
    return 0;
  }
  const taken = await ctx.db.transaction(async (tx) => {
    const gone = await tx.execute<{ council: string; meeting: number; summary: unknown }>(sql`
      delete from summaries s
      where ${UNMINUTED}
      returning s.council_id as council, s.meeting_id as meeting, s.content as summary
    `);
    if (!gone.length) return [];
    for (const g of gone) {
      await tx.execute(sql`delete from declarations where council_id = ${g.council} and meeting_id = ${g.meeting} and source = 'minutes-ai'`);
      // Its topics too: some may have come only from the summary's words.
      const inIndex = and(eq(searchItems.councilId, g.council), eq(searchItems.meetingId, Number(g.meeting)));
      const left = await tx
        .select({ id: searchItems.agendaItemId, title: searchItems.title, kind: searchItems.committeeKind, name: committees.nameEn })
        .from(searchItems)
        .leftJoin(committees, and(eq(committees.councilId, searchItems.councilId), eq(committees.id, searchItems.committeeId)))
        .where(inIndex);
      for (const i of left)
        await tx
          .update(searchItems)
          .set({ headlineEn: null, headlineCy: null, decidedEn: null, decidedCy: null, topics: topicsFor(i.title, null, i) })
          .where(and(eq(searchItems.councilId, g.council), eq(searchItems.agendaItemId, i.id)));
    }
    const today = new Date().toISOString().slice(0, 10);
    const copies: Withdrawn[] = gone.map((g) => ({
      council: g.council,
      meeting: Number(g.meeting),
      withdrawn: today,
      reason: "the council no longer publishes minutes for this meeting",
      summary: g.summary,
    }));
    await tx.execute(sql`
      insert into pipeline_state (key, value, updated_at) values (${WITHDRAWN_KEY}, ${JSON.stringify(copies)}::text::jsonb, now())
      on conflict (key) do update set value = pipeline_state.value || excluded.value, updated_at = now()`);
    return copies;
  });
  for (const t of taken) {
    ctx.warn(`${t.council}: summary of meeting ${t.meeting} taken down: ${t.reason}`);
    ctx.touched.add(`meeting:${t.council}:${t.meeting}`);
    ctx.count("withdrawn");
    // A written overview may rest on the same summary. It is named here for a person to look at, never changed.
    const briefs = await ctx.db.execute<{ kind: string; name: string; month: string }>(sql`
      select 'council' as kind, council_id as name, month from council_briefs
        where council_id = ${t.council} and content->'sources' @> ${JSON.stringify([{ meetingId: t.meeting }])}::text::jsonb
      union all
      select 'topic', topic, month from topic_briefs
        where content->'sources' @> ${JSON.stringify([{ meetingId: t.meeting, councilId: t.council }])}::text::jsonb`);
    for (const b of briefs) ctx.warn(`the ${b.kind} overview ${b.name} (${b.month}) cites meeting ${t.meeting} of ${t.council}: check it`);
  }
  if (taken.length) for (const tag of ["meetings", "councillors"]) ctx.touched.add(tag);
  return taken.length;
}
