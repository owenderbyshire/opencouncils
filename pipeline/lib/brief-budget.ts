/**
 * The monthly cap on the written overviews: each topic's "This month" and
 * each council's "At a glance" (pipeline/jobs/topic-briefs.ts and
 * council-briefs.ts). One cap for the two together, £25 a month, agreed with
 * Owen on 20 December 2026. It is set here in code and nowhere else.
 *
 * Spending is counted from a ledger of every call's cost, written or failed,
 * so a reply that is thrown away still counts. The overviews now held record
 * their own cost too; the larger of the two is taken.
 */
import { sql } from "drizzle-orm";
import { USD_TO_GBP, costPence, type TokenUsage } from "../../src/lib/ai/config";
import type { JobContext } from "./job";

export const BRIEFS_MONTHLY_BUDGET_GBP = 25;

/**
 * A run stops this far short of the cap: one overview's calls are under way at
 * a time, and none has cost more than this.
 */
const RESERVE_PENCE = 40;

/** Anthropic's web search costs $10 for 1,000 searches, on top of the tokens (platform.claude.com/docs/en/about-claude/pricing). */
const SEARCH_USD = 0.01;

type Usage = TokenUsage & { server_tool_use?: { web_search_requests?: number | null } | null };

/** Cost of one call in pence: its tokens and any web searches it made. */
export function callPence(model: string, usage: Usage): number {
  return costPence(model, usage) + (usage.server_tool_use?.web_search_requests ?? 0) * SEARCH_USD * USD_TO_GBP * 100;
}

const spendKey = (month: string) => `briefs:spend:${month}`;

/** Pence left under a month's cap, given the ledger and what the overviews held record. Pure, so it can be tested. */
export function briefRoomPence(ledger: number, held: number, capGbp = BRIEFS_MONTHLY_BUDGET_GBP, reserve = RESERVE_PENCE): number {
  return capGbp * 100 - Math.max(ledger, held) - reserve;
}

/** Pence the overviews have spent in a month ("2026-12"): on the ledger, and as recorded on the overviews held. */
export async function briefSpending(ctx: JobContext, month: string): Promise<{ ledger: number; held: number }> {
  const [l] = await ctx.db.execute<{ pence: number }>(sql`select coalesce((value->>'pence')::float8, 0) as pence from pipeline_state where key = ${spendKey(month)}`);
  const [h] = await ctx.db.execute<{ pence: number }>(sql`
    select (coalesce((select sum(cost_pence) from topic_briefs where month = ${month}), 0)
          + coalesce((select sum(cost_pence) from council_briefs where month = ${month}), 0))::float8 as pence`);
  return { ledger: Number(l?.pence ?? 0), held: Number(h?.pence ?? 0) };
}

/** Pence a run may still spend this month. */
export async function briefRoom(ctx: JobContext, month: string): Promise<number> {
  const s = await briefSpending(ctx, month);
  return briefRoomPence(s.ledger, s.held);
}

/** Adds a call's cost to the month's ledger in one statement, so runs side by side never lose an update. */
export async function recordBriefSpend(ctx: JobContext, month: string, pence: number): Promise<void> {
  if (!(pence > 0)) return;
  await ctx.db.execute(sql`
    insert into pipeline_state (key, value, updated_at)
    values (${spendKey(month)}, jsonb_build_object('pence', ${pence}::float8), now())
    on conflict (key) do update
      set value = jsonb_build_object('pence', coalesce((pipeline_state.value->>'pence')::float8, 0) + ${pence}::float8),
          updated_at = now()`);
}
