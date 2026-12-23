/**
 * Wales's planning applications for the planning guide, from opencouncil.wales, which reads them from UK PlanIt every
 * night. Reading its open data feed means PlanIt isn't asked twice. The councils the guide reads for itself are left out.
 *
 *   pnpm pipeline planning-wales [--dry]    --dry saves nothing, and counts what each authority's records hold
 */
import { PLANNING_AUTHORITIES } from "../../data/curated/planning-authorities";
import { GUIDE_COUNCILS, GUIDE_FROM } from "../../src/lib/planning-guide";
import { planningStatus } from "../../src/lib/planning-status";
import { fetchJson } from "../lib/http";
import { PartialFailure, type Job } from "../lib/job";
import type { Application } from "../sources/planit";
import { saveApplications } from "./planning";

const FEED = "https://opencouncil.wales/api/v1/planning";
const SIZE = 1000;

/** A row of the feed. Its field names are the same as this site's own /api/v1/planning. */
export type FeedRow = { authority: string; reference: string | null; address: string | null; postcode: string | null; description: string | null; type: string | null; state: string | null; received: string | null; decided: string | null; decision: string | null; ward: string | null; lat: number | null; lng: number | null; councilUrl: string | null };

export const fromFeed = (r: FeedRow): Application | null =>
  !r.reference || !r.authority
    ? null
    : {
        name: `opencouncil.wales/${r.authority}/${r.reference}`,
        authority: r.authority,
        reference: r.reference,
        address: r.address,
        postcode: r.postcode,
        description: r.description,
        appType: r.type,
        appState: r.state,
        appSize: null,
        startDate: r.received,
        consultedDate: null,
        decidedDate: r.decided,
        targetDate: null,
        decision: r.decision,
        decidedBy: null,
        ward: r.ward,
        homes: null,
        lat: r.lat,
        lng: r.lng,
        url: r.councilUrl,
        docsUrl: null,
        commentUrl: null,
        planitLink: null,
        lastChanged: null,
      };

export const planningWalesJob: Job = {
  name: "planning-wales",
  watches: [{ tags: ["planning"], sources: [{ table: "planning_applications" }] }],
  description: "Wales's planning applications for the planning guide, from opencouncil.wales",
  async run(ctx) {
    const problems: string[] = [];
    for (const { id } of PLANNING_AUTHORITIES.filter((a) => !(GUIDE_COUNCILS as readonly string[]).includes(a.id))) {
      const apps: Application[] = [];
      let total = 0;
      for (let page = 1; page <= 10; page++) {
        const r = await fetchJson<{ total: number; rows: FeedRow[] }>(`${FEED}?authority=${id}&from=${GUIDE_FROM}&page=${page}&size=${SIZE}`, { timeoutMs: 60_000 });
        if (!r.ok) {
          problems.push(`${id}: ${r.error.slice(0, 120)}`);
          break;
        }
        if (page === 1 && ctx.args.dry === true && !ctx.stats.fields) {
          ctx.log(`FIELDS ${Object.keys(r.data.rows[0] ?? {}).join(", ")}`);
          ctx.count("fields", Object.keys(r.data.rows[0] ?? {}).length);
        }
        total = r.data.total;
        for (const row of r.data.rows) {
          const app = fromFeed(row);
          if (app) apps.push(app);
        }
        if (page * SIZE >= total) break;
      }
      if (ctx.args.dry === true) {
        const by = new Map<string, { n: number; out: number }>();
        for (const a of apps) {
          const m = by.get((a.startDate ?? "").slice(0, 7)) ?? { n: 0, out: 0 };
          m.n++;
          if (!["waiting", "unknown"].includes(planningStatus(a))) m.out++;
          by.set((a.startDate ?? "").slice(0, 7), m);
        }
        ctx.log(`FEED ${id} ${total} listed, ${apps.length} with a reference: ${[...by].sort().map(([m, x]) => `${m} ${x.out}/${x.n}`).join("; ")}`);
      } else await saveApplications(ctx, apps, { fill: true });
      ctx.count("applications", apps.length);
    }
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
