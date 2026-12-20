import { isLocale } from "@/i18n/config";
import { shareMessages } from "@/i18n/messages/share";
import { LANDSCAPE, siteCard } from "@/lib/og/card";
import { meetingPicture } from "@/lib/og/meeting-picture";

export const size = LANDSCAPE;
export const contentType = "image/png";
export const alt = shareMessages.en.meetingPicture;

/** The link preview: what the meeting decided, or the site card when nothing decided is held. */
export default async function Image({ params }: { params: Promise<{ lang: string; council: string; id: string }> }) {
  const { lang, council, id } = await params;
  const locale = isLocale(lang) ? lang : "en";
  const img = /^\d{1,9}$/.test(id) ? await meetingPicture(locale, council, Number(id), "landscape") : null;
  return img ?? siteCard(locale);
}
