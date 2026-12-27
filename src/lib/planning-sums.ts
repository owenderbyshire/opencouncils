/** The planning guide's sums, for its pages and for the figures a reader opens on them. */
import type { Pair } from "../../pipeline/sources/planning-figures";
import { formatDate } from "@/i18n/format";
import { planningFiguresMessages } from "@/i18n/messages/planning-figures";
import { fill } from "./fill";
import type { NationKey } from "./planning-places";
import { SITE } from "./site";

export const FEE_TABLE = "https://assets.publishing.service.gov.uk/media/6af1a985bdaa07fdf9470e18/Planning_fees_national_increases_from_8_December_2026.pdf";

/** Where to write about the guide: a mistake in it, or a record to take off. */
export const GUIDE_MAIL = `mailto:${SITE.contactEmail}?subject=Planning%20guide`;

/** The nations whose official figures we hold. */
export type FiguresNation = Exclude<NationKey, "scotland">;

export const sum = (x: Pair): number => x[0] + x[1];

/** A part of a whole as a percentage. Never says "100%" or "0%" where there is an exception. */
export function shareOf(part: number, all: number): string {
  const r = Math.round((part / all) * 100);
  return r === 100 && part < all ? "over 99%" : r === 0 && part > 0 ? "under 1%" : `${r}%`;
}

/** The share of decisions that were approvals. */
export const approvedShare = (x: Pair): string => shareOf(x[0], sum(x));

/** "1 October 2025 to 30 September 2026". */
export const spanOf = (f: { from: string; to: string }): string => fill(planningFiguresMessages.en.span, { from: formatDate("en", f.from), to: formatDate("en", f.to) });
