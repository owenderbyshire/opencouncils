import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { ElectionDayState } from "../../pipeline/jobs/election-day";
import { leftOut, one, sql } from "./db";

export type { ElectionDayState } from "../../pipeline/jobs/election-day";
export type { CouncilElection } from "../../pipeline/sources/every-election";

/** The councils voting on the next election day (pipeline/jobs/election-day.ts): null until the list has been read. */
export async function electionDay(): Promise<ElectionDayState | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const r = await one<{ value: ElectionDayState }>(sql`select value from pipeline_state where key = 'election-day'`).catch(leftOut(null));
  return r?.value && Object.keys(r.value.councils ?? {}).length ? r.value : null;
}
