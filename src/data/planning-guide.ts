import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { councilGuide, GUIDE_COUNCILS, GUIDE_FROM, type CouncilGuide, type GuideApp, type GuideCouncil, type GuideMore, type Reasons } from "@/lib/planning-guide";
import { registerEntry, type Nation } from "@/lib/register";
import { PLANNING_AUTHORITIES } from "../../data/curated/planning-authorities";
import type { PlanningFigures } from "../../pipeline/jobs/planning-figures";
import type { PlanningAppeals } from "../../pipeline/jobs/planning-appeals";
import type { PlanningPlans } from "../../pipeline/jobs/planning-plans";
import { one, rows, sql } from "./db";

/** The councils and parks read from UK PlanIt whose records are fit to show (pipeline/lib/planning-ready.ts). */
const readFromPlanit = async (): Promise<GuideMore> => (await one<{ value: GuideMore }>(sql`select value from pipeline_state where key = 'planning-guide-more'`))?.value ?? {};

/** The planning guide's figures and examples for one council. Null where the guide has no decisions of its. */
export async function planningCouncil(id: string): Promise<CouncilGuide | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("planning");
  const own = (GUIDE_COUNCILS as readonly string[]).includes(id);
  if (!own && !(await readFromPlanit())[id]) return null;
  const [apps, held] = await Promise.all([
    rows<GuideApp & { read: string }>(sql`
      select reference, description, app_type as type, app_state as state, start_date::text as start, decided_date::text as decided, decision, ward, address, url,
        (max(updated_at) over ())::date::text as read
      from planning_applications where authority = ${id} and reference is not null and start_date >= ${GUIDE_FROM}::date`),
    own ? one<{ value: Reasons }>(sql`select value from pipeline_state where key = ${`planning-reasons:${id}`}`) : null,
  ]);
  return apps.length ? councilGuide(apps, own ? (held?.value ?? {}) : null, apps[0].read) : null;
}

type NationKey = "england" | "scotland" | "wales" | "ni";
const NATION: Record<Nation, NationKey> = { England: "england", Scotland: "scotland", Wales: "wales", "Northern Ireland": "ni" };

/** What the guide opens with: official figures, why the councils it reads refuse, and which others it has decisions for. */
export type GuideOverview = {
  figures: PlanningFigures;
  appeals: PlanningAppeals | null;
  plans: PlanningPlans | null;
  read: { id: GuideCouncil; homes: CouncilGuide["homes"]; others: CouncilGuide["others"] }[];
  more: { id: string; name: string; nation: NationKey }[];
};

export async function planningOverview(): Promise<GuideOverview | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("planning");
  const [figures, appeals, plans, councils, planit] = await Promise.all([
    one<{ value: PlanningFigures }>(sql`select value from pipeline_state where key = 'planning-figures'`),
    one<{ value: PlanningAppeals }>(sql`select value from pipeline_state where key = 'planning-appeals'`),
    one<{ value: PlanningPlans }>(sql`select value from pipeline_state where key = 'planning-plans'`),
    Promise.all(GUIDE_COUNCILS.map(async (id) => [id, await planningCouncil(id)] as const)),
    readFromPlanit(),
  ]);
  if (!figures?.value.england) return null;
  return {
    figures: figures.value,
    appeals: appeals?.value ?? null,
    plans: plans?.value ?? null,
    read: councils.flatMap(([id, c]) => (c ? [{ id, homes: c.homes, others: c.others }] : [])),
    more: Object.keys(planit).flatMap((id) => {
      const council = registerEntry(id);
      if (council) return [{ id, name: council.short, nation: NATION[council.nation] }];
      const park = PLANNING_AUTHORITIES.find((a) => a.id === id);
      return park ? [{ id, name: park.nameEn, nation: "wales" as const }] : [];
    }),
  };
}
