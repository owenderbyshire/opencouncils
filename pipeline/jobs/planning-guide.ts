/**
 * Keeps the planning guide (planning.edau.uk) up to date: the newest applications and decisions from its councils'
 * registers, then the reasons for any new refusals.
 *
 *   pnpm pipeline planning-guide
 *   pnpm pipeline planning-guide --explain            reads nothing; counts how registers word their decisions
 *   pnpm pipeline planning-guide --words extension,loft [--each 60]    reads nothing; shows how descriptions are sorted
 */
import { sql } from "drizzle-orm";
import { councilGuide, GUIDE_COUNCILS, GUIDE_FROM, outcome, type GuideApp, type GuideMore } from "../../src/lib/planning-guide";
import { PartialFailure, type Job, type JobContext } from "../lib/job";
import { planningTheme } from "../lib/planning-themes";
import { planningTheme as before } from "../lib/planning-themes-before";
import { argNumber, argString, sha1 } from "../lib/util";
import { arcusJob } from "./arcus";
import { idoxJob } from "./idox";
import { planningReasonsJob, type HeldReasons } from "./planning-reasons";

/**
 * A sample of the descriptions sorted under each kind, to check the rules by eye. Run logs are public, so no number is
 * printed, and a word only where ten councils or more have used it.
 */
async function words(ctx: JobContext, kinds: string[]) {
  const all = await ctx.db.execute<{ authority: string; reference: string; description: string; type: string | null }>(sql`
    select authority, reference, description, app_type as type from planning_applications
    where description is not null and reference is not null and start_date >= ${GUIDE_FROM}::date`);
  const split = (d: string) => d.toLowerCase().match(/[a-z]+|\d+|[^\sa-z\d]/g) ?? [];
  const users = new Map<string, Set<string>>();
  for (const x of all) for (const w of split(x.description)) users.set(w, (users.get(w) ?? new Set()).add(x.authority));
  const safe = (d: string) => split(d).map((w) => (/\d/.test(w) ? "#" : /[a-z]/.test(w) && users.get(w)!.size < 10 ? "_" : w)).join(" ").slice(0, 230);
  // SCRATCH: what moves between the old rules and the new.
  if (ctx.args.moves === true) {
    const moved = Map.groupBy([...all], (x) => `${before(x.description, x.reference, x.type)} > ${planningTheme(x.description, x.reference, x.type)}`);
    for (const [k, list] of [...moved].sort((a, b) => b[1].length - a[1].length)) {
      ctx.log(`MOVE ${k} ${list.length}`);
      const [a, b] = k.split(" > ");
      if (a !== b) for (const x of list.sort((p, q) => sha1(p.reference).localeCompare(sha1(q.reference))).slice(0, 14)) ctx.log(`${k}: ${safe(x.description)}`);
    }
    return;
  }
  const by = Map.groupBy([...all], (x) => planningTheme(x.description, x.reference, x.type) as string);
  for (const k of kinds) {
    const list = (by.get(k) ?? []).sort((a, b) => sha1(a.reference).localeCompare(sha1(b.reference)));
    ctx.log(`KIND ${k} ${list.length} of ${all.length}`);
    for (const x of list.slice(0, argNumber(ctx.args, "each") ?? 60)) ctx.log(`${k}: ${safe(x.description)}`);
  }
}

export const planningGuideJob: Job = {
  name: "planning-guide",
  watches: arcusJob.watches,
  description: "New applications, decisions and refusal reasons for the planning guide's councils",
  async run(ctx) {
    const kinds = argString(ctx.args, "words");
    if (kinds) return words(ctx, kinds.split(","));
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
      ctx.log(`GUIDE ${JSON.stringify({ id, total: g.total, homes: g.homes, others: g.others, ...(ctx.args.explain === true ? { themes: g.themes, uses: g.uses } : {}) })}`);
    }
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
