import "server-only";
import { sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { rows } from "./db";

/**
 * The day we began deleting the addresses of people who stop the emails or never confirm them, or null while that is
 * switched off (pipeline/jobs/expire-subscribers.ts). The privacy notice says how long we keep an address, so its words
 * change with the switch.
 */
export async function oldAddressesDeletedSince(): Promise<string | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const [state] = await rows<{ on: string | null }>(sql`select value->>'on' as "on" from pipeline_state where key = 'expire-subscribers'`);
  return state?.on ?? null;
}
