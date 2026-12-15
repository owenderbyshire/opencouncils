import { COVERED_REGISTERS } from "@data/curated/planning-coverage";

/*
 * Which planning pages OpenCouncils serves. The planning pages came from opencouncil.wales and stay unrouted
 * (src/proxy.ts) except for the councils whose registers OpenCouncils reads itself.
 */

const IDS = COVERED_REGISTERS.map((r) => r.id.replace(/[^a-z0-9-]/g, "")).join("|");
const ROUTED = new RegExp(`^/planning/?$|^/planning/application/\\d+/?$|^/(${IDS})/planning/?$|^/planning/(${IDS})/?$`);

/** Whether a planning address is served, rather than shown as not covered. */
export function planningRouted(pathname: string): boolean {
  return ROUTED.test(pathname);
}
