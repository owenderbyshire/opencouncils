import type { JobContext } from "./job";
import { COUNCILS_AT_ONCE, mapLimit } from "./util";

/** Minutes a job may keep starting councils. A normal run takes 40 minutes or less per job; this catches a run that has gone wrong. */
export function councilBudgetMinutes(): number {
  const n = Number(process.env.PIPELINE_COUNCIL_BUDGET_MIN ?? 75);
  return Number.isFinite(n) && n > 0 ? n : 75;
}

/**
 * Runs `fn` over councils, COUNCILS_AT_ONCE at a time, and records how long each council took.
 * Once the time budget is spent no new council is started: a council not reached keeps its last good copy and is named in a warning,
 * and the next run reads it. Councils already running are left to finish.
 */
export async function eachCouncil<T extends { id: string }>(
  ctx: Pick<JobContext, "log" | "warn" | "count">,
  councils: T[],
  fn: (council: T) => Promise<void>,
  budgetMinutes = councilBudgetMinutes(),
): Promise<{ skipped: string[] }> {
  const started = Date.now();
  const deadline = started + budgetMinutes * 60_000;
  const took: Array<{ id: string; ms: number }> = [];
  const skipped: string[] = [];
  await mapLimit(councils, COUNCILS_AT_ONCE, async (council) => {
    if (Date.now() > deadline) {
      skipped.push(council.id);
      return;
    }
    const t = Date.now();
    try {
      await fn(council);
    } finally {
      took.push({ id: council.id, ms: Date.now() - t });
    }
  });
  took.sort((a, b) => b.ms - a.ms);
  const minutes = (ms: number) => `${Math.round(ms / 60_000)} min`;
  ctx.log(
    `slowest councils: ${took
      .slice(0, 5)
      .map((c) => `${c.id} ${minutes(c.ms)}`)
      .join(", ")} (loop took ${minutes(Date.now() - started)})`,
  );
  if (skipped.length) {
    ctx.warn(`time budget of ${budgetMinutes} min spent: ${skipped.length} councils not reached this run and left as they were (${skipped.join(", ")})`);
    ctx.count("budgetSkipped", skipped.length);
  }
  return { skipped };
}
