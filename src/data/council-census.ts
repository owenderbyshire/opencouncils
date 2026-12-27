import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CURRENT_COUNCILS } from "@data/curated/councils";
import type { CensusAreasState } from "../../pipeline/jobs/census-areas";
import { councilCensus, type CouncilCensus } from "@/lib/council-census";
import { leftOut, one, sql } from "./db";
import type { ApiList } from "./open-data";

/** What the census says about each council's area as a whole, kept by the census-areas job. Councils are never ranked. */
export const COUNCIL_CENSUS_LICENCE =
  "Census 2021: Office for National Statistics. Scotland's Census 2022: National Records of Scotland. Both Open Government Licence v3.0. Councils created since the census, and all of Scotland's, are added up from the census's output areas.";

async function councilCensusRows(): Promise<CouncilCensus[]> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const held = await one<Pick<CensusAreasState, "councils" | "nations">>(sql`select value->'councils' as councils, value->'nations' as nations from pipeline_state where key = 'census-areas'`).catch(leftOut(null));
  return held?.councils && held.nations ? councilCensus(CURRENT_COUNCILS, held) : [];
}

export async function apiCouncilCensus(council: string | null, page: number, size: number): Promise<ApiList> {
  const all = (await councilCensusRows()).filter((r) => !council || r.council === council);
  return { total: all.length, page, pageSize: size, rows: all.slice((page - 1) * size, page * size) as unknown as ApiList["rows"] };
}
