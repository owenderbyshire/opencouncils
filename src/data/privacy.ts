import "server-only";
import { sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { rows } from "./db";

/**
 * The day from which every address of someone who stopped the emails, or never confirmed them, goes within 30 days, or
 * null until that is so and while the deletion is switched off (pipeline/jobs/expire-subscribers.ts). The privacy notice
 * says how long we keep an address, and Edau Legal allows it the 30 days only from then.
 */
export async function oldAddressesDeletedSince(): Promise<string | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const [state] = await rows<{ since: string | null }>(sql`select value->>'since' as since from pipeline_state where key = 'expire-subscribers'`);
  return state?.since ?? null;
}
