/**
 * Each English council's local plans, from the Government's planning data platform (Open Government Licence), for the
 * planning guide. Run by hand now and then. Kept in pipeline_state under `planning-plans`. The Government says the list
 * is still being filled in, so a council with nothing on it stays a gap.
 *
 *   pnpm pipeline planning-plans [--print]
 */
import { REGISTER } from "../../data/curated/councils";
import { fetchText } from "../lib/http";
import type { Job } from "../lib/job";
import { permission } from "../lib/robots";
import { plansByAuthority, type LocalPlan } from "../sources/local-plans";

const PLANS = "https://files.planning.data.gov.uk/dataset/local-plan.csv";
const AUTHORITIES = "https://files.planning.data.gov.uk/dataset/local-authority.csv";

export type PlanningPlans = { readAt: string; page: string; councils: Record<string, { adopted: LocalPlan[]; coming: LocalPlan | null }> };

export const planningPlansJob: Job = {
  name: "planning-plans",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'planning-plans'", expr: "value::text" }] }],
  description: "Local plans in force and on the way in England, from planning.data.gov.uk",
  async run(ctx) {
    for (const url of [PLANS, AUTHORITIES]) if ((await permission(url)) !== "allowed") throw new Error(`${url} is closed to us`);
    const [plans, authorities] = await Promise.all([PLANS, AUTHORITIES].map((u) => fetchText(u, { fresh: true, timeoutMs: 60_000 })));
    if (!plans.ok) throw new Error(plans.error);
    if (!authorities.ok) throw new Error(authorities.error);
    const byGss = plansByAuthority(plans.text, authorities.text);
    const councils: PlanningPlans["councils"] = {};
    for (const c of REGISTER.filter((x) => x.current && x.nation === "England" && x.gss)) {
      const mine = byGss.get(c.gss!);
      if (mine) councils[c.id] = mine;
    }
    const all = Object.values(councils);
    if (all.length < 200) throw new Error(`only ${all.length} councils matched: the list may have changed, so what was held stays`);
    ctx.log(`PLANS ${all.length} councils, ${all.filter((x) => x.adopted.length).length} with a plan in force, ${all.filter((x) => x.coming).length} with one on the way`);
    const next: PlanningPlans = { readAt: new Date().toISOString(), page: "https://www.planning.data.gov.uk/dataset/local-plan", councils };
    if (ctx.args.print === true) ctx.log(`HOLD ${JSON.stringify(next)}`);
    if (ctx.args.dry !== true) await ctx.setState("planning-plans", next);
  },
};
