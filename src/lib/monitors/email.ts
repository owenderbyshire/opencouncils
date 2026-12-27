/**
 * The signed link to a reader's own /follow page, where a monitor is changed or cancelled. The emails after buying and
 * cancelling are in plan-email.ts.
 */
import { emailToken } from "@/lib/email/token";
import { SITE } from "@/lib/site";

export function manageLink(subscriberId: string): string {
  return `${SITE.url}/follow?u=${encodeURIComponent(subscriberId)}&t=${emailToken("manage", subscriberId) ?? ""}#monitor`;
}
