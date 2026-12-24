/**
 * Which councils read from UK PlanIt go into the planning guide. Run after every read: a council joins once its records
 * are whole and current (`fitToShow`), and leaves if they stop being so.
 */
import { sql } from "drizzle-orm";
import { fitToShow, GUIDE_COUNCILS, GUIDE_FROM, OLD, type GuideMore, type Older } from "../../src/lib/planning-guide";
import { planningStatusSql } from "../../src/lib/planning-status";
import type { PlanningFigures } from "../jobs/planning-figures";
import type { PlanitState } from "../jobs/planning-planit";
import type { Watch } from "./fingerprint";
import type { JobContext } from "./job";

const DAY = 86_400_000;

/** What the guide's pages come from: the applications, and which councils are fit to show. */
export const PLANNING_WATCHES: Watch[] = [{ tags: ["planning"], sources: [{ table: "planning_applications" }, { table: "pipeline_state", where: "key = 'planning-guide-more'", expr: "value::text" }] }];

export async function listReady(ctx: JobContext): Promise<GuideMore> {
  const planit = await ctx.getState<PlanitState>("planit-uk");
  const wales = await ctx.getState<Record<string, string>>("planning-wales");
  /** When each council was last read right through. */
  const read: Record<string, string> = { ...wales, ...planit?.read };
  const figures = await ctx.getState<PlanningFigures>("planning-figures");
  const yearly = new Map([figures?.england, figures?.wales, figures?.ni].flatMap((f) => (f?.authorities ?? []).map((a) => [a.id, a.all[0] + a.all[1]] as const)));
  const held = await ctx.db.execute<{ id: string; read: string; total: number; received: number; outcome: number; waiting: number; approved: number; refused: number }>(sql`
    with p as (
      select authority, start_date, ${planningStatusSql("")} as status, (max(updated_at) over (partition by authority))::date as read
      from planning_applications where reference is not null and start_date >= ${GUIDE_FROM}::date)
    select authority as id, read::text, count(*)::int as total,
      count(*) filter (where start_date <= read - ${OLD}::int)::int as received,
      count(*) filter (where start_date <= read - ${OLD}::int and status not in ('waiting', 'unknown'))::int as outcome,
      count(*) filter (where start_date <= read - ${OLD}::int and status = 'waiting')::int as waiting,
      count(*) filter (where status = 'approved')::int as approved,
      count(*) filter (where status = 'refused')::int as refused
    from p group by 1, 2 order by 1`);
  const ready: GuideMore = {};
  for (const h of held) {
    if (!read[h.id] || (GUIDE_COUNCILS as readonly string[]).includes(h.id)) continue;
    const year = yearly.get(h.id);
    const days = (Date.parse(h.read) - Date.parse(GUIDE_FROM)) / DAY - OLD + 1;
    const [recent, undecided] = planit?.checked?.[h.id] ?? [];
    const checked = recent === undefined || !undecided ? null : Math.round((recent / undecided) * h.waiting);
    const older: Older = { received: h.received, outcome: h.outcome, checked, official: year === undefined ? null : (year / 365) * days };
    const fit = fitToShow(older);
    if (fit === "yes") ready[h.id] = { read: h.read };
    ctx.log(`READY ${h.id} ${fit} ${JSON.stringify({ ...h, id: undefined, checked, official: older.official === null ? null : Math.round(older.official) })}`);
  }
  await ctx.setState("planning-guide-more", ready);
  ctx.count("councils in the guide through PlanIt", Object.keys(ready).length);
  return ready;
}
