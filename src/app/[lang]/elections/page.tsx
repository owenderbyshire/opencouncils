import type { Metadata } from "next";
import Link from "next/link";
import { ElectionDots } from "@/components/election-dots";
import { PageHeader, Section } from "@/components/page-header";
import { partsFrom, SeatsBar, type SeatPart } from "@/components/seats";
import { electionDay } from "@/data/election-day";
import { daysToElection } from "@/data/elections";
import { partyBalanceRows } from "@/data/party-balance";
import { ELECTION_TIMETABLE } from "@data/curated/also-voting";
import { ELECTION_DAY } from "@data/curated/elections";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatList, formatNumber } from "@/i18n/format";
import { electionDayMessages } from "@/i18n/messages/election-day";
import { Rich } from "@/i18n/rich";
import { getLocale } from "@/i18n/server";
import { leadOf } from "@/lib/composition";
import type { Unfiltered } from "@/lib/lists";
import { pageMetadata } from "@/lib/metadata";
import { oneOf, type SearchParams } from "@/lib/params";
import { isNationalParty, partyColour, partyName } from "@/lib/parties";
import { councilPath, CURRENT_COUNCILS, NATION_SLUGS, NATIONS, nationSlug } from "@/lib/register";
import { going, REORG_AREAS } from "@/lib/reorganisation";

/*
 * The next council elections across the UK: how many councils vote and where,
 * who has the most seats on them going in, and each council voting. The list
 * is Democracy Club's (pipeline/jobs/election-day.ts), with any council it
 * doesn't have yet (data/curated/also-voting.ts). The seats are the open
 * data's (/api/v1/party-balance), so what is said from one is on the other.
 */

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = electionDayMessages[locale];
  const day = await electionDay();
  return pageMetadata({
    locale,
    path: "/elections",
    title: fill(t.title, { date: formatDate(locale, ELECTION_DAY) }),
    description: day
      ? fill(t.lede, { n: Object.keys(day.councils).length, total: CURRENT_COUNCILS.length, day: formatDate(locale, ELECTION_DAY, "weekday") })
      : fill(t.title, { date: formatDate(locale, ELECTION_DAY) }),
  });
}

// With a filter chosen, made when it is asked for (src/lib/lists.ts).
export const instant = false;

export default async function ElectionsPage({ searchParams, unfiltered }: PageProps<"/[lang]/elections"> & Unfiltered) {
  const locale = await getLocale();
  return (
    <div className="container-page">
      <Body locale={locale} filters={unfiltered ? {} : await searchParams} />
    </div>
  );
}

const byCount = (parts: SeatPart[]) => [...parts].sort((a, b) => Number(a.key === "other") - Number(b.key === "other") || b.seats - a.seats);

