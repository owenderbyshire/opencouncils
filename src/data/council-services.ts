import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CURRENT_COUNCILS } from "@data/curated/councils";
import type { CouncilServicesState } from "../../pipeline/jobs/council-services";
import type { NationFigures } from "../../pipeline/jobs/planning-figures";
import { councilServices, type CouncilServices } from "@/lib/council-services";
import { one, sql } from "./db";
import type { ApiList } from "./open-data";

/** Each council's services in official figures, beside what residents told the council. Wales only so far. Councils are never ranked. */
export const COUNCIL_SERVICES_LICENCE =
  "Official figures: Welsh Government (StatsWales and the development management survey), Open Government Licence v3.0. Shares and figures per person or per 10,000 people are worked out from its counts. What residents said: each council's own survey, as it published it, linked in each row.";

async function councilServicesRows(): Promise<CouncilServices[]> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const held = await one<{ services: CouncilServicesState | null; planning: NationFigures | null }>(sql`
    select (select value from pipeline_state where key = 'council-services') as services,
      (select value->'wales' from pipeline_state where key = 'planning-figures') as planning`).catch(() => null);
  return held?.services ? councilServices(CURRENT_COUNCILS, held.services, held.planning ?? undefined) : [];
}

export async function apiCouncilServices(council: string | null, page: number, size: number): Promise<ApiList> {
  const all = (await councilServicesRows()).filter((r) => !council || r.council === council);
  return { total: all.length, page, pageSize: size, rows: all.slice((page - 1) * size, page * size) as unknown as ApiList["rows"] };
}
