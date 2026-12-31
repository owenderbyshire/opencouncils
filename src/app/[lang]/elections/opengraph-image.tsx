import { isLocale } from "@/i18n/config";
import { electionDayMessages } from "@/i18n/messages/election-day";
import { LANDSCAPE, siteCard } from "@/lib/og/card";
import { electionPreview } from "@/lib/og/election-picture";

export const size = LANDSCAPE;
export const contentType = "image/png";
export const alt = electionDayMessages.en.mapTitle;

/**
 * The link preview for the page on the next council elections (src/lib/metadata.ts). The site card stands in while there is
 * no list of councils voting, for ten minutes at a time, because the list may only have failed to load.
 */
export default async function Image({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : "en";
  return (await electionPreview(locale)) ?? siteCard(locale, 600);
}
