import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ControlByNation } from "@/components/control-by-nation";
import { ControlDots } from "@/components/control-dots";
import { ItemRowView } from "@/components/item-row";
import { DateTile, KindIcon } from "@/components/meeting-marks";
import { Section } from "@/components/page-header";
import { PostcodeForm } from "@/components/postcode-form";
import { BlockSkeleton, ListSkeleton } from "@/components/skeleton";
import { SearchForm } from "@/components/search-form";
import { siteStats } from "@/data/council";
import { recentDecisionsAcross, topicStats, weekAheadAcross } from "@/data/search";
import { href, type Locale } from "@/i18n/config";
import { formatNumber } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { ukMessages } from "@/i18n/messages/uk";
import { getLocale } from "@/i18n/server";
import { committeeName } from "@/lib/committees";
import { councilConfig, councilShort } from "@/lib/councils";
import { pageMetadata } from "@/lib/metadata";
import { CURRENT_COUNCILS, KINDS, NATIONS, councilsIn, nationSlug } from "@/lib/register";
import { TOPICS } from "@data/curated/topics";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return pageMetadata({
    locale,
    path: "/",
    description: common[locale].description,
  });
}

/**
 * The home page leads with what happened: what councils decided in the last
 * fortnight and what full Council and Cabinet meetings take this week. The
 * register (councils by nation, who has the most seats) sits around it.
 */
export default async function HomePage() {
  const locale = await getLocale();
  const t = ukMessages[locale];
  const loading = common[locale].words.loading;
  return (
    <>
      <div className="border-b border-rule bg-surface">
        <div className="container-page grid items-center gap-x-16 gap-y-10 pt-10 pb-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:pt-16 lg:pb-16">
          <div>
            <h1 className="max-w-[18ch] text-[2.5rem] leading-[1.04] sm:text-display lg:text-display-lg">{t.home.title}</h1>
            <p className="mt-6 max-w-[58ch] text-body text-ink-2 sm:text-read">{t.home.lede.replace("{n}", formatNumber(locale, CURRENT_COUNCILS.length))}</p>
            <div className="mt-8 max-w-[34rem] space-y-5">
              <SearchForm locale={locale} id="q-home" large />
              <PostcodeForm locale={locale} label={t.home.postcodeLabel} placeholder={t.find.placeholder} />
            </div>
          </div>
          <div className="hidden w-full lg:block">
            <Nations locale={locale} />
          </div>
        </div>
      </div>

      <div className="container-page">
        <Suspense fallback={null}>
          <Stats locale={locale} />
        </Suspense>

        <div className="grid gap-x-14 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Section id="recent" title={t.home.recentTitle} aside={<Link href={`${href(locale, "/latest")}?decided=1`}>{t.home.recentMore}</Link>}>
            <Suspense fallback={<ListSkeleton rows={4} label={loading} />}>
              <Recent locale={locale} />
            </Suspense>
          </Section>
          <Section id="week" title={t.home.weekTitle} aside={<Link href={`${href(locale, "/latest")}?view=coming`}>{t.home.weekMore}</Link>}>
            <Suspense fallback={<ListSkeleton rows={4} label={loading} />}>
              <Week locale={locale} />
            </Suspense>
          </Section>
        </div>

        <Section id="topics" title={t.home.topicsTitle} className="border-t border-rule">
          <Suspense fallback={<ListSkeleton rows={1} label={loading} />}>
            <Topics locale={locale} />
          </Suspense>
        </Section>

        <Section id="control" icon="elections" title={t.outside.controlTitle} className="border-t border-rule">
          <p className="-mt-1 mb-6 max-w-[62ch] text-small text-ink-2">{t.outside.controlLede}</p>
          <div className="grid items-start gap-x-14 gap-y-8 md:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
            <Suspense fallback={<div className="aspect-[3/5] w-full max-w-[24rem] animate-pulse rounded bg-surface" />}>
              <ControlDots locale={locale} />
            </Suspense>
            <Suspense fallback={<BlockSkeleton lines={4} label={loading} />}>
              <ControlByNation locale={locale} />
            </Suspense>
          </div>
        </Section>

        <div className="border-t border-rule py-8 lg:hidden">
          <Nations locale={locale} />
        </div>

        <div className="grid gap-x-14 border-t border-rule md:grid-cols-2">
          <Section title={t.home.reorgTitle}>
            <p className="max-w-[58ch] text-small text-ink-2">{t.home.reorg}</p>
            <p className="mt-3 text-small">
              <Link href={href(locale, "/reorganisation")} className="font-semibold">
                {t.home.reorgLink}
              </Link>
            </p>
          </Section>
          <Section title={t.home.electionsTitle}>
            <p className="max-w-[58ch] text-small text-ink-2">{t.home.elections}</p>
          </Section>
        </div>
      </div>
    </>
  );
}

