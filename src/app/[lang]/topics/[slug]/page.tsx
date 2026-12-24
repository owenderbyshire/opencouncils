import type { Metadata } from "next";
import Link from "next/link";
import { TopicTimeline } from "@/components/topic-timeline";
import { TopicLeadsBlock } from "@/components/cabinet";
import { FilterForm } from "@/components/filter-form";
import { TopicPlannedBlock } from "@/components/planned";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FollowLinks } from "@/components/follow-links";
import { ItemRowView } from "@/components/item-row";
import { PageHeader, Section } from "@/components/page-header";
import { TopicPrimer } from "@/components/topic-primer";
import { Pagination, queryString } from "@/components/pagination";
import { ListSkeleton } from "@/components/skeleton";
import { PAGE_SIZE } from "@/data/db";
import { latestItems, topicByCouncil } from "@/data/search";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { Brief as BriefBlock, type BriefLine } from "@/components/brief";
import { briefMessages } from "@/i18n/messages/briefs";
import { topicBrief } from "@/data/briefs";
import { BRIEF_SECTIONS, type BriefPoint } from "@/lib/topic-brief";
import { common } from "@/i18n/messages/common";
import { walesMessages } from "@/i18n/messages/wales";
import { getLocale } from "@/i18n/server";
import { councilConfig, councilShort, liveCouncil } from "@/lib/councils";
import { pageMetadata } from "@/lib/metadata";
import { pageParam, param, type SearchParams } from "@/lib/params";
import { TOPIC_BY_SLUG, TOPICS, topicName, topicNote, type TopicDef } from "@/lib/topics";

type Params = Promise<{ slug: string }>;

export function generateStaticParams() {
  return TOPICS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/topics/[slug]">): Promise<Metadata> {
  const locale = await getLocale();
  const topic = TOPIC_BY_SLUG.get((await params).slug);
  if (!topic) notFound();
  return pageMetadata({ locale, path: `/topics/${topic.slug}`, title: topic[locale], description: topicNote(locale, topic) });
}

async function topicFor(params: Params): Promise<TopicDef> {
  const topic = TOPIC_BY_SLUG.get((await params).slug);
  if (!topic) notFound();
  return topic;
}

