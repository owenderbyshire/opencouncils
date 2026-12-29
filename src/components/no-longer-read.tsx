import { lastReadIfLate } from "@/data/council";
import type { Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { ukMessages } from "@/i18n/messages/uk";
import { Rich } from "@/i18n/rich";
import { saidNo, type CouncilConfig } from "@/lib/councils";
import { meetingsSiteUrl } from "@/lib/official-urls";

/** On every page of a council that has said no to us: its records stand as we last read them, with the day, and where to find anything newer. */
export async function NoLongerRead({ locale, council }: { locale: Locale; council: CouncilConfig }) {
  const last = saidNo(council.id) ? await lastReadIfLate(council.id) : null;
  if (!last) return null;
  return (
    <p className="mt-6 measure-62 border-l-[3px] border-accent-strong pl-3 text-small">
      <Rich text={ukMessages[locale].council.noLongerRead} values={{ date: formatDate(locale, last) }} links={{ site: meetingsSiteUrl(council) ?? council.website }} />
    </p>
  );
}
