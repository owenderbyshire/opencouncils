/**
 * Paid briefings: prices, switches and the monthly AI cap. Shared by the
 * website and the pipeline, so nothing here may be server-only.
 *
 * A reader buys credits (one for £10, six for £50) and spends one on a
 * written briefing about a council or a subject across every council, built
 * from the meeting records OpenCouncils already holds. Off until
 * BRIEFINGS_PAID=1. Writing briefings has its own monthly cap
 * (BRIEFING_MONTHLY_BUDGET_GBP, £20, agreed with Owen on 29 November 2026),
 * apart from the £60 cap on meeting summaries.
 */

/** Off unless BRIEFINGS_PAID=1 (Vercel and the GitHub Actions variables). */
export const BRIEFINGS_PAID = process.env.BRIEFINGS_PAID === "1";

/** The monthly cap on what writing briefings may spend, in pounds. */
export const BRIEFING_MONTHLY_BUDGET_GBP = Number(process.env.BRIEFING_MONTHLY_BUDGET_GBP || 20);

/** New orders stop when less than this is left under the cap, so a briefing already ordered can always be written. */
export const BRIEFING_HEADROOM_PENCE = 100;

/** Credit packs. Prices in pence, as charged (no VAT: the company isn't registered). */
export const PACKS = {
  one: { credits: 1, pence: 1000 },
  six: { credits: 6, pence: 5000 },
} as const;

export type PackId = keyof typeof PACKS;

export function isPack(x: unknown): x is PackId {
  return typeof x === "string" && Object.hasOwn(PACKS, x);
}

export const QUESTION_MAX = 300;

/** How far back the records go, and how far ahead the agenda and forward plans. */
export const PAST_DAYS = 90;
export const AHEAD_DAYS = 56;

export type BriefingKind = "council" | "topic";

/** "B" and 8 upper-case hex digits. */
export const ORDER_ID = /^B[0-9A-F]{8}$/;

export function newOrderId(random: () => number = Math.random): string {
  let id = "B";
  for (let i = 0; i < 8; i++) id += Math.floor(random() * 16).toString(16).toUpperCase();
  return id;
}

/** Whether new orders can be taken this month, given what briefings have spent so far. */
export function underCap(spentPence: number, budgetGbp = BRIEFING_MONTHLY_BUDGET_GBP): boolean {
  return spentPence + BRIEFING_HEADROOM_PENCE <= budgetGbp * 100;
}
