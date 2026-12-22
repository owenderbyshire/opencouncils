import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { OmbudsmanState } from "../../pipeline/jobs/ombudsman";
import { one, sql } from "./db";

export type CouncilOmbudsman = OmbudsmanState["councils"][string];

async function state(): Promise<OmbudsmanState | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const r = await one<{ value: OmbudsmanState }>(sql`select value from pipeline_state where key = 'ombudsman'`).catch(() => null);
  return r?.value ?? null;
}

/** Complaints about this council that reached the ombudsman (pipeline/jobs/ombudsman.ts): null when nothing is held for it. */
export async function councilOmbudsman(councilId: string): Promise<CouncilOmbudsman | null> {
  return (await state())?.councils[councilId] ?? null;
}
