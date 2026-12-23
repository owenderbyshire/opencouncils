import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { councilGuide, GUIDE_COUNCILS, GUIDE_FROM, type CouncilGuide, type GuideApp, type GuideCouncil, type Reasons } from "@/lib/planning-guide";
import { one, rows, sql } from "./db";

/** The planning guide's figures and examples for each council it covers. Null where nothing is held. */
export async function planningGuide(): Promise<Record<GuideCouncil, CouncilGuide> | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("planning");
  const made = await Promise.all(
    GUIDE_COUNCILS.map(async (id) => {
      const [apps, held] = await Promise.all([
        rows<GuideApp & { read: string }>(sql`
          select reference, description, app_type as type, app_state as state, start_date::text as start, decided_date::text as decided, decision, ward, address, url,
            (max(updated_at) over ())::date::text as read
          from planning_applications where authority = ${id} and reference is not null and start_date >= ${GUIDE_FROM}::date`),
        one<{ value: Reasons }>(sql`select value from pipeline_state where key = ${`planning-reasons:${id}`}`),
      ]);
      return apps.length ? ([id, councilGuide(apps, held?.value ?? {}, apps[0].read)] as const) : null;
    }),
  );
  return made.every((m) => m !== null) ? (Object.fromEntries(made) as Record<GuideCouncil, CouncilGuide>) : null;
}
