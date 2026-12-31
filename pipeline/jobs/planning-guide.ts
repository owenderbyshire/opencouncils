/**
 * Keeps the planning guide (planning.edau.uk) up to date: the newest applications and decisions from its councils'
 * registers, then the reasons for any new refusals.
 *
 *   pnpm pipeline planning-guide
 *   pnpm pipeline planning-guide --explain            reads nothing; counts how registers word their decisions (a wording used ten times or more)
 *   pnpm pipeline planning-guide --words extension,loft [--each 60]    reads nothing; shows how descriptions are sorted
 */
import { sql } from "drizzle-orm";
import { councilGuide, GUIDE_COUNCILS, GUIDE_FROM, outcome, type GuideApp, type GuideMore } from "../../src/lib/planning-guide";
import { inEngland } from "../../src/lib/planning-places";
import { PartialFailure, type Job, type JobContext } from "../lib/job";
import { applicationCode, planningTheme } from "../lib/planning-themes";
import { commonWordings } from "../lib/public-log";
import { argNumber, argString, sha1 } from "../lib/util";
import { arcusJob } from "./arcus";
import { idoxJob } from "./idox";
import { planningReasonsJob, type HeldReasons } from "./planning-reasons";

/**
 * A sample of the descriptions sorted under each kind, to check the rules by eye. Run logs are public, so no number is
 * printed, and a word only where ten councils or more have used it.
 */
async function words(ctx: JobContext, kinds: string[]) {
  const all = await ctx.db.execute<{ authority: string; reference: string; description: string; type: string | null; decision: string | null }>(sql`
    select authority, reference, description, app_type as type, decision from planning_applications
    where description is not null and reference is not null and start_date >= ${GUIDE_FROM}::date`);
  const split = (d: string) => d.toLowerCase().match(/[a-z]+|\d+|[^\sa-z\d]/g) ?? [];
  const users = new Map<string, Set<string>>();
  for (const x of all) for (const w of split(x.description)) users.set(w, (users.get(w) ?? new Set()).add(x.authority));
  const safe = (d: string) => split(d).map((w) => (/\d/.test(w) ? "#" : /[a-z]/.test(w) && users.get(w)!.size < 10 ? "_" : w)).join(" ").slice(0, 230);
  const by = Map.groupBy([...all], (x) => planningTheme(x.description, x.reference, x.type, x.decision) as string);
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
      const rare: (readonly [string, number])[] = [];
      for (const id of [...GUIDE_COUNCILS, ...more]) {
        const said = await ctx.db.execute<{ state: string | null; decision: string | null; n: number }>(sql`
          select app_state as state, left(decision, 60) as decision, count(*)::int as n from planning_applications
          where authority = ${id} and start_date >= ${GUIDE_FROM}::date group by 1, 2`);
        const set = await ctx.db.execute<GuideApp & Record<string, unknown>>(sql`
          select reference, description, app_type as type, app_state as state, decided_date::text as decided, decision from planning_applications
          where authority = ${id} and reference is not null and start_date >= ${GUIDE_FROM}::date`);
        const aside = [...set]
          .filter((x) => outcome(x) === "answered")
          .map((x) => [`${planningTheme(x.description, x.reference, x.type, x.decision)} / ${x.type ?? "no type"} / ${applicationCode(x.reference) || "-"} / ${x.decision}`, 1] as const);
        ctx.log(`ASIDE ${id} ${commonWordings(aside)}`);
        // Letters that stand for a certificate, or for something PlanIt calls an amendment, show here when a council joins.
        ctx.log(`FILED ${id} ${commonWordings([...set].map((x) => [`${applicationCode(x.reference) || "-"} / ${x.type ?? "no type"} / ${planningTheme(x.description, x.reference, x.type, x.decision)}`, 1] as const))}`);
        const wordings = said.map((x) => [`${x.state ?? "none"} < ${x.decision ?? "blank"}`, x.n] as const);
        ctx.log(`EXPLAIN ${id} ${commonWordings(wordings)}`);
        rare.push(...wordings.filter(([, n]) => n < 10));
      }
      // Seen too seldom at each council to print there: a wording several share can still come to ten.
      ctx.log(`EXPLAIN rarer wordings, all councils together: ${commonWordings(rare)}`);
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
      const g = councilGuide([...apps], more.includes(id) ? null : ((await ctx.getState<HeldReasons>(`planning-reasons:${id}`)) ?? {}), new Date().toISOString().slice(0, 10), undefined, inEngland(id));
      ctx.log(`GUIDE ${JSON.stringify({ id, total: g.total, homes: g.homes, others: g.others, ...(ctx.args.explain === true ? { themes: g.themes, uses: g.uses } : {}) })}`);
    }
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
