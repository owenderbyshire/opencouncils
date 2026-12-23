import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { councilGuide, GUIDE_COUNCILS, GUIDE_FROM, type CouncilGuide, type GuideApp, type GuideCouncil, type Reasons } from "@/lib/planning-guide";
import type { PlanningFigures } from "../../pipeline/jobs/planning-figures";
import { one, rows, sql } from "./db";

/** The planning guide's figures and examples for one of the councils it reads. Null where nothing is held. */
export async function planningCouncil(id: GuideCouncil): Promise<CouncilGuide | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("planning");
  const [apps, held] = await Promise.all([
    rows<GuideApp & { read: string }>(sql`
      select reference, description, app_type as type, app_state as state, start_date::text as start, decided_date::text as decided, decision, ward, address, url,
        (max(updated_at) over ())::date::text as read
      from planning_applications where authority = ${id} and reference is not null and start_date >= ${GUIDE_FROM}::date`),
    one<{ value: Reasons }>(sql`select value from pipeline_state where key = ${`planning-reasons:${id}`}`),
  ]);
  return apps.length ? councilGuide(apps, held?.value ?? {}, apps[0].read) : null;
}

/** What the guide opens with: official figures for every planning authority, and why the councils it reads refuse. */
export type GuideOverview = { figures: PlanningFigures; read: { id: GuideCouncil; homes: CouncilGuide["homes"]; others: CouncilGuide["others"] }[] };

export async function planningOverview(): Promise<GuideOverview | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("planning");
  const [figures, councils] = await Promise.all([
    one<{ value: PlanningFigures }>(sql`select value from pipeline_state where key = 'planning-figures'`),
    Promise.all(GUIDE_COUNCILS.map(async (id) => [id, await planningCouncil(id)] as const)),
  ]);
  if (!figures?.value.england) return null;
  return { figures: figures.value, read: councils.flatMap(([id, c]) => (c ? [{ id, homes: c.homes, others: c.others }] : [])) };
}
