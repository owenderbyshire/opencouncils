/**
 * Links planning applications to the planning committee items that name their reference. Moved out of the PlanIt job
 * (pipeline/jobs/planning.ts) so that any job that stores applications can run it.
 */
import { sql } from "drizzle-orm";
import type { JobContext } from "./job";

export async function linkToCommittees(ctx: JobContext): Promise<number> {
  const linked = await ctx.db.execute<{ n: number }>(sql`
      with hits as (
        select distinct on (p.id) p.id, i.council_id, i.meeting_id, i.id as item_id
        from planning_applications p
        join agenda_items i on i.council_id = p.authority
        join meetings m on m.council_id = i.council_id and m.id = i.meeting_id
        join committees c on c.council_id = m.council_id and c.id = m.committee_id and c.kind = 'planning'
        where p.reference is not null and length(p.reference) >= 6 and p.agenda_item_id is null
          and m.date >= coalesce(p.start_date, '2000-01-01')
          and strpos(upper(i.title || ' ' || coalesce(left(i.agenda_text, 4000), '')), upper(p.reference)) > 0
        order by p.id, m.date desc
      )
      update planning_applications p set council_id = h.council_id, meeting_id = h.meeting_id, agenda_item_id = h.item_id
      from hits h where p.id = h.id
      returning 1 as n
    `);
  return [...linked].length;
}
