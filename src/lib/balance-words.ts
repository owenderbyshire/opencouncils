import type { Locale } from "@/i18n/config";
import { formatList, formatNumber } from "@/i18n/format";
import { ukMessages } from "@/i18n/messages/uk";
import type { Balance } from "./largest-group";
import { atStart, partySubject } from "./parties";

/** Who has the most seats, in a sentence: on a council's page, and on its picture for shared links. */
export function balanceWords(locale: Locale, b: Balance): string {
  const t = ukMessages[locale].council;
  const words = () => {
    if (b.kind === "unrecorded") return t.unrecorded;
    if (b.kind === "level") return t.groupsLevel.replace("{parties}", atStart(formatList(locale, b.groups.map((g) => partySubject(g.partyId, g.label).name))));
    if (b.partyId === "ind") return t.independents[b.seats === b.total ? "all" : b.majority ? "most" : "largest"];
    const party = partySubject(b.partyId, b.label);
    return (b.majority ? t.groupMajority : t.groupLargest)[party.plural ? "many" : "one"].replace("{party}", atStart(party.name));
  };
  return words().replace("{n}", formatNumber(locale, b.seats)).replace("{total}", formatNumber(locale, b.total));
}
