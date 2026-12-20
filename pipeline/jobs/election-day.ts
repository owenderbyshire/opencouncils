/**
 * Which councils vote on the next ordinary election day (ELECTION_DAY in
 * data/curated/elections.ts), read from Democracy Club's Every Election and
 * kept as one `pipeline_state` entry, "election-day". Changes nothing when the
 * read fails or comes back much shorter than what is held.
 *
 *   pnpm pipeline election-day [--file saved.json]
 */
import { readFileSync } from "node:fs";
import { ELECTION_DAY } from "../../data/curated/elections";
import { REGISTER } from "../../data/curated/councils";
import type { Job } from "../lib/job";
import { argString } from "../lib/util";
import { parseElections, readElections, type CouncilElection, type RawElection } from "../sources/every-election";

export interface ElectionDayState {
  date: string;
  readAt: string;
  /** By council id. */
  councils: Record<string, CouncilElection>;
}

export const electionDayJob: Job = {
  name: "election-day",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'election-day'", expr: "value::text" }] }],
  description: "Which councils hold an election on the next election day, from Democracy Club",
  async run(ctx) {
    const file = argString(ctx.args, "file");
    let byCode: Map<string, CouncilElection>;
    if (file) {
      const saved = JSON.parse(readFileSync(file, "utf8")) as RawElection[] | { results: RawElection[] };
      byCode = parseElections(Array.isArray(saved) ? saved : saved.results, ELECTION_DAY);
    } else {
      const r = await readElections(ELECTION_DAY);
      if (!r.ok) {
        ctx.warn(`could not be read (${r.error}); keeping what was held`);
        return;
      }
      byCode = r.data;
    }
    const idByCode = new Map(REGISTER.filter((c) => c.current).map((c) => [c.code, c.id]));
    const councils: ElectionDayState["councils"] = {};
    for (const [code, e] of byCode) {
      const id = idByCode.get(code);
      if (!id) {
        ctx.warn(`${e.id}: no current council with the code ${code}`);
        ctx.count("unmatched");
        continue;
      }
      councils[id] = e;
    }
    const before = await ctx.getState<ElectionDayState>("election-day");
    const had = before?.date === ELECTION_DAY ? Object.keys(before.councils).length : 0;
    const n = Object.keys(councils).length;
    if (n < had / 2) throw new Error(`only ${n} councils came back where ${had} were held; nothing changed`);
    await ctx.setState("election-day", { date: ELECTION_DAY, readAt: new Date().toISOString(), councils } satisfies ElectionDayState);
    ctx.count("councils voting", n);
    ctx.count("wards listed", Object.values(councils).reduce((s, c) => s + c.wards, 0));
  },
};
