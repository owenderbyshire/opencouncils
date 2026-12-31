/** When a council's own records were last read: asked by its pages, and by the nightly job that tells them of a change. */
import { sql, type SQL } from "drizzle-orm";

/** Days without a successful read after which a council's page says so. Councils are read every night. */
export const LATE_AFTER_DAYS = 7;

/**
 * The day, in London, that a council's site last answered us, for Postgres: with its councillors, its calendar or a
 * meeting. One of them alone isn't enough. A list of councillors that can't be taken in keeps its old date, and a meeting
 * is stamped only when it changes. Null when we have never read it.
 */
export const lastReadOf = (councilId: SQL): SQL => sql`(greatest(
  (select max(updated_at) from councillors where council_id = ${councilId} and current),
  (select read_at from source_reads where council_id = ${councilId} and source = 'calendar'),
  (select max(detail_fetched_at) from meetings where council_id = ${councilId})
) at time zone 'Europe/London')::date::text`;
