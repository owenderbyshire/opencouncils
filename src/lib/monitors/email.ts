/**
 * The signed link to a reader's own /follow page, where a monitor is changed or cancelled. The emails after buying and
 * cancelling are in plan-email.ts.
 */
import { EN_ORIGIN } from "@/i18n/config";
import { emailToken } from "@/lib/email/token";

export function manageLink(subscriberId: string): string {
  return `${EN_ORIGIN}/follow?u=${encodeURIComponent(subscriberId)}&t=${emailToken("manage", subscriberId) ?? ""}#monitor`;
}
