import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CURRENT_COUNCILS } from "@data/curated/councils";
import type { CouncilServicesState } from "../../pipeline/jobs/council-services";
import type { EnglandServicesState } from "../../pipeline/jobs/council-services-england";
import type { PlanningFigures } from "../../pipeline/jobs/planning-figures";
import type { RegulatorsState } from "../../pipeline/jobs/regulators";
import { councilServices, type CouncilServices } from "@/lib/council-services";
import { englishCouncilServices } from "@/lib/council-services-england";
import { leftOut, one, sql } from "./db";
import type { ApiList } from "./open-data";

/** Each council's services in official figures, beside what people who use them or live there said. Wales and England. Councils are never ranked. */
export const COUNCIL_SERVICES_LICENCE =
  "Wales: Welsh Government (StatsWales and the development management survey), and a few answers from each council's own survey of residents. A survey belongs to its council: `survey.licence` gives the open licence it is under, where there is one. England: the Department for Education, the Department for Transport, the Department for Environment, Food and Rural Affairs, the Ministry of Housing, Communities and Local Government, the Department of Health and Social Care, the Regulator of Social Housing and the Office for National Statistics; ratings are the Care Quality Commission's and Ofsted's own. Official figures are under the Open Government Licence v3.0. Some shares and all figures per person are worked out from the publisher's counts. The source of each figure is linked beside it.";

/** The most councils in one page: an English council's row is about 15 KB, and Vercel sends 4.5 MB at most. */
const PAGE_MAX = 100;

async function councilServicesRows(): Promise<CouncilServices[]> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const held = await one<{ wales: CouncilServicesState | null; england: EnglandServicesState | null; planning: PlanningFigures | null; regulators: RegulatorsState | null }>(sql`
    select (select value from pipeline_state where key = 'council-services') as wales,
      (select value from pipeline_state where key = 'council-services-england') as england,
      (select value from pipeline_state where key = 'planning-figures') as planning,
      (select value from pipeline_state where key = 'regulators') as regulators`).catch(leftOut(null));
  return [
    ...(held?.england ? englishCouncilServices(CURRENT_COUNCILS, { services: held.england, planning: held.planning?.england, regulators: held.regulators }) : []),
    ...(held?.wales ? councilServices(CURRENT_COUNCILS, held.wales, held.planning?.wales) : []),
  ];
}

export async function apiCouncilServices(council: string | null, page: number, asked: number): Promise<ApiList> {
  const size = Math.min(asked, PAGE_MAX);
  const all = (await councilServicesRows()).filter((r) => !council || r.council === council);
  return { total: all.length, page, pageSize: size, rows: all.slice((page - 1) * size, page * size) as unknown as ApiList["rows"] };
}
