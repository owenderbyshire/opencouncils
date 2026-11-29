/**
 * Paid council monitors: the plans a reader can choose. Prices are Owen's
 * decision and are added with payments; until then a plan only says how many
 * councils it covers. See docs/monitors.md.
 */
export type MonitorPlanId = "one" | "five";

export type MonitorPlan = {
  id: MonitorPlanId;
  /** Most councils one monitor of this plan covers. */
  councils: number;
};

export const MONITOR_PLANS: Readonly<Record<MonitorPlanId, MonitorPlan>> = {
  one: { id: "one", councils: 1 },
  five: { id: "five", councils: 5 },
};

export function monitorPlan(id: string): MonitorPlan | null {
  return Object.hasOwn(MONITOR_PLANS, id) ? MONITOR_PLANS[id as MonitorPlanId] : null;
}
