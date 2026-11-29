/**
 * How a Stripe subscription maps onto a monitor. Free of Stripe and database
 * imports so it can be tested on its own.
 */
import type { MonitorStatus } from "./access";

/** The monitor status for a Stripe subscription status. */
export function statusFromStripe(status: string): MonitorStatus {
  switch (status) {
    case "active":
    case "trialing":
      return "active";
    case "past_due":
    case "unpaid":
      return "past_due";
    default:
      // canceled, incomplete, incomplete_expired, paused
      return "cancelled";
  }
}

/** The end of the period paid for, from the subscription's items (seconds since 1970), or null. */
export function paidUntilFrom(items: ReadonlyArray<{ current_period_end?: number | null }>, trialEnd?: number | null): Date | null {
  const end = Math.max(trialEnd ?? 0, ...items.map((i) => i.current_period_end ?? 0), 0);
  return end > 0 ? new Date(end * 1000) : null;
}

/** Council ids from Checkout metadata ("kent,leeds"), only known ones, cut to the plan's limit. */
export function councilsFromMeta(raw: string | undefined | null, known: ReadonlySet<string>, limit: number): string[] {
  return [...new Set((raw ?? "").split(",").map((s) => s.trim()).filter((c) => known.has(c)))].slice(0, limit);
}
