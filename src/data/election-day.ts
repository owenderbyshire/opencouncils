import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { withAlsoVoting, type ElectionDay } from "@/lib/also-voting";
import type { ElectionDayState } from "../../pipeline/jobs/election-day";
import { leftOut, one, sql } from "./db";

/** The councils voting on the next election day (pipeline/jobs/election-day.ts): null until the list has been read. */
export async function electionDay(): Promise<ElectionDay | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const r = await one<{ value: ElectionDayState }>(sql`select value from pipeline_state where key = 'election-day'`).catch(leftOut(null));
  return r?.value && Object.keys(r.value.councils ?? {}).length ? withAlsoVoting(r.value) : null;
}
