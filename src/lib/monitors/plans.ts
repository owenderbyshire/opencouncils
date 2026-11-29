/**
 * Paid council monitors: the plans a reader can choose. Prices agreed by
 * Owen on 29 November 2026: £25 a month for one council, £50 a month for up
 * to five. Monthly only, no trial. Datblygu Cyf isn't VAT registered, so no
 * VAT is added. See docs/monitors.md.
 */
export type MonitorPlanId = "one" | "five";

export type MonitorPlan = {
  id: MonitorPlanId;
  /** Most councils one monitor of this plan covers. */
  councils: number;
  /** Price a month, in pence. */
  pricePence: number;
};

export const MONITOR_PLANS: Readonly<Record<MonitorPlanId, MonitorPlan>> = {
  one: { id: "one", councils: 1, pricePence: 2500 },
  five: { id: "five", councils: 5, pricePence: 5000 },
};

export function monitorPlan(id: unknown): MonitorPlan | null {
  return typeof id === "string" && Object.hasOwn(MONITOR_PLANS, id) ? MONITOR_PLANS[id as MonitorPlanId] : null;
}
