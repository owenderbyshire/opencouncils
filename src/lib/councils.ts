import { COUNCILS, councilConfig, type CouncilConfig } from "@data/curated/councils";
import type { Locale } from "@/i18n/config";

export { COUNCILS, councilConfig, type CouncilConfig };

/** Councils shown on the site. */
export const LIVE_COUNCILS = COUNCILS.filter((c) => c.active && c.system !== "none");

/** The live council named by a URL segment, or undefined. */
export function liveCouncil(id: string): CouncilConfig | undefined {
  const c = councilConfig(id);
  return c && c.active && c.system !== "none" ? c : undefined;
}

export function councilShort(locale: Locale, c: CouncilConfig): string {
  return locale === "cy" ? c.shortCy : c.shortEn;
}

/** A council's full name, for a title or a label. In a sentence, use `councilInText`. */
export function councilName(locale: Locale, c: CouncilConfig): string {
  return locale === "cy" ? c.nameCy : c.nameEn;
}

/**
 * A council's English name inside a sentence. One that begins with what the council is takes "the": "the London Borough
 * of Barnet", "the Highland Council". One that begins with a place doesn't: "Kent County Council". Where it opens a
 * sentence, put it through `atStart` (src/lib/parties.ts).
 */
export const inText = (name: string) => name.replace(/^The /, "the ").replace(/^(?:(?:London|Royal) Borough|City|Borough Council|Council) of /, "the $&");

export function councilInText(locale: Locale, c: CouncilConfig): string {
  return locale === "cy" ? c.nameCy : inText(c.nameEn);
}
