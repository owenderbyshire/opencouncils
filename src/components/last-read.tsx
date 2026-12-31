import { lastReadIfLate } from "@/data/council";
import type { Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { ukMessages } from "@/i18n/messages/uk";
import { Rich } from "@/i18n/rich";
import type { CouncilConfig } from "@/lib/councils";
import { meetingsSiteUrl } from "@/lib/official-urls";

/**
 * On every page of a council whose records have stopped, because it has said no to us or its website hasn't answered for
 * a week: the day they stand as of, and where to look for anything newer. It doesn't say why (Owen, 31 December 2026).
 */
export async function LastRead({ locale, council }: { locale: Locale; council: CouncilConfig }) {
  const last = await lastReadIfLate(council.id);
  if (!last) return null;
  return (
    <p className="mt-6 measure-62 border-l-[3px] border-accent-strong pl-3 text-small">
      <Rich text={ukMessages[locale].council.asOf} values={{ date: formatDate(locale, last) }} links={{ site: meetingsSiteUrl(council) ?? council.website }} />
    </p>
  );
}
