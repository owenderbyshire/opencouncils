import type { Metadata } from "next";
import Link from "next/link";
import { ControlByNation } from "@/components/control-by-nation";
import { ControlDots } from "@/components/control-dots";
import { ItemRowView } from "@/components/item-row";
import { Lately } from "@/components/lately";
import { DateTile, KindIcon } from "@/components/meeting-marks";
import { Section } from "@/components/page-header";
import { TypeBars } from "@/components/planning-guide/type-bars";
import { PostcodeForm } from "@/components/postcode-form";
import { SearchForm } from "@/components/search-form";
import { siteStats } from "@/data/council";
import { planningFront } from "@/data/planning-guide";
import { latelyOverview, recentDecisionsAcross, weekAheadAcross, weekDayCounts } from "@/data/search";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatList, formatNumber, formatTime } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { ukMessages } from "@/i18n/messages/uk";
import { Rich } from "@/i18n/rich";
import { getLocale } from "@/i18n/server";
import { committeeName } from "@/lib/committees";
import { councilConfig, councilShort } from "@/lib/councils";
import { shownKind } from "@/lib/main-committees";
import { pageMetadata } from "@/lib/metadata";
import { guidePath } from "@/lib/planning-projects";
import { spanOf } from "@/lib/planning-sums";
import { KINDS, NATIONS, councilsIn, nationSlug } from "@/lib/register";
import { areasAt, REORG_AREAS } from "@/lib/reorganisation";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return pageMetadata({
    locale,
    path: "/",
    title: common[locale].homeTitle,
    whole: true,
    description: common[locale].description,
  });
}

/** How far reorganisation has got in England, in two sentences. */
function reorganising(locale: Locale): string {
  const confirmed = areasAt("confirmed");
  return ukMessages[locale].home.reorg
    .replace("{n}", formatNumber(locale, REORG_AREAS.length))
    .replace("{confirmed}", formatList(locale, confirmed.map((a) => a.area)))
    .replace("{date}", formatDate(locale, confirmed[0].start))
    .replace("{proposed}", formatNumber(locale, areasAt("proposed").length))
    .replace("{review}", formatNumber(locale, areasAt("review").length));
}

/**
 * The home page leads with what happened, drawn as well as written: a map of
 * who has the most seats beside the opening, what councils decided lately
 * by topic, the party balance by nation, then the decisions themselves, the
 * week's main meetings (full Council, and the Cabinet or main committees) and
 * the way to the planning guide.
 */
export default async function HomePage() {
  const locale = await getLocale();
  const t = ukMessages[locale];
  const lately = await latelyOverview();
  return (
    <>
      <div className="border-b border-rule bg-surface">
        <div className="container-page grid items-center gap-x-16 gap-y-8 pt-10 pb-10 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:pt-14 lg:pb-12">
          <div>
            <h1 className="max-w-[11.16em] text-[2.5rem] leading-[1.04] sm:text-display lg:text-display-lg">{t.home.title}</h1>
            <p className="mt-6 measure-58 text-body text-ink-2 sm:text-read">{t.home.lede}</p>
            <div className="mt-8 max-w-[34rem] space-y-5">
              <SearchForm locale={locale} id="q-home" large />
              <PostcodeForm locale={locale} label={t.home.postcodeLabel} placeholder={t.find.placeholder} />
            </div>
          </div>
          <div className="mx-auto w-full max-w-[17rem] lg:max-w-[19rem]">
            <p className="mb-2 text-small font-semibold">
              <Link href="#control" className="link-quiet">
                {t.home.controlMap}
              </Link>
            </p>
            <ControlDots locale={locale} />
          </div>
        </div>
      </div>

      <div className="container-page">
        <Stats locale={locale} />

        <div className="grid grid-cols-1 gap-x-14 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <Section id="lately" icon="latest" title={t.home.lately[lately.days]} aside={<Link href={href(locale, "/topics")}>{t.home.topicsMore}</Link>}>
            <Lately locale={locale} overview={lately} />
          </Section>
          <Section id="control" icon="elections" title={t.outside.controlTitle}>
            <p className="-mt-1 mb-5 measure-62 text-small text-ink-2">{t.outside.controlLede}</p>
            <ControlByNation locale={locale} />
          </Section>
        </div>

        <div className="grid grid-cols-1 gap-x-14 border-t border-rule lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Section id="recent" icon="decisions" title={t.home.recentTitle} aside={<Link href={`${href(locale, "/latest")}?decided=1`}>{t.home.recentMore}</Link>}>
            <Recent locale={locale} />
          </Section>
          <Section id="week" icon="meetings" title={t.home.weekTitle} aside={<Link href={`${href(locale, "/latest")}?view=coming`}>{t.home.weekMore}</Link>}>
            <Week locale={locale} />
          </Section>
        </div>

        <Section id="planning" icon="planning" title={t.home.planningTitle} className="border-t border-rule">
          <Planning locale={locale} />
        </Section>

        <div className="grid gap-x-14 border-t border-rule md:grid-cols-3">
          <div className="py-8">
            <Nations locale={locale} />
          </div>
          <Section title={t.home.reorgTitle}>
            <p className="measure-58 text-small text-ink-2">{reorganising(locale)}</p>
            <p className="mt-3 text-small">
              <Link href={href(locale, "/reorganisation")} className="font-semibold">
                {t.home.reorgLink}
              </Link>
            </p>
          </Section>
          <Section title={t.home.electionsTitle}>
            <p className="measure-58 text-small text-ink-2">{t.home.elections}</p>
            <p className="mt-3 text-small">
              <Link href={href(locale, "/elections")} className="font-semibold">
                {t.home.electionsLink}
              </Link>
            </p>
          </Section>
        </div>
      </div>
    </>
  );
}

