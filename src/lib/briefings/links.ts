import { emailToken } from "../email/token";
import { SITE } from "../site";

/** The reader's briefings on /follow, opened from the signed link in an email (no accounts). */
export function briefingsLink(subscriberId: string): string {
  return `${SITE.url}/follow?u=${encodeURIComponent(subscriberId)}&t=${emailToken("manage", subscriberId) ?? ""}#briefings`;
}
