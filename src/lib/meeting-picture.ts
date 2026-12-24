import type { MeetingDetail } from "@/data/council";
import type { Locale } from "@/i18n/config";
import { tidyTitle } from "@/lib/agenda";
import { decidedOn } from "@/lib/meeting-record";
import { pickText } from "@/i18n/pick";
import { splitSentences } from "@/lib/summary";

/** One line of a meeting's picture: what was decided, in the reader's language where it exists. */
export interface MeetingLine {
  text: string;
  lang?: Locale;
  /** The first sentence of what the summary says was decided. */
  outcome?: { text: string; lang?: Locale };
  /** A vote the summary gives as "N for, N against" (and abstentions), read from the English. */
  vote?: { for: number; against: number; abstained: number | null };
}

/** "The vote was 63 for, 5 against and no abstentions." as numbers, or undefined. */
export function voteIn(text: string): MeetingLine["vote"] {
  const m = /\b(\d{1,3}) (?:votes? )?for,? (\d{1,3}) against(?:,? and (\d{1,3}|no) abstentions?)?/i.exec(text);
  if (!m) return undefined;
  return { for: Number(m[1]), against: Number(m[2]), abstained: m[3] === undefined ? null : m[3].toLowerCase() === "no" ? 0 : Number(m[3]) };
}

/**
 * What a meeting's share picture lists, or null when there is nothing decided
 * to show. "summary": headlines of the checked AI summary, only for items
 * whose minute records a decision, and only once the minutes are out (never a
 * preview written from the agenda). "recorded": with no summary of them, the
 * titles of the items the council recorded a decision on, in its own words.
 */
export function meetingLines(
  locale: Locale,
  m: Pick<MeetingDetail, "cancelled" | "summary" | "items">,
): { from: "summary" | "recorded"; lines: MeetingLine[] } | null {
  if (m.cancelled) return null;
  const s = m.summary;
  if (s && s.mode !== "preview") {
    const lines = s.items
      .filter((it) => (locale === "cy" ? it.decidedCy || it.decidedEn : it.decidedEn || it.decidedCy).trim())
      .map((it): MeetingLine => {
        const decided = pickText(locale, it.decidedEn, it.decidedCy);
        const first = splitSentences(decided.text)[0];
        const extra = { outcome: first ? { text: first, lang: decided.lang } : undefined, vote: voteIn(it.decidedEn) };
        const written = pickText(locale, it.headlineEn, it.headlineCy);
        if (written.text) return { ...written, ...extra };
        const title = m.items.find((i) => i.id === it.agendaItemId)?.title;
        return { text: title ? tidyTitle(title) : "", lang: locale === "cy" ? "en" : undefined, ...extra };
      })
      .filter((l) => l.text);
    return lines.length ? { from: "summary", lines } : null;
  }
  const lines = m.items
    .filter(decidedOn)
    .map((i): MeetingLine => ({ text: tidyTitle(i.title), lang: locale === "cy" ? "en" : undefined }))
    .filter((l) => l.text);
  return lines.length ? { from: "recorded", lines } : null;
}
