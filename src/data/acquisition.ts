import "server-only";
import { acquisition } from "@/db/schema";
import { getDb } from "@/db";

/**
 * Counts each Checkout opened and each payment Stripe confirms, once. Nothing says where the buyer came from: the cookie
 * that did went on 29 December 2026 (Owen, on Edau Legal's advice; the privacy notice at /privacy). Rows from before then
 * still hold it. Nothing here is cached. A failure is logged and swallowed: bookkeeping never stops a payment.
 */

export type Stage = "checkout" | "paid";
export type Product = "monitor" | "briefings";

/** Records one step once (a repeat of the same step and ref is ignored). True when this call saved it. */
export async function recordStep(stage: Stage, product: Product, ref: string): Promise<boolean> {
  try {
    const saved = await getDb().insert(acquisition).values({ stage, product, ref }).onConflictDoNothing().returning({ id: acquisition.id });
    return saved.length > 0;
  } catch (e) {
    console.error(`acquisition ${stage} not saved: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}
