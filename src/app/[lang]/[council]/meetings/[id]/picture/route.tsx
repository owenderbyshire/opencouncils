import { isLocale } from "@/i18n/config";
import { meetingPicture } from "@/lib/og/meeting-picture";

/** What a meeting decided as a portrait picture (1080 by 1350) for people to share, at /<council>/meetings/<id>/picture. */
export async function GET(_req: Request, { params }: { params: Promise<{ lang: string; council: string; id: string }> }) {
  const { lang, council, id } = await params;
  const img = /^\d{1,9}$/.test(id) ? await meetingPicture(isLocale(lang) ? lang : "en", council, Number(id), "portrait") : null;
  return img ?? new Response("Not found", { status: 404 });
}
