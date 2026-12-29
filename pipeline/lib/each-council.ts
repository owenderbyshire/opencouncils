import type { JobContext } from "./job";
import { forPublicLog } from "./public-log";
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
 *
 * An error at one council doesn't stop the others. The job still ends as failed, once they have been read. When as many break off as
 * are read at a time, the fault isn't theirs, and no more are started.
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
  const brokeOff: unknown[] = [];
  let notStarted = 0;
  await mapLimit(councils, COUNCILS_AT_ONCE, async (council) => {
    if (brokeOff.length >= COUNCILS_AT_ONCE) {
      notStarted++;
      return;
    }
    if (Date.now() > deadline) {
      skipped.push(council.id);
      return;
    }
    const t = Date.now();
    try {
      await fn(council);
    } catch (err) {
      brokeOff.push(err);
      ctx.warn(`${council.id}: broke off, and is left for the next run: ${forPublicLog(err).split("\n")[0]}`);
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
  if (brokeOff.length) {
    ctx.count("brokeOff", brokeOff.length);
    if (notStarted) ctx.count("notStarted", notStarted);
    throw brokeOff[0];
  }
  return { skipped };
}
