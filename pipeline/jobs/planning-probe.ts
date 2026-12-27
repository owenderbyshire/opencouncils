/**
 * For checking planning sources: how much of each authority's official count we hold (--completeness), and whether each
 * authority's planning register answers and which system it runs on (--registers). Changes nothing.
 */
import { PLANNING_AUTHORITIES } from "../../data/curated/planning-authorities";
import { fetchText } from "../lib/http";
import { sql } from "drizzle-orm";
import type { Job } from "../lib/job";

export const planningProbeJob: Job = {
  name: "planning-probe",
  description: "Counts how complete the planning records are and whether each planning register answers",
  async run(ctx) {
    if (ctx.args.completeness === true) {
      // Every quarter with both counts, for authorities held in full for that quarter.
      const rows = await ctx.db.execute<{ a: string; s: string; n: number; ours: number; d: string }>(sql`
        with official as (
          select c->>'authority' as a, (c->>'start')::date as s, (c->>'end')::date as e, (c->>'received')::int as n
          from pipeline_state, jsonb_array_elements(value->'counts') c where key = 'planning-official'),
        cov as (select k as a, v::date as d from pipeline_state, jsonb_each_text(value) as x(k, v) where key = 'planning-coverage')
        select o.a, o.s::text as s, o.n, cov.d::text as d,
          (select count(*) from planning_applications p where p.authority = o.a and p.start_date between o.s and o.e)::int as ours
        from official o join cov on cov.a = o.a where cov.d <= o.s order by o.a, o.s`);
      for (const r of rows) ctx.log(`COMP ${r.a} ${r.s} ours ${r.ours} official ${r.n} (${Math.round((100 * r.ours) / Math.max(1, r.n))}%)`);
    }
    if (ctx.args.registers === true) {
      for (const a of PLANNING_AUTHORITIES) {
        const r = await fetchText(a.portal, { fresh: true });
        const kind = !r.ok
          ? r.error.slice(0, 80)
          : /online-applications|Idox|idox/i.test(r.text)
            ? "idox"
            : /agileapplications|Agile/i.test(r.text)
              ? "agile"
              : /tascomi/i.test(r.text)
                ? "tascomi"
                : /salesforce|force\.com|lightning/i.test(r.text)
                  ? "salesforce"
                  : /Northgate|PlanningExplorer/i.test(r.text)
                    ? "northgate"
                    : `other (${r.text.length} chars)`;
        ctx.log(`REG ${a.id} ${a.portal} => ${kind}`);
      }
    }
  },
};
