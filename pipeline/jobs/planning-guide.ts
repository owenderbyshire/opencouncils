/**
 * Keeps the planning guide (planning.edau.uk) up to date: the newest applications and decisions from its councils'
 * registers, then the reasons for any new refusals.
 *
 *   pnpm pipeline planning-guide
 */
import { sql } from "drizzle-orm";
import { councilGuide, GUIDE_COUNCILS, GUIDE_FROM, type GuideApp, type GuideMore } from "../../src/lib/planning-guide";
import { PartialFailure, type Job } from "../lib/job";
import { arcusJob } from "./arcus";
import { idoxJob } from "./idox";
import { planningReasonsJob, type HeldReasons } from "./planning-reasons";

export const planningGuideJob: Job = {
  name: "planning-guide",
  watches: arcusJob.watches,
  description: "New applications, decisions and refusal reasons for the planning guide's councils",
  async run(ctx) {
    const councils = GUIDE_COUNCILS.join(",");
    const problems: string[] = [];
    const more = Object.keys((await ctx.getState<GuideMore>("planning-guide-more")) ?? {});
    // --explain: read nothing, and count how each register words its decisions beside the outcome we took from it.
    if (ctx.args.explain === true) {
      for (const id of [...GUIDE_COUNCILS, ...more]) {
        const said = await ctx.db.execute<{ state: string | null; decision: string | null; n: number }>(sql`
          select app_state as state, left(decision, 60) as decision, count(*)::int as n from planning_applications
          where authority = ${id} and start_date >= ${GUIDE_FROM}::date group by 1, 2 order by 3 desc limit 25`);
        ctx.log(`EXPLAIN ${id} ${said.map((x) => `${x.state ?? "none"} < ${x.decision ?? "blank"}: ${x.n}`).join("; ")}`);
      }
    }
    for (const [job, args] of ctx.args.explain === true ? [] : [[arcusJob, { authority: councils }], [idoxJob, { authority: "mansfield" }], [planningReasonsJob, { council: councils }]] as const) {
      try {
        await job.run({ ...ctx, args: { ...ctx.args, ...args } });
      } catch (e) {
        // One register out of reach shouldn't stop the reasons being read for the others.
        if (!(e instanceof PartialFailure)) throw e;
        problems.push(e.message);
      }
    }
    // What the guide will show for each council, as counts only: run logs are public.
    for (const id of ctx.args.explain === true ? [...GUIDE_COUNCILS, ...more] : GUIDE_COUNCILS) {
      const apps = await ctx.db.execute<GuideApp & Record<string, unknown>>(sql`
        select reference, description, app_type as type, app_state as state, start_date::text as start, decided_date::text as decided, decision, ward, address, url
        from planning_applications where authority = ${id} and reference is not null and start_date >= ${GUIDE_FROM}::date`);
      const g = councilGuide([...apps], more.includes(id) ? null : ((await ctx.getState<HeldReasons>(`planning-reasons:${id}`)) ?? {}), new Date().toISOString().slice(0, 10));
      ctx.log(`GUIDE ${JSON.stringify({ id, total: g.total, homes: g.homes, others: g.others, ...(ctx.args.explain === true ? { themes: g.themes } : {}) })}`);
    }
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
