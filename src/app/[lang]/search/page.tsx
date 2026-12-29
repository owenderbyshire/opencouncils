import type { Metadata } from "next";
import { Suspense } from "react";
import { ItemRowView } from "@/components/item-row";
import { NothingFound } from "@/components/nothing-found";
import { PageHeader } from "@/components/page-header";
import { Pagination, queryString } from "@/components/pagination";
import { SearchForm } from "@/components/search-form";
import { ListSkeleton } from "@/components/skeleton";
import { PAGE_SIZE } from "@/data/db";
import { normalisePostcode } from "@/data/postcode";
import { search, SEARCH_CAP } from "@/data/search";
import { href, type Locale } from "@/i18n/config";
import { formatNumber } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { walesMessages } from "@/i18n/messages/wales";
import { Rich } from "@/i18n/rich";
import { getLocale } from "@/i18n/server";
import { councilNamed } from "@/lib/council-address";
import { liveCouncil } from "@/lib/councils";
import type { Unfiltered } from "@/lib/lists";
import { pageMetadata } from "@/lib/metadata";
import { pageParam, param, searchText, type SearchParams } from "@/lib/params";
import { councilPath, registerEntry } from "@/lib/register";
import { TOPIC_BY_SLUG } from "@/lib/topics";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = walesMessages[locale].search;
  return pageMetadata({ locale, path: "/search", title: t.title, description: t.lede, noindex: true });
}

export default async function SearchPage({ searchParams, unfiltered }: PageProps<"/[lang]/search"> & Unfiltered) {
  const locale = await getLocale();
  const t = walesMessages[locale].search;
  return (
    <div className="container-page">
      <PageHeader title={t.title} lede={t.lede} />
      {unfiltered ? (
        <Results locale={locale} />
      ) : (
        <Suspense fallback={<ListSkeleton label={common[locale].words.loading} />}>
          <Results locale={locale} searchParams={searchParams} />
        </Suspense>
      )}
    </div>
  );
}

async function Results({ locale, searchParams }: { locale: Locale; searchParams?: Promise<SearchParams> }) {
  const sp = searchParams ? await searchParams : {};
  const t = walesMessages[locale].search;
  // Control characters out and spaces collapsed; a query with nothing left shows the search form.
  const q = searchText(param(sp, "q"));
  const councilRaw = param(sp, "council");
  const council = councilRaw && liveCouncil(councilRaw) ? councilRaw : undefined;
  const topicRaw = param(sp, "topic");
  const topic = topicRaw && TOPIC_BY_SLUG.has(topicRaw) ? topicRaw : undefined;
  const page = pageParam(sp);

  if (!q)
    return (
      <div className="border-t border-rule pt-6">
        <SearchForm locale={locale} council={council} topic={topic} large />
        <p className="mt-3 measure-62 text-small text-ink-2">{t.tips}</p>
      </div>
    );

  // The search reads what councils discuss, so a council's name or a postcode is pointed to its own page first.
  const first = !council && !topic && page === 1;
  const named = first ? registerEntry(councilNamed(q) ?? "") : undefined;
  const postcode = first ? normalisePostcode(q) : null;
  const { rows, total, more, best, byCouncil } = await search(q, { council, topic, page });
  const quoted = `“${q}”`;
  const count = more ? t.resultsMore : total === 1 ? t.resultsOne : t.results;
  return (
    <div className="border-t border-rule pt-6">
      <SearchForm locale={locale} q={q} council={council} topic={topic} filters counts={byCouncil ? new Map(byCouncil.map((c) => [c.councilId, c.n])) : undefined} />
      <div className="mt-6 grid gap-x-14 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="min-w-0">
          {named || postcode ? (
            <p className="mb-4 measure-62">
              {named ? (
                <Rich text={t.council} values={{ name: named.name }} links={{ council: href(locale, councilPath(named.id)) }} />
              ) : (
                <Rich text={t.postcode} values={{ postcode: postcode! }} links={{ find: `${href(locale, "/find")}${queryString({ postcode: postcode! })}` }} />
              )}
            </p>
          ) : null}
          <div role="status">
            {total ? (
              <p className="text-small text-ink-2">
                {count.replace("{n}", formatNumber(locale, total)).replace("{q}", quoted)}
                {total > 1 ? ` ${best ? t.best : t.newest}` : ""}
              </p>
            ) : (
              <NothingFound locale={locale} council={council} needs="agendas">
                {t.none.replace("{q}", quoted)}
              </NothingFound>
            )}
          </div>
          {rows.length ? (
            <div className="rows mt-2">
              {rows.map((r) => (
                <ItemRowView key={`${r.councilId}-${r.agendaItemId}`} locale={locale} row={r} heading="h2" />
              ))}
            </div>
          ) : null}
          {more && page * PAGE_SIZE >= SEARCH_CAP ? <p className="mt-6 text-small text-ink-2">{walesMessages[locale].filter.listEnds.replace("{n}", formatNumber(locale, SEARCH_CAP))}</p> : null}
          <Pagination locale={locale} path="/search" page={page} total={total} pageSize={PAGE_SIZE} params={{ q, council, topic }} />
        </div>
        <aside className="mt-8 text-small lg:mt-0">
          <h2 className="font-sans text-small font-semibold">{t.feed}</h2>
          <p className="mt-1">
            <a href={`/feeds/search.xml${queryString({ q, council, topic })}`}>RSS</a>
          </p>
          <p className="mt-1 text-meta text-ink-2">{t.feedNote}</p>
        </aside>
      </div>
    </div>
  );
}
