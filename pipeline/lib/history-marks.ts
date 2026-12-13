/**
 * Where a council's meetings were read without their reports. The history run (pipeline/jobs/history.ts) reads past
 * meetings that way and keeps the date its reading started from; the summaries job writes nothing for a meeting
 * before it.
 */
import type { JobContext } from "./job";

/** Meetings of this council before this date were read without their reports. */
export const noReportsKey = (council: string) => `history-no-reports-${council}`;

/** The date before which a council's meetings were read without their reports, or null when all it holds came with them. */
export async function historyReadBefore(ctx: Pick<JobContext, "getState">, council: string): Promise<string | null> {
  const v = await ctx.getState<string>(noReportsKey(council));
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}
