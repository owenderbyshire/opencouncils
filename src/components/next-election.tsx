import Link from "next/link";
import { electionDay } from "@/data/election-day";
import { daysToElection } from "@/data/elections";
import { href, type Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { electionDayMessages } from "@/i18n/messages/election-day";
import { inAreas } from "@/lib/councils";

/** "St. John's Wood" and "st-johns-wood": two lists' ways of writing one ward in an address. */
const bare = (ward: string) => ward.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The next election day, where this council is on the list of those voting (pipeline/jobs/election-day.ts). Many councils
 * elect only some of their seats at a time, so a ward's page says that the ward votes only where its ballot is listed.
 */
export async function NextElection({ locale, councilId, ward }: { locale: Locale; councilId: string; ward?: string }) {
  const [day, days] = await Promise.all([electionDay(), daysToElection()]);
  const council = day?.councils[councilId];
  if (!day || !council || days <= 0) return null;
  const t = electionDayMessages[locale];
  const line = !ward ? t.councilLine : council.ballots?.some((b) => bare(b) === bare(ward)) ? inAreas(councilId, t.wardLine) : t.wardCouncilLine;
  return (
    <p className="mt-2 text-small text-ink-2">
      {line.replace("{day}", formatDate(locale, day.date, "weekday"))} <Link href={href(locale, "/elections")}>{t.councilLink}</Link>
    </p>
  );
}