/** The way to the planning guide, with what councils across England approve. */
async function Planning({ locale }: { locale: Locale }) {
  const t = ukMessages[locale].home;
  const england = (await planningFront())?.figures.england;
  return (
    <div className="grid gap-x-14 gap-y-8 lg:grid-cols-2">
      <div>
        <p className="measure-58">{t.planning}</p>
        <Link href={href(locale, guidePath())} className="button mt-5">
          {t.planningLink}
        </Link>
      </div>
      {england ? (
        <div>
          <h3 className="mb-3 font-sans text-small font-semibold">{t.planningBars}</h3>
          <TypeBars total={england.total} />
          <p className="mt-4 text-meta text-ink-2">
            <Rich text={t.planningSource} values={{ span: spanOf(england) }} links={{ page: england.page }} />
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** How many councils each nation has, as bars, with England's by type. */
function Nations({ locale }: { locale: Locale }) {
  const t = ukMessages[locale];
  const max = Math.max(...NATIONS.map((n) => councilsIn(n).length));
  return (
    <>
      <h2 className="mb-4 text-h3">{t.home.byNation}</h2>
      <ul className="mt-3 space-y-3">
        {NATIONS.map((n) => {
          const all = councilsIn(n);
          return (
            <li key={n} className="grid grid-cols-[7.5rem_minmax(0,1fr)_2.5rem] items-center gap-x-3 gap-y-0.5 text-small">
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

/** The lead decision set large under an accent rule, then five more, each cut to three lines. */
async function Recent({ locale }: { locale: Locale }) {
  const t = ukMessages[locale].home;
  const rows = await recentDecisionsAcross(6);
  if (!rows.length) return <p className="measure-52 text-ink-2">{t.recentNone}</p>;
  const [lead, ...rest] = rows;
  const c = councilConfig(lead.councilId);
  const committee = committeeName(locale, lead.committeeEn, lead.committeeCy);
  return (
    <>
      <p className="-mt-2 text-meta text-ink-2">{t.recentAi}</p>
      <article className="mt-4 border-l-[3px] border-accent pl-4">
        <p className="text-meta text-ink-2">
          {c ? `${councilShort(locale, c)}, ` : ""}
          {committee.text}, <time dateTime={lead.date}>{formatDate(locale, lead.date)}</time>
        </p>
        <h3 className="mt-1 text-h3 leading-tight">
          <Link href={href(locale, `/${lead.councilId}/meetings/${lead.meetingId}#item-${lead.agendaItemId}`)} className="link-quiet">
            {lead.headlineEn}
          </Link>
        </h3>
        <p className="mt-2 line-clamp-4 measure-66 text-body">{lead.decidedEn}</p>
      </article>
      <div className="rows mt-4 border-t border-rule">
        {rest.map((r) => (
          <ItemRowView key={`${r.councilId}-${r.agendaItemId}`} locale={locale} row={r} brief aiNoted />
        ))}
      </div>
    </>
  );
}

/** A bar for each of the next seven days, then the meetings themselves. */
async function Week({ locale }: { locale: Locale }) {
  const t = ukMessages[locale].home;
  const [rows, days] = await Promise.all([weekAheadAcross(8), weekDayCounts()]);
  const max = Math.max(1, ...days.map((d) => d.n));
  if (!rows.length) return <p className="measure-52 text-ink-2">{t.weekNone}</p>;
  return (
    <>
      <figure className="mb-4">
        <figcaption className="text-meta text-ink-2">{t.weekChart}</figcaption>
        <ol className="mt-2 grid grid-cols-7 items-end gap-1.5">
          {days.map((d) => (
            <li key={d.date} className="text-center">
              <span className="visually-hidden">{(d.n === 1 ? t.weekDayOne : t.weekDay).replace("{day}", formatDate(locale, d.date, "weekday")).replace("{n}", formatNumber(locale, d.n))}</span>
              <span aria-hidden="true" className="block text-small font-semibold num">
                {formatNumber(locale, d.n)}
              </span>
              <span aria-hidden="true" className="mt-0.5 flex h-12 items-end rounded-sm bg-surface">
                <span className="block w-full rounded-sm bg-accent" style={{ height: `${(d.n / max) * 100}%` }} />
              </span>
              <span aria-hidden="true" className="mt-1 block text-meta text-ink-2">
                {formatDate(locale, d.date, "weekdayShort")}
              </span>
            </li>
          ))}
        </ol>
      </figure>
      <ul className="rows border-t border-rule">
        {rows.map((m) => {
          const c = councilConfig(m.councilId);
          const name = committeeName(locale, m.committeeEn, m.committeeCy);
          return (
            <li key={`${m.councilId}-${m.meetingId}`} className="flex gap-4 py-3">
              <DateTile locale={locale} date={m.date} />
              <div className="min-w-0">
                <p className="flex items-start gap-2 text-small">
                  <KindIcon kind={shownKind(m.councilId, m.kind, m.committeeEn)} />
                  <span>
                    <Link href={href(locale, `/${m.councilId}/meetings/${m.meetingId}`)} className="font-semibold" lang={name.lang}>
                      {c ? councilShort(locale, c) : name.text}
                    </Link>
                    {c ? <span className="text-ink-2">, {name.text}</span> : null}
                    {m.startTime ? <span className="text-ink-2 num">, {formatTime(locale, m.startTime)}</span> : null}
                  </span>
                </p>
                {m.items.length ? <p className="mt-0.5 line-clamp-2 text-meta text-ink-2">{m.items.slice(0, 2).join("; ")}</p> : null}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
