import { sql } from "drizzle-orm";

/**
 * For `pipeline_runs`: a job run whole, as the daily run starts it. One council, a repair or only a look asked for by
 * hand has its options kept with it (`runJob` in pipeline/lib/job.ts), and doesn't count as the day's update.
 */
export const WHOLE_RUN = sql`not coalesce(stats ? 'options', false)`;
