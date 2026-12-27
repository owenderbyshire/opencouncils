/**
 * Wales's planning applications for the planning guide, from opencouncil.wales, which reads them from UK PlanIt every
 * night. Reading its open data feed means PlanIt isn't asked twice. The councils the guide reads for itself are left out.
 *
 *   pnpm pipeline planning-wales
 */
import { PLANNING_AUTHORITIES } from "../../data/curated/planning-authorities";
import { GUIDE_COUNCILS, GUIDE_FROM, WELSH_FEED } from "../../src/lib/planning-guide";
import { fetchJson } from "../lib/http";
import { PartialFailure, type Job } from "../lib/job";
import { listReady, PLANNING_WATCHES } from "../lib/planning-ready";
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
        name: `${WELSH_FEED}${r.authority}/${r.reference}`,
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
  watches: PLANNING_WATCHES,
  description: "Wales's planning applications for the planning guide, from opencouncil.wales",
  async run(ctx) {
    const problems: string[] = [];
    const read = (await ctx.getState<Record<string, string>>("planning-wales")) ?? {};
    for (const { id } of PLANNING_AUTHORITIES.filter((a) => !(GUIDE_COUNCILS as readonly string[]).includes(a.id))) {
      const apps: Application[] = [];
      let whole = false;
      for (let page = 1; page <= 20; page++) {
        const r = await fetchJson<{ total: number; rows: FeedRow[] }>(`${FEED}?authority=${id}&from=${GUIDE_FROM}&page=${page}&size=${SIZE}`, { timeoutMs: 60_000 });
        if (!r.ok) {
          problems.push(`${id}: ${r.error.slice(0, 120)}`);
          break;
        }
        apps.push(...r.data.rows.flatMap((row) => fromFeed(row) ?? []));
        if (page * SIZE >= r.data.total) {
          whole = true;
          break;
        }
      }
      await saveApplications(ctx, apps, { fill: true });
      if (whole) read[id] = new Date().toISOString();
      ctx.count("applications", apps.length);
    }
    await ctx.setState("planning-wales", read);
    await listReady(ctx);
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
