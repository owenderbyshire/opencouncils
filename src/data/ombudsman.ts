import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { OmbudsmanState } from "../../pipeline/jobs/ombudsman";
import type { WelshLetter } from "../../pipeline/jobs/ombudsman-wales";
import { leftOut, one, sql } from "./db";

export type CouncilOmbudsman = OmbudsmanState["councils"][string];

async function state(): Promise<OmbudsmanState | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const r = await one<{ value: OmbudsmanState }>(sql`select value from pipeline_state where key = 'ombudsman'`).catch(leftOut(null));
  return r?.value ?? null;
}

/** Complaints about this council that reached the ombudsman (pipeline/jobs/ombudsman.ts): null when nothing is held for it. */
export async function councilOmbudsman(councilId: string): Promise<CouncilOmbudsman | null> {
  return (await state())?.councils[councilId] ?? null;
}

/** The Public Services Ombudsman for Wales's yearly letter to this council, as figures (pipeline/jobs/ombudsman-wales.ts): null outside Wales or when nothing is held. */
export async function councilWelshLetter(councilId: string): Promise<WelshLetter | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const r = await one<{ value: WelshLetter | null }>(sql`select value->'councils'->${councilId} as value from pipeline_state where key = 'ombudsman-wales'`).catch(leftOut(null));
  return r?.value ?? null;
}