export default async function TopicPage({ params, searchParams }: PageProps<"/[lang]/topics/[slug]">) {
  const locale = await getLocale();
  const loading = common[locale].words.loading;
  return (
    <div className="container-page">
      <Suspense fallback={<ListSkeleton rows={2} label={loading} />}>
        <Header locale={locale} params={params} />
        <ThisMonth locale={locale} params={params} />
        <Primer locale={locale} params={params} />
      </Suspense>
      <div className="grid gap-x-14 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <aside className="min-w-0 lg:col-start-2 lg:row-start-1 lg:border-l lg:border-rule lg:pl-10">
          <Suspense fallback={<ListSkeleton rows={4} label={loading} />}>
            <ByCouncil locale={locale} params={params} />
          </Suspense>
        </aside>
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <Suspense fallback={<ListSkeleton label={loading} />}>
            <Latest locale={locale} params={params} searchParams={searchParams as Promise<SearchParams>} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

async function Header({ locale, params }: { locale: Locale; params: Params }) {
  const topic = await topicFor(params);
  return <PageHeader kicker={walesMessages[locale].topics.title} title={topic[locale]} lede={topicNote(locale, topic)} />;
}

async function ThisMonth({ locale, params }: { locale: Locale; params: Params }) {
  const topic = await topicFor(params);
  const b = await topicBrief(topic.slug);
  if (!b) return null;
  const t = briefMessages[locale];
  const c = b.content;
  if (!c.summary && !BRIEF_SECTIONS.some((k) => c[k].length)) return null;
  const sources = new Map(c.sources.map((s, i) => [s.id, { ...s, n: i + 1 }]));
  const council = (id: string) => (councilConfig(id) ? councilShort(locale, councilConfig(id)!) : id);
  const line = (p: BriefPoint, named: boolean): BriefLine => {
    const cited = p.sources.map((id) => sources.get(id)).filter((s) => s !== undefined);
    // What councils did links to each council's meeting, one link a council.
    const seen = new Set<string>();
    const links = named
      ? cited.flatMap((s) => (s.kind === "record" && s.councilId && s.meetingId && !seen.has(s.councilId) && seen.add(s.councilId) ? [{ text: council(s.councilId), href: href(locale, `/${s.councilId}/meetings/${s.meetingId}`) }] : []))
      : [];
    return { text: locale === "cy" ? p.cy : p.en, cites: cited.map((s) => s.n), date: null, links: links.slice(0, 5) };
  };
  return (
    <BriefBlock
      locale={locale}
      id="this-month"
      title={t.title}
      lead={c.summary ? line(c.summary, false) : null}
      sections={BRIEF_SECTIONS.map((k) => ({ title: t.sections[k], lines: c[k].map((p) => line(p, k === "happening")) }))}
      note={t.note.replace("{month}", formatDate(locale, `${b.month}-01`, "month")).replace("{from}", formatDate(locale, c.recordsFrom))}
      sourcesLabel={t.sources}
      sources={[...sources.values()].map((s) => ({
        n: s.n,
        node:
          s.kind === "record" && s.councilId && s.meetingId ? (
            <>
              <Link href={href(locale, `/${s.councilId}/meetings/${s.meetingId}`)}>{t.meeting.replace("{council}", council(s.councilId)).replace("{date}", s.date ? formatDate(locale, s.date) : "")}</Link>
              <span className="text-ink-2" lang="en">
                {" "}
                {s.title}
              </span>
            </>
          ) : s.url ? (
            <a href={s.url} rel="noopener">
              {s.kind === "consultation" ? `${t.consultation}: ` : ""}
              <span lang="en">{s.title}</span>
            </a>
          ) : (
            <span lang="en">{s.title}</span>
          ),
      }))}
    />
  );
}

async function Primer({ locale, params }: { locale: Locale; params: Params }) {
  const topic = await topicFor(params);
  return <TopicPrimer locale={locale} slug={topic.slug} />;
}

async function ByCouncil({ locale, params }: { locale: Locale; params: Params }) {
  const topic = await topicFor(params);
  const t = walesMessages[locale].topics;
  const rows = await topicByCouncil(topic.slug);
  return (
    <>
      <Section id="by-council" title={t.byCouncil} className="border-t border-rule">
        <p className="-mt-1 mb-3 text-meta text-ink-2">{t.byCouncilNote}</p>
        {rows.length ? (
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t.council}</th>
                <th scope="col" className="text-right">
                  {t.itemsCol}
                </th>
                <th scope="col" className="text-right">
                  {t.decidedCol}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const c = councilConfig(r.councilId);
                return (
                  <tr key={r.councilId}>
                    <td>
                      <Link href={href(locale, `/topics/${topic.slug}`) + queryString({ council: r.councilId })} scroll={false}>
                        {c ? councilShort(locale, c) : r.councilId}
                      </Link>
                    </td>
                    <td className="text-right num">{formatNumber(locale, r.items)}</td>
                    <td className="text-right num">{formatNumber(locale, r.decided)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="text-small text-ink-2">{t.none}</p>
        )}
      </Section>
      <TopicLeadsBlock locale={locale} topic={topic.slug} />
      <TopicPlannedBlock locale={locale} topic={topic.slug} />
      <Section id="follow" title={walesMessages[locale].feeds.title} className="border-t border-rule">
        <FollowLinks locale={locale} rss={`/feeds/topic-${topic.slug}.xml`} />
      </Section>
    </>
  );
}

async function Latest({ locale, params, searchParams }: { locale: Locale; params: Params; searchParams: Promise<SearchParams> }) {
  const topic = await topicFor(params);
  const sp = await searchParams;
  const t = walesMessages[locale].topics;
  const councilRaw = param(sp, "council");
  const council = councilRaw && liveCouncil(councilRaw) ? councilRaw : undefined;
  const page = pageParam(sp);
  const { rows, total } = await latestItems({ topic: topic.slug, council, page });
  const c = council ? councilConfig(council) : undefined;
  return (
    <Section
      id="latest"
      title={c ? `${t.latestTitle}: ${councilShort(locale, c)}` : t.latestTitle}
      className="border-t border-rule"
      aside={
        c ? (
          <Link href={href(locale, `/topics/${topic.slug}`)} scroll={false}>
            {walesMessages[locale].filter.allCouncils}
          </Link>
        ) : undefined
      }
    >
      <div className="mb-4">
        <FilterForm locale={locale} path={`/topics/${topic.slug}`} council={council} showTopic={false} />
      </div>
      {council ? <TopicTimeline locale={locale} topic={topic.slug} council={council} topicName={topicName(locale, topic.slug)} /> : null}
      {rows.length ? (
        <div className="rows">
          {rows.map((r) => (
            <ItemRowView key={`${r.councilId}-${r.agendaItemId}`} locale={locale} row={r} showTopics={false} showCouncil={!council} />
          ))}
        </div>
      ) : (
        <p className="text-ink-2">{t.none}</p>
      )}
      <Pagination locale={locale} path={`/topics/${topic.slug}`} page={page} total={total} pageSize={PAGE_SIZE} params={{ council }} />
    </Section>
  );
}