async function Body({ locale, filters }: { locale: Locale; filters: SearchParams }) {
  const t = electionDayMessages[locale];
  const [day, balances, days] = await Promise.all([electionDay(), partyBalanceRows(), daysToElection()]);
  const date = formatDate(locale, ELECTION_DAY);
  if (!day || day.date !== ELECTION_DAY) {
    return <PageHeader title={fill(t.title, { date })} lede={t.notYet} />;
  }
  const voting = CURRENT_COUNCILS.filter((c) => day.councils[c.id]);
  const held = new Map(balances.map((b) => [b.council, b]));
  const leads = new Map(
    voting.map((c) => {
      const b = c.nation === "Northern Ireland" ? undefined : held.get(c.id);
      const lead = b ? leadOf({ seats: b.seats, parties: b.parties.map((p) => ({ label: p.party, partyId: p.partyId, seats: p.seats })) }) : null;
      // As in the open data, independents are not a group, so they are never a majority however many they are.
      return [c.id, lead && { ...lead, majority: Boolean(b!.majority), most: lead.majority }] as const;
    }),
  );
  const noMajority = voting.filter((c) => held.has(c.id) && !held.get(c.id)!.majority);
  const yearly = voting.filter((c) => held.get(c.id)?.source === "open-council-data").length;
  const year = balances.reduce((y, b) => Math.max(y, b.yearly.year), 0);
  const nationKey = oneOf(filters, "nation", Object.keys(NATION_SLUGS));
  const nation = nationKey ? NATION_SLUGS[nationKey] : null;
  const shown = voting.filter((c) => !nation || c.nation === nation).sort((a, b) => a.short.localeCompare(b.short));
  const systems = { fptp: 0, stv: 0 };
  for (const c of voting) {
    const s = day.councils[c.id].system;
    if (s) systems[s] += 1;
  }
  const added = voting.filter((c) => day.councils[c.id].added).map((c) => c.short);
  const changing = REORG_AREAS.flatMap(going).filter((id) => leads.has(id)).length;
  const colour = (partyId: string) => partyColour(isNationalParty(partyId) ? partyId : "ind");
  const holds = byCount(partsFrom(locale, [...leads.values()].flatMap((l) => (l ? [{ partyId: l.partyId, seats: 1 }] : [])), t.holdOther)).map((p) => ({ ...p, colour: colour(p.key) }));
  const lede = fill(t.lede, { n: formatNumber(locale, voting.length), total: formatNumber(locale, CURRENT_COUNCILS.length), day: formatDate(locale, ELECTION_DAY, "weekday") });
  const link = (n?: string) => `${href(locale, "/elections")}${n ? `?nation=${n}` : ""}#councils`;

  return (
    <>
      <PageHeader title={fill(t.title, { date })} lede={noMajority.length ? `${lede} ${fill(t.noMajority, { n: formatNumber(locale, noMajority.length) })}` : lede}>
        {days > 0 ? (
          <p className="mt-4 flex items-baseline gap-2">
            <span className="rounded-sm bg-accent px-2.5 py-1 font-serif text-[1.75rem] font-semibold leading-none text-accent-ink">{formatNumber(locale, days)}</span>
            <span className="text-body">{days === 1 ? t.days.one : t.days.other}</span>
          </p>
        ) : null}
      </PageHeader>

      <div className="grid gap-x-14 border-t border-rule lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Section id="map" title={t.mapTitle}>
          <ElectionDots locale={locale} voting={leads} />
        </Section>
        <div>
          <Section id="nations" title={t.nationsTitle}>
            <ul className="space-y-3">
              {NATIONS.map((n) => {
                const total = CURRENT_COUNCILS.filter((c) => c.nation === n).length;
                const k = voting.filter((c) => c.nation === n).length;
                const none = noMajority.filter((c) => c.nation === n).length;
                return (
                  <li key={n}>
                    <div className="flex items-baseline justify-between gap-4">
                      <Link href={link(nationSlug(n))} className="font-semibold">
                        {n}
                      </Link>
                      <span className="text-small text-ink-2">{fill(k === total ? t.nationAll : t.nationSome, { n: formatNumber(locale, k), total: formatNumber(locale, total) })}</span>
                    </div>
                    <div className="mt-1 h-3 overflow-hidden rounded-sm bg-surface" aria-hidden="true">
                      <div className="h-full bg-accent" style={{ width: `${total ? (k / total) * 100 : 0}%` }} />
                    </div>
                    {none ? <p className="mt-1 text-meta text-ink-2">{fill(t.nationNoMajority, { n: formatNumber(locale, none) })}</p> : null}
                  </li>
                );
              })}
            </ul>
            {changing ? (
              <p className="mt-5 measure-58 text-small text-pretty text-ink-2">
                {fill(t.reorg, { n: formatNumber(locale, changing) })} <Link href={href(locale, "/reorganisation")}>{t.reorgLink}</Link>
              </p>
            ) : null}
          </Section>
          {holds.length ? (
            <Section id="holds" title={t.holdTitle} className="border-t border-rule">
              <p className="mb-4 measure-58 text-small text-ink-2">{t.holdLede}</p>
              <SeatsBar locale={locale} parts={holds} label={t.holdBar} />
              <p className="mt-3 measure-58 text-meta text-ink-2">{t.holdNote}</p>
            </Section>
          ) : null}
        </div>
      </div>

      <Section id="councils" title={t.listTitle} className="border-t border-rule">
        <nav className="mb-4 flex flex-wrap gap-2" aria-label={t.nationsTitle}>
          <Link href={link()} className="chip" aria-current={!nation ? "page" : undefined} scroll={false}>
            {t.all}
          </Link>
          {NATIONS.map((n) => (
            <Link key={n} href={link(nationSlug(n))} className="chip" aria-current={nation === n ? "page" : undefined} scroll={false}>
              {n}
            </Link>
          ))}
        </nav>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t.council}</th>
                <th scope="col">{t.now}</th>
                <th scope="col" className="num">
                  {t.wards}
                </th>
                <th scope="col">{t.counted}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => {
                const e = day.councils[c.id];
                const b = held.get(c.id);
                const l = leads.get(c.id);
                const party = !l ? null : l.group || isNationalParty(l.partyId) ? partyName(locale, l.group ? null : l.partyId, l.group) : b?.source === "council" ? t.independents : t.independentsOrOthers;
                return (
                  <tr key={c.id}>
                    <th scope="row" className="font-normal">
                      <Link href={href(locale, councilPath(c.id))}>{c.short}</Link>
                    </th>
                    <td>
                      {l && party ? (
                        <span className="inline-flex items-center gap-2">
                          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colour(l.partyId) }} />
                          {fill(l.majority ? t.majority : l.most ? t.moreThanHalf : t.largest, { party })}
                        </span>
                      ) : (
                        <span className="text-ink-2">{c.nation === "Northern Ireland" ? t.shared : b ? t.unclear : ""}</span>
                      )}
                    </td>
                    <td className="num">{e.wards ? formatNumber(locale, e.wards) : <span className="text-ink-2">{t.wardsPending}</span>}</td>
                    <td>{e.system ? t[e.system] : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section id="how" title={t.howTitle} className="border-t border-rule">
        <dl className="grid gap-x-10 gap-y-5 md:grid-cols-2">
          {(["fptp", "stv"] as const)
            .filter((k) => systems[k])
            .map((k) => (
              <div key={k} className="border-t-2 border-ink pt-3">
                <dt className="font-semibold">{t[k]}</dt>
                <dd className="mt-1 measure-52">{fill(k === "fptp" ? t.fptpHelp : t.stvHelp, { n: formatNumber(locale, systems[k]) })}</dd>
              </div>
            ))}
        </dl>
        <p className="mt-6 measure-70 text-small text-ink-2">
          <Rich text={fill(t.source, { date: formatDate(locale, day.readAt.slice(0, 10)) })} links={{ list: "https://elections.democracyclub.org.uk/" }} />{" "}
          {held.size ? <Rich text={fill(yearly ? `${t.seats} ${t.seatsYearly}` : t.seats, { n: formatNumber(locale, yearly), year })} links={{ count: "https://opencouncildata.co.uk" }} /> : null}
        </p>
        {added.length ? (
          <p className="mt-2 measure-70 text-small text-ink-2">
            <Rich text={fill(added.length === 1 ? t.added.one : t.added.other, { councils: formatList(locale, added) })} links={{ timetable: ELECTION_TIMETABLE }} />
          </p>
        ) : null}
      </Section>
    </>
  );
}
