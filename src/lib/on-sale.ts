import { BRIEFING_PAYMENTS } from "@/lib/briefings/stripe";
import { MONITOR_PAYMENTS } from "@/lib/monitors/stripe";
import { NEW_SALES_OFF } from "@/lib/sales";

/** What can be bought today: council monitors and topic watches, and briefing credits. */
export function onSale(): { monitors: boolean; briefings: boolean } {
  return { monitors: MONITOR_PAYMENTS && !NEW_SALES_OFF, briefings: BRIEFING_PAYMENTS && !NEW_SALES_OFF };
}
