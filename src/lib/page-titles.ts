import type { Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { councilMessages } from "@/i18n/messages/council";
import { isRoutineItem, tidyTitle } from "./agenda";
import { partyName } from "./parties";

/**
 * What a search result, a shared link and a browser tab call a meeting. Nearly every council has a Cabinet and a
 * planning committee, so the council's name belongs in it, unless the committee's own name already says it.
 */
export function meetingTitle(locale: Locale, council: string, committee: string, date: string): string {
  return [committee, committee.includes(council) ? null : council, formatDate(locale, date)].filter(Boolean).join(", ");
}

/** The line under a meeting's name in a search result, where it has no summary: its business, without the items every meeting has. */
export function onTheAgenda(locale: Locale, titles: string[]): string | null {
  const business = [...new Set(titles.filter((x) => !isRoutineItem(x)).map(tidyTitle))];
  return business.length ? councilMessages[locale].meeting.onTheAgenda.replace("{items}", business.join("; ")) : null;
}

/** The line under a councillor's name in a search result: "Councillor for Astley Bridge (Conservative)", and what the page holds. */
export function councillorAbout(
  locale: Locale,
  p: { current: boolean; mayor: boolean; partyId: string | null; partyLabel: string | null },
  ward: string,
): string {
  const t = councilMessages[locale];
  const w = common[locale].words;
  const post = !p.current ? w.formerCouncillor : p.mayor ? t.councillors.mayor : w.councillor;
  const party = p.partyId || p.partyLabel ? ` (${partyName(locale, p.partyId, p.partyLabel)})` : "";
  const who = ward ? t.councillor.forWard.replace("{post}", post).replace("{ward}", ward) : post;
  return `${who}${party}. ${t.councillor.about}`;
}
