import type { Locale } from "@/i18n/config";
import { councilMessages } from "@/i18n/messages/council";
import { councilShort, type CouncilConfig } from "@/lib/councils";
import { meetingsSiteUrl } from "@/lib/official-urls";
import { SITE } from "@/lib/site";

/** A council's pages that only its own records can fill. */
export type RecordsPage = "meetings" | "councillors" | "committees" | "cabinet";

/** Where a page stands on our sister site for Wales: its Cabinets are all on one page, as here. */
const sisterPath = (id: string, page: RecordsPage) => (page === "cabinet" ? `/cabinets?council=${id}` : `/${id}/${page}`);

/**
 * What such a page says, under its title and in search results, where we hold none of the council's records. The gap is
 * ours, so it never reads as a council with "0 councillors" or no meetings.
 */
export function noRecordsLede(locale: Locale, c: CouncilConfig, page: RecordsPage): string {
  return councilMessages[locale].noRecords.ledes[page].replace("{name}", councilShort(locale, c));
}

/** Where they can be read instead: the same page of our sister site for a council in Wales, and the council's own website. */
export function NoRecords({ locale, council: c, page }: { locale: Locale; council: CouncilConfig; page: RecordsPage }) {
  const t = councilMessages[locale];
  const site = meetingsSiteUrl(c);
  const links = [
    ...(c.nation === "Wales" ? [{ href: `${SITE.sister.url}${sisterPath(c.id, page)}`, text: t.noRecords.sister[page].replace("{name}", councilShort(locale, c)) }] : []),
    ...(site ? [{ href: site, text: t.overview.officialSite }] : []),
  ];
  return (
    <ul className="rows max-w-[44rem] border-t border-rule">
      {links.map((l) => (
        <li key={l.href} className="py-3">
          <a href={l.href} rel="noopener">
            {l.text}
          </a>
        </li>
      ))}
    </ul>
  );
}
