import Link from "next/link";
import { electionDay } from "@/data/election-day";
import { today } from "@/data/today";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatList } from "@/i18n/format";
import { electionDayMessages } from "@/i18n/messages/election-day";
import { ukMessages } from "@/i18n/messages/uk";
import { inAreas } from "@/lib/councils";
import { reorgAreaOf, successorsOf } from "@/lib/reorganisation";
import { officialWays, wardLetters } from "@/lib/ward-names";

/** Whether one of the ballots listed, each by its ward's name in an address ("st-johns-wood"), is for this ward. */
const listed = (ballots: string[] | undefined, councilId: string, ward: string) => {
  const names = officialWays(councilId, ward);
  return Boolean(ballots?.some((b) => names.includes(wardLetters(b))));
};

/**
 * The next election day, where this council is on the list of those voting (pipeline/jobs/election-day.ts). Many councils
 * elect only some of their seats at a time, so a ward is said to vote only where its ballot is listed. `ward` is its name,
 * the council's own or the official one; `nameIt` is for a page that hasn't named it. `evenIfNot` also answers for a
 * council that isn't voting that day, where a reader has asked about a place.
 *
 * A ward with a by-election to come is told of that first, whether or not its council votes on the day.
 */
export async function NextElection({ locale, councilId, ward, nameIt = false, evenIfNot = false }: { locale: Locale; councilId: string; ward?: string; nameIt?: boolean; evenIfNot?: boolean }) {
  const [day, now] = await Promise.all([electionDay(), today()]);
  if (!day) return null;
  const council = day.date > now ? day.councils[councilId] : undefined;
  const votes = Boolean(council && ward && listed(council.ballots, councilId, ward));
  // Where a ward elects on the day anyway, a by-election there on the same day is part of that vote.
  const by = ward ? day.byElections?.find((b) => b.council === councilId && b.date >= now && !(votes && b.date === day.date) && listed([b.ward], councilId, ward)) : undefined;
  const byElection = by ? <ByElection locale={locale} councilId={councilId} ward={nameIt ? ward : undefined} on={by.date} then={votes && by.date < day.date ? day.date : undefined} /> : null;
  if (day.date <= now || (!council && !evenIfNot)) return byElection;
  const t = electionDayMessages[locale];
  const on = formatDate(locale, day.date, "weekday");
  const area = council ? null : reorgAreaOf(councilId);
  // Ended by law before the day, as Surrey's councils are on 1 April 2027: no empty seat there will be voted on then.
  if (area?.stage === "confirmed" && area.start <= day.date && area.shadowElection)
    return (
      <>
        {byElection}
        <p className="mt-2 measure-62 text-small text-ink-2">
          {t.replaced
            .replace("{day}", on)
            .replace("{councils}", formatList(locale, successorsOf(area, councilId).map((c) => c.name)))
            .replace("{date}", formatDate(locale, area.start))
            .replace("{elected}", formatDate(locale, area.shadowElection))}{" "}
          <Link href={`${href(locale, "/reorganisation")}#${area.id}`}>{ukMessages[locale].reorg.line.confirmedLink}</Link>
        </p>
      </>
    );
  // The by-election is all there is to say: its line gives the ward's own day too, or its council isn't voting, or votes the same day.
  if (by && ((votes && by.date < day.date) || !council || by.date === day.date)) return byElection;
  const wardLine = votes ? (nameIt ? t.namedWardLine : t.wardLine) : nameIt ? t.namedWardCouncilLine : t.wardCouncilLine;
  const line = !council ? t.notDue : !ward ? t.councilLine : inAreas(councilId, wardLine);
  return (
    <>
      {byElection}
      <p className="mt-2 measure-62 text-small text-ink-2">
        {line.replace("{day}", on).replace("{name}", ward ?? "")} <Link href={href(locale, "/elections")}>{t.councilLink}</Link>
      </p>
    </>
  );
}

/** A by-election in a ward, which the page has named or `ward` does; `then` is the day it votes with its council. */
function ByElection({ locale, councilId, ward, on, then }: { locale: Locale; councilId: string; ward?: string; on: string; then?: string }) {
  const t = electionDayMessages[locale];
  return (
    <p className="mt-2 measure-62 text-small text-ink-2">
      {inAreas(councilId, ward ? t.namedByElection : t.byElection)
        .replace("{day}", formatDate(locale, on, "weekday"))
        .replace("{name}", ward ?? "")}{" "}
      {then ? `${t.byElectionThen.replace("{day}", formatDate(locale, then, "weekday"))} ` : null}
      <a href="https://whocanivotefor.co.uk/">{t.whoStands}</a>
    </p>
  );
}
