import { isLocale } from "@/i18n/config";
import { shareMessages } from "@/i18n/messages/share";
import { LANDSCAPE, siteCard } from "@/lib/og/card";
import { councilPreview } from "@/lib/og/council-picture";

export const size = LANDSCAPE;
export const contentType = "image/png";
export const alt = shareMessages.en.councilPicture;

/** The link preview for a council's pages (src/lib/metadata.ts): who holds its seats, or the site card where nobody counts them. */
export default async function Image({ params }: { params: Promise<{ lang: string; council: string }> }) {
  const { lang, council } = await params;
  const locale = isLocale(lang) ? lang : "en";
  return (await councilPreview(locale, council)) ?? siteCard(locale);
}
