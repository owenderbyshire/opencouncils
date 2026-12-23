/**
 * Keeps the planning guide (planning.edau.uk) up to date: the newest applications and decisions from its councils'
 * registers, then the reasons for any new refusals.
 *
 *   pnpm pipeline planning-guide
 */
import { GUIDE_COUNCILS } from "../../src/lib/planning-guide";
import { PartialFailure, type Job } from "../lib/job";
import { arcusJob } from "./arcus";
import { planningReasonsJob } from "./planning-reasons";

export const planningGuideJob: Job = {
  name: "planning-guide",
  watches: arcusJob.watches,
  description: "New applications, decisions and refusal reasons for the planning guide's councils",
  async run(ctx) {
    const councils = GUIDE_COUNCILS.join(",");
    const problems: string[] = [];
    for (const [job, args] of [[arcusJob, { authority: councils }], [planningReasonsJob, { council: councils }]] as const) {
      try {
        await job.run({ ...ctx, args: { ...ctx.args, ...args } });
      } catch (e) {
        // One register out of reach shouldn't stop the reasons being read for the others.
        if (!(e instanceof PartialFailure)) throw e;
        problems.push(e.message);
      }
    }
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
