/**
 * Keeps the planning guide (planning.edau.uk) up to date: the newest applications and decisions from its councils'
 * registers, then the reasons for any new refusals.
 *
 *   pnpm pipeline planning-guide
 */
import { sql } from "drizzle-orm";
import { councilGuide, GUIDE_COUNCILS, GUIDE_FROM, outcome, type GuideApp, type GuideMore } from "../../src/lib/planning-guide";
import { PartialFailure, type Job } from "../lib/job";
import { planningTheme } from "../lib/planning-themes";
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
        const set = await ctx.db.execute<GuideApp & Record<string, unknown>>(sql`
          select reference, description, app_type as type, app_state as state, decided_date::text as decided, decision from planning_applications
          where authority = ${id} and reference is not null and start_date >= ${GUIDE_FROM}::date`);
        const aside = new Map<string, number>();
        for (const x of set) {
          if (outcome(x) !== "answered") continue;
          const k = `${planningTheme(x.description, x.reference, x.type)} / ${x.type ?? "no type"} / ${/[A-Za-z]{2,}(?=[^A-Za-z]*$)/.exec(x.reference)?.[0] ?? "-"} / ${x.decision}`;
          aside.set(k, (aside.get(k) ?? 0) + 1);
        }
        ctx.log(`ASIDE ${id} ${[...aside].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}: ${n}`).join("; ")}`);
        const notices = set.filter((x) => /no objection/i.test(x.decision ?? "") && planningTheme(x.description, x.reference, x.type) === "extension");
        if (notices.length) ctx.log(`NOTICES ${id} ${notices.length}: eaves ${notices.filter((x) => /eaves/i.test(x.description ?? "")).length}, metres ${notices.filter((x) => /\d ?m(etres)?\b/i.test(x.description ?? "")).length}, prior ${notices.filter((x) => /prior (approval|notification)|larger|notification/i.test(x.description ?? "")).length}, consult ${notices.filter((x) => /consult|adjoining|neighbouring (authority|borough)|observations/i.test(x.description ?? "")).length}`);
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
