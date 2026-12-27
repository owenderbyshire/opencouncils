import { isLocale } from "@/i18n/config";
import { shareMessages } from "@/i18n/messages/share";
import { LANDSCAPE, siteCard } from "@/lib/og/card";
import { councilPreview } from "@/lib/og/council-picture";

export const size = LANDSCAPE;
export const contentType = "image/png";
export const alt = shareMessages.en.councilPicture;

/** The link preview for a council whose records we don't read: its seats from the yearly count, or the site card. */
export default async function Image({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { lang, id } = await params;
  const locale = isLocale(lang) ? lang : "en";
  return (await councilPreview(locale, id)) ?? siteCard(locale);
}
