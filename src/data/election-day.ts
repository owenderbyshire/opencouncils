import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { withAlsoVoting, type ElectionDay } from "@/lib/also-voting";
import type { ElectionDayState } from "../../pipeline/jobs/election-day";
import type { ComingByElections } from "../../pipeline/sources/dc-results";
import { leftOut, one, sql } from "./db";

/**
 * The councils voting on the next election day (pipeline/jobs/election-day.ts), with the wards that have a by-election to
 * come (pipeline/jobs/ward-by-elections.ts): null until the list has been read.
 */
export async function electionDay(): Promise<ElectionDay | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const [r, coming] = await Promise.all([
    one<{ value: ElectionDayState }>(sql`select value from pipeline_state where key = 'election-day'`).catch(leftOut(null)),
    one<{ list: ComingByElections["list"] | null }>(sql`select value->'list' as list from pipeline_state where key = 'coming-by-elections'`).catch(leftOut(null)),
  ]);
  return r?.value && Object.keys(r.value.councils ?? {}).length ? { ...withAlsoVoting(r.value), byElections: coming?.list ?? [] } : null;
}
