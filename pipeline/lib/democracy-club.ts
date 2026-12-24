/**
 * Democracy Club's refusals, for the jobs that read its open results export (pipeline/sources/dc-results.ts). A refusal
 * to any of them is kept in one place, the by-elections job's state, and stops them all: none asks again by itself.
 */
import { withRefusal, type WardByElectionsState, type WardResult } from "../sources/dc-results";
import type { JobContext } from "./job";

/** The waits between files, and between councils' boundaries: the site blocked a faster read on 23 December 2026. */
export const FILE_WAIT_MS = 15_000;
export const COUNCIL_WAIT_MS = 2_000;
export const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** One day's file in a line for the log: what it holds, and what it leaves unsaid. */
export function daySummary(date: string, day: Map<string, Map<string, WardResult>>): string {
  const wards = [...day.values()].flatMap((w) => [...w.values()]);
  const n = (test: (w: WardResult) => boolean) => wards.filter(test).length;
  const named = n((w) => !!w.calledOff && w.candidates.some((c) => c.elected));
  const marked = named ? ` (${named} with someone marked as elected all the same)` : "";
  return `${date}: ${wards.length} wards in ${day.size} councils, ${n((w) => w.candidates.every((c) => c.votes !== null))} with every vote counted, ${n((w) => !w.calledOff && w.candidates.some((c) => c.elected))} with a winner named, ${n((w) => !!w.uncontested)} won without a vote, ${n((w) => !!w.putOff)} voted on a later day, ${n((w) => !!w.calledOff)} called off with no later vote here${marked}, ${n((w) => !!w.winnersMissing && !w.calledOff)} cancelled with a winner missing`;
}

/** When the source refused us, and how to record a refusal met on this run. `dry` records nothing. */
export async function refusals(ctx: JobContext, dry: boolean): Promise<{ refusedAt: string | null; refused: () => Promise<void> }> {
  const held = await ctx.getState<WardByElectionsState>("ward-by-elections");
  return {
    refusedAt: held?.refusedAt ?? null,
    refused: async () => {
      if (!dry) await ctx.setState("ward-by-elections", withRefusal(held, new Date().toISOString()));
    },
  };
}
