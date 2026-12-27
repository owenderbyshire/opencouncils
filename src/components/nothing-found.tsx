import type { ReactNode } from "react";
import { papersOf, type PapersHeld } from "@/data/council";
import type { Locale } from "@/i18n/config";
import { councilMessages } from "@/i18n/messages/council";
import { Rich } from "@/i18n/rich";
import { councilShort, liveCouncil } from "@/lib/councils";
import { meetingsSiteUrl } from "@/lib/official-urls";

/**
 * What an empty list says. Usually that nothing matches (`children`). For a council whose papers we can't read it says
 * that, with a link to the council's own, so that a gap never looks like a council that has decided nothing.
 * `needs` is what the list is made from: "minutes" for decisions, "agendas" for items of business.
 */
export async function NothingFound({ locale, council, needs, children }: { locale: Locale; council?: string; needs: keyof PapersHeld; children: ReactNode }) {
  const c = council ? liveCouncil(council) : undefined;
  const held = c ? await papersOf(c.id) : null;
  if (!c || !held || held[needs]) return <p className="measure-62 text-ink-2">{children}</p>;
  return (
    <p className="measure-62 text-ink-2">
      <Rich text={councilMessages[locale].unread[held.agendas ? "minutes" : "agendas"].replace("{name}", councilShort(locale, c))} links={{ official: meetingsSiteUrl(c) ?? "" }} />
    </p>
  );
}
