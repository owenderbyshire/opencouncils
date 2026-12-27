import { EN_ORIGIN } from "../../i18n/config";
import { emailToken } from "../email/token";

/** The reader's briefings on /follow, opened from the signed link in an email (no accounts). */
export function briefingsLink(subscriberId: string): string {
  return `${EN_ORIGIN}/follow?u=${encodeURIComponent(subscriberId)}&t=${emailToken("manage", subscriberId) ?? ""}#briefings`;
}
