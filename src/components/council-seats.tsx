import { Chamber, chamberGroups } from "@/components/chamber";
import { PartyBalance } from "@/components/outside";
import { Section } from "@/components/page-header";
import { rowsFor } from "@/components/seats";
import { electionFor } from "@data/curated/elections";
import { seatsNow } from "@/data/elections";
import { getComposition } from "@/data/outside";
import type { Locale } from "@/i18n/config";
import { graphicsMessages } from "@/i18n/messages/graphics";
import { councilInText, councilName, type CouncilConfig } from "@/lib/councils";
import { atStart } from "@/lib/parties";

/** How many seats the council has, so that an empty one shows as empty. Open Council Data UK counts them each year. */
export async function councilSize(councilId: string): Promise<number | null> {
  return electionFor(councilId)?.election2022.total ?? (await getComposition(councilId))?.seats ?? null;
}

/**
 * Who sits on the council now: one dot per seat, by party or group, from its own list of current councillors. Some
 * lists give no parties (North Somerset's), and some we can't read (Medway's). Open Council Data UK's yearly count
 * is shown for those, with its date, as it is on the page of a council we don't read at all.
 */
export async function CouncilSeats({ locale, council }: { locale: Locale; council: CouncilConfig }) {
  const [seats, size] = await Promise.all([seatsNow(council.id), councilSize(council.id)]);
  const groups = chamberGroups(locale, rowsFor(seats, council.id), size);
  if (!groups.length) return <PartyBalance locale={locale} councilId={council.id} name={councilName(locale, council)} className="border-t border-rule" />;
  return (
    <Section id="chamber" icon="council" title={graphicsMessages[locale].chamber.title} className="border-t border-rule">
      <Chamber locale={locale} name={atStart(councilInText(locale, council))} groups={groups} />
    </Section>
  );
}
