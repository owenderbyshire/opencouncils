import Link from "next/link";
import { electionDay } from "@/data/election-day";
import { today } from "@/data/today";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatList } from "@/i18n/format";
import { electionDayMessages } from "@/i18n/messages/election-day";
import { ukMessages } from "@/i18n/messages/uk";
import { inAreas } from "@/lib/councils";
import { reorgAreaOf, successorsOf } from "@/lib/reorganisation";
import { officialLetters, wardLetters } from "@/lib/ward-names";

/** Whether one of the ballots listed, each by its ward's name in an address ("st-johns-wood"), is for this ward. */
const listed = (ballots: string[] | undefined, councilId: string, ward: string) => {
  const names = [officialLetters(councilId, ward), wardLetters(ward)];
  return Boolean(ballots?.some((b) => names.includes(wardLetters(b))));
};

/**
 * The next election day, where this council is on the list of those voting (pipeline/jobs/election-day.ts). Many councils
 * elect only some of their seats at a time, so a ward is said to vote only where its ballot is listed. `ward` is its name,
 * the council's own or the official one; `nameIt` is for a page that hasn't named it. `evenIfNot` also answers for a
 * council that isn't voting that day, where a reader has asked about a place.
 */
export async function NextElection({ locale, councilId, ward, nameIt = false, evenIfNot = false }: { locale: Locale; councilId: string; ward?: string; nameIt?: boolean; evenIfNot?: boolean }) {
  const [day, now] = await Promise.all([electionDay(), today()]);
  const council = day?.councils[councilId];
  if (!day || day.date <= now || (!council && !evenIfNot)) return null;
  const t = electionDayMessages[locale];
  const on = formatDate(locale, day.date, "weekday");
  const area = council ? null : reorgAreaOf(councilId);
  // Ended by law before the day, as Surrey's councils are on 1 April 2027: no empty seat there will be voted on then.
  if (area?.stage === "confirmed" && area.start <= day.date && area.shadowElection)
    return (
      <p className="mt-2 measure-62 text-small text-ink-2">
        {t.replaced
          .replace("{day}", on)
          .replace("{councils}", formatList(locale, successorsOf(area, councilId).map((c) => c.name)))
          .replace("{date}", formatDate(locale, area.start))
          .replace("{elected}", formatDate(locale, area.shadowElection))}{" "}
        <Link href={`${href(locale, "/reorganisation")}#${area.id}`}>{ukMessages[locale].reorg.line.confirmedLink}</Link>
      </p>
    );
  const votes = Boolean(council && ward && listed(council.ballots, councilId, ward));
  const wardLine = votes ? (nameIt ? t.namedWardLine : t.wardLine) : nameIt ? t.namedWardCouncilLine : t.wardCouncilLine;
  const line = !council ? t.notDue : !ward ? t.councilLine : inAreas(councilId, wardLine);
  return (
    <p className="mt-2 measure-62 text-small text-ink-2">
      {line.replace("{day}", on).replace("{name}", ward ?? "")} <Link href={href(locale, "/elections")}>{t.councilLink}</Link>
    </p>
  );
}
