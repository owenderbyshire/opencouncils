import { isLocale } from "@/i18n/config";
import { siteCard } from "@/lib/og/card";

/** The link preview for every page without a picture of its own (src/lib/metadata.ts). */
export async function GET(_req: Request, { params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return siteCard(isLocale(lang) ? lang : "en");
}