/** How many councils each nation has, as bars, with England's by type. In the opening on wide screens; lower down on a phone, after what happened. */
function Nations({ locale }: { locale: Locale }) {
  const t = ukMessages[locale];
  const max = Math.max(...NATIONS.map((n) => councilsIn(n).length));
  return (
    <>
      <h2 className="font-sans text-small font-semibold">{t.home.byNation}</h2>
      <ul className="mt-3 space-y-3">
        {NATIONS.map((n) => {
          const all = councilsIn(n);
          return (
            <li key={n} className="grid grid-cols-[8.5rem_minmax(0,1fr)_2.5rem] items-center gap-x-3 gap-y-0.5 text-small">
              <Link href={href(locale, `/councils?nation=${nationSlug(n)}`)} className="font-semibold">
                {n}
              </Link>
              {/* Bar length is the number of councils; the figure beside it says the same, so colour carries nothing alone. */}
              <div className="h-3 rounded-sm bg-surface-2" aria-hidden="true">
                <div className="h-3 rounded-sm bg-accent" style={{ width: `${(all.length / max) * 100}%` }} />
              </div>
              <span className="text-right text-ink-2 tabular-nums">
                <span className="visually-hidden">{t.index.count.replace("{n}", formatNumber(locale, all.length))}</span>
                <span aria-hidden="true">{formatNumber(locale, all.length)}</span>
              </span>
              {n === "England" ? (
                <p className="col-span-3 text-meta text-ink-2 tabular-nums">
                  {KINDS.filter((k) => councilsIn(n, k).length)
                    .map((k) => `${formatNumber(locale, councilsIn(n, k).length)} ${t.kindsCount[k]}`)
                    .join(", ")}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-small">
        <Link href={href(locale, "/councils")} className="font-semibold">
          {t.home.browse}
        </Link>
      </p>
    </>
  );
}

/** The site's key figures, each under a thin accent rule. */
async function Stats({ locale }: { locale: Locale }) {
  const s = await siteStats();
  if (!s.councils) return null;
  const f = ukMessages[locale].home.figures;
  const figures = [
    [s.councils, f.councils],
    [s.meetings, f.meetings],
    [s.decisions, f.decisions],
    [s.councillors, f.councillors],
  ] as const;
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-5 pt-8 sm:grid-cols-4">
      {figures.map(([n, label]) => (
        <div key={label} className="border-t-2 border-accent pt-2">
          <dt className="visually-hidden">{label}</dt>
          <dd>
            <span className="block font-serif text-h2 font-semibold num">{formatNumber(locale, n)}</span>
            <span aria-hidden="true" className="text-small text-ink-2">
              {label}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

async function Recent({ locale }: { locale: Locale }) {
  const t = ukMessages[locale].home;
  const rows = await recentDecisionsAcross(8);
  if (!rows.length) return <p className="max-w-[52ch] text-ink-2">{t.recentNone}</p>;
  return (
    <>
      <p className="-mt-2 text-meta text-ink-2">{t.recentAi}</p>
      <div className="rows">
        {rows.map((r) => (
          <ItemRowView key={`${r.councilId}-${r.agendaItemId}`} locale={locale} row={r} brief />
        ))}
      </div>
    </>
  );
}

async function Week({ locale }: { locale: Locale }) {
  const rows = await weekAheadAcross(10);
  if (!rows.length) return <p className="max-w-[52ch] text-ink-2">{ukMessages[locale].home.weekNone}</p>;
  return (
    <ul className="rows">
      {rows.map((m) => {
        const c = councilConfig(m.councilId);
        const name = committeeName(locale, m.committeeEn, m.committeeCy);
        return (
          <li key={`${m.councilId}-${m.meetingId}`} className="flex gap-4 py-3">
            <DateTile locale={locale} date={m.date} />
            <div className="min-w-0">
              <p className="flex items-start gap-2 text-small">
                <KindIcon kind={m.kind} />
                <span>
                  <Link href={href(locale, `/${m.councilId}/meetings/${m.meetingId}`)} className="font-semibold" lang={name.lang}>
                    {c ? councilShort(locale, c) : name.text}
                  </Link>
                  {c ? <span className="text-ink-2">, {name.text}</span> : null}
                  {m.startTime ? <span className="text-ink-2 num">, {m.startTime}</span> : null}
                </span>
              </p>
              <p className="mt-0.5 line-clamp-2 text-meta text-ink-2">{m.items.slice(0, 2).join("; ")}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

async function Topics({ locale }: { locale: Locale }) {
  const stats = new Map((await topicStats()).map((s) => [s.topic, s.items]));
  return (
    <ul className="flex flex-wrap gap-2">
      {TOPICS.map((topic) => (
        <li key={topic.slug}>
          <Link href={href(locale, `/topics/${topic.slug}`)} className="chip">
            {topic[locale]}
            {stats.get(topic.slug) ? <span className="text-ink-3 num">{formatNumber(locale, stats.get(topic.slug))}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}
