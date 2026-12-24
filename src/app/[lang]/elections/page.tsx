import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ElectionDots } from "@/components/election-dots";
import { PageHeader, Section } from "@/components/page-header";
import { partsFrom, SeatsBar, type SeatPart } from "@/components/seats";
import { BlockSkeleton } from "@/components/skeleton";
import { electionDay } from "@/data/election-day";
import { daysToElection } from "@/data/elections";
import { listCompositions } from "@/data/outside";
import { ELECTION_DAY } from "@data/curated/elections";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { electionDayMessages } from "@/i18n/messages/election-day";
import { getLocale } from "@/i18n/server";
import { leadOf } from "@/lib/composition";
import { pageMetadata } from "@/lib/metadata";
import { isNationalParty, partyColour, partyName } from "@/lib/parties";
import { councilPath, CURRENT_COUNCILS, NATION_SLUGS, NATIONS, nationSlug } from "@/lib/register";
import { going, REORG_AREAS } from "@/lib/reorganisation";

/*
 * The next council elections across the UK: how many councils vote and where,
 * who has the most seats on them going in, and each council voting. The list
 * is Democracy Club's (pipeline/jobs/election-day.ts).
 */

type SearchParams = { nation?: string };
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

export default async function ElectionsPage({ searchParams }: PageProps<"/[lang]/elections">) {
  const locale = await getLocale();
  const loading = common[locale].words.loading;
  return (
    <div className="container-page">
      <Suspense fallback={<BlockSkeleton lines={4} label={loading} />}>
        <Body locale={locale} searchParams={searchParams as Promise<SearchParams>} />
      </Suspense>
    </div>
  );
}

const byCount = (parts: SeatPart[]) => [...parts].sort((a, b) => Number(a.key === "other") - Number(b.key === "other") || b.seats - a.seats);

async function Body({ locale, searchParams }: { locale: Locale; searchParams: Promise<SearchParams> }) {
  const t = electionDayMessages[locale];
  const [sp, day, compositions, days] = await Promise.all([searchParams, electionDay(), listCompositions(), daysToElection()]);
  const date = formatDate(locale, ELECTION_DAY);
  if (!day || day.date !== ELECTION_DAY) {
    return <PageHeader title={fill(t.title, { date })} lede={t.notYet} />;
  }
  const voting = CURRENT_COUNCILS.filter((c) => day.councils[c.id]);
  const ids = new Set(voting.map((c) => c.id));
  const comp = new Map(compositions.map((c) => [c.councilId, c]));
  const lead = (c: (typeof voting)[number]) => (c.nation === "Northern Ireland" ? null : comp.get(c.id) ? leadOf(comp.get(c.id)!) : null);
  const year = compositions.reduce((y, c) => Math.max(y, c.year), 0);
  const nation = sp.nation ? (NATION_SLUGS[sp.nation] ?? null) : null;
  const shown = voting.filter((c) => !nation || c.nation === nation).sort((a, b) => a.short.localeCompare(b.short));
  const systems = { fptp: 0, stv: 0 };
  for (const c of voting) {
    const s = day.councils[c.id].system;
    if (s) systems[s] += 1;
  }
  const changing = REORG_AREAS.flatMap(going).filter((id) => ids.has(id)).length;
  const leads = voting.map(lead).filter((l) => l !== null);
  const holds = byCount(partsFrom(locale, leads.map((l) => ({ partyId: isNationalParty(l.partyId) ? l.partyId : null, seats: 1 })), t.holdOther));
  const link = (n?: string) => `${href(locale, "/elections")}${n ? `?nation=${n}` : ""}#councils`;

  return (
    <>
      <PageHeader title={fill(t.title, { date })} lede={fill(t.lede, { n: formatNumber(locale, voting.length), total: formatNumber(locale, CURRENT_COUNCILS.length), day: formatDate(locale, ELECTION_DAY, "weekday") })}>
        {days > 0 ? (
          <p className="mt-4 flex items-baseline gap-2">
            <span className="rounded-sm bg-accent px-2.5 py-1 font-serif text-[1.75rem] font-semibold leading-none text-accent-ink">{formatNumber(locale, days)}</span>
            <span className="text-body">{days === 1 ? t.days.one : t.days.other}</span>
          </p>
        ) : null}
      </PageHeader>

      <div className="grid gap-x-14 border-t border-rule lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Section id="map" title={t.mapTitle}>
          <ElectionDots locale={locale} voting={ids} compositions={compositions} />
        </Section>
        <div>
          <Section id="nations" title={t.nationsTitle}>
            <ul className="space-y-3">
              {NATIONS.map((n) => {
                const total = CURRENT_COUNCILS.filter((c) => c.nation === n).length;
                const k = voting.filter((c) => c.nation === n).length;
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
                  </li>
                );
              })}
            </ul>
            {changing ? (
              <p className="mt-5 max-w-[58ch] text-small text-pretty text-ink-2">
                {fill(t.reorg, { n: formatNumber(locale, changing) })} <Link href={href(locale, "/reorganisation")}>{t.reorgLink}</Link>
              </p>
            ) : null}
          </Section>
          {holds.length ? (
            <Section id="holds" title={t.holdTitle} className="border-t border-rule">
              <p className="mb-4 max-w-[58ch] text-small text-ink-2">{t.holdLede}</p>
              <SeatsBar locale={locale} parts={holds} label={t.holdBar} />
              <p className="mt-3 max-w-[58ch] text-meta text-ink-2">{t.holdNote}</p>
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
                const l = lead(c);
                const party = l ? (isNationalParty(l.partyId) ? partyName(locale, l.partyId, null) : t.holdOther) : null;
                return (
                  <tr key={c.id}>
                    <th scope="row" className="font-normal">
                      <Link href={href(locale, councilPath(c.id))}>{c.short}</Link>
                    </th>
                    <td>
                      {l && party ? (
                        <span className="inline-flex items-center gap-2">
                          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: partyColour(isNationalParty(l.partyId) ? l.partyId : null) }} />
                          {fill(l.majority ? t.majority : t.largest, { party })}
                        </span>
                      ) : (
                        <span className="text-ink-2">{c.nation === "Northern Ireland" ? t.shared : comp.get(c.id) ? t.unclear : ""}</span>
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
                <dd className="mt-1 max-w-[52ch]">{fill(k === "fptp" ? t.fptpHelp : t.stvHelp, { n: formatNumber(locale, systems[k]) })}</dd>
              </div>
            ))}
        </dl>
        <p className="mt-6 max-w-[70ch] text-small text-ink-2">
          {fill(t.source, { date: formatDate(locale, day.readAt.slice(0, 10)), year })} <a href="https://elections.democracyclub.org.uk/">Democracy Club</a>
        </p>
      </Section>
    </>
  );
}
