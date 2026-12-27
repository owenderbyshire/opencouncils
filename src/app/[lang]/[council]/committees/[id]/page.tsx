import type { Metadata } from "next";
import { committeeName, placeOnCommittee } from "@/lib/committees";
import { KindGuideLink, kindNote } from "@/components/take-part";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MeetingItem } from "@/components/meeting-item";
import { PageHeader, Section } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { BlockSkeleton, ListSkeleton } from "@/components/skeleton";
import { getCommittee, listMeetings, papersOf } from "@/data/council";
import { PAGE_SIZE } from "@/data/db";
import { href, type Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { councilMessages } from "@/i18n/messages/council";
import { Rich } from "@/i18n/rich";
import { getLocale } from "@/i18n/server";
import { councilName, liveCouncil } from "@/lib/councils";
import { shownKind } from "@/lib/main-committees";
import { pageMetadata } from "@/lib/metadata";
import { committeeUrl } from "@/lib/official-urls";
import { pageParam, type SearchParams } from "@/lib/params";
import { partyColour, partyName } from "@/lib/parties";
import { councilFrom, idFrom, isId } from "@/lib/route";

type Params = Promise<{ council: string; id: string }>;

// No generateStaticParams: with it, every committee page anyone opens is saved as its own copy, and Vercel
// bills each save (AGENTS.md, Conventions). tests/page-copies.test.ts holds this line.

export async function generateMetadata({ params }: PageProps<"/[lang]/[council]/committees/[id]">): Promise<Metadata> {
  const locale = await getLocale();
  const { council, id } = await params;
  const c = liveCouncil(council);
  const x = c && isId(id) ? await getCommittee(c.id, Number(id)) : null;
  if (!c || !x) notFound();
  const name = committeeName(locale, x.nameEn, x.nameCy).text;
  return pageMetadata({
    locale,
    path: `/${c.id}/committees/${x.id}`,
    title: `${name}, ${councilName(locale, c)}`,
    description: kindNote(locale, c.id, shownKind(c.id, x.kind, x.nameEn)),
  });
}

export default async function CommitteePage({ params, searchParams }: PageProps<"/[lang]/[council]/committees/[id]">) {
  const locale = await getLocale();
  const loading = common[locale].words.loading;
  return (
    <div className="container-page">
      <Suspense fallback={<BlockSkeleton lines={8} label={loading} />}>
        <Committee locale={locale} params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Committee({ locale, params, searchParams }: { locale: Locale; params: Params; searchParams: Promise<SearchParams> }) {
  const c = await councilFrom(params);
  const x = await getCommittee(c.id, idFrom((await params).id));
  if (!x) notFound();
  const t = councilMessages[locale];
  const name = committeeName(locale, x.nameEn, x.nameCy);
  const kind = shownKind(c.id, x.kind, x.nameEn);
  // Filed as a committee, though nobody sits on it: a constitution, notices, one person's decisions.
  const outside = kind === "papers";
  const official = x.sourceUrl ?? committeeUrl(c, x.id, locale);
  const roleLabel: Record<string, string> = {
    chair: t.committees.chair,
    "vice-chair": t.committees.viceChair,
    member: t.committees.member,
    substitute: t.committees.substitute,
    observer: t.committees.observer,
  };
  return (
    <>
      <PageHeader kicker={t.kinds[kind]} title={<span lang={name.lang}>{name.text}</span>} lede={
          <>
            {kindNote(locale, c.id, kind)} <KindGuideLink locale={locale} kind={kind} />
          </>
        }>
        {official ? (
          <p className="text-small">
            <a href={official}>{outside ? t.committees.outside.officialPage : t.committees.officialPage}</a>
          </p>
        ) : null}
      </PageHeader>
      <div className="grid gap-x-14 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {outside && !x.members.length ? null : (
          <aside className="min-w-0 lg:col-start-2 lg:row-start-1 lg:border-l lg:border-rule lg:pl-10">
            <Section id="members" title={t.committees.membersTitle} className="border-t border-rule lg:border-t-0">
              {x.members.length ? (
                <ul className="space-y-2 text-small">
                  {x.members.map((p) => {
                    const place = placeOnCommittee(p.role, p.roleRaw, roleLabel);
                    return (
                      <li key={p.id} className="flex items-start gap-2">
                        <span
                          aria-hidden="true"
                          className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ background: partyColour(p.partyId, p.partyLabel) }}
                        />
                        <span>
                          <Link href={href(locale, `/${c.id}/councillors/${p.id}`)}>{p.name}</Link>
                          {place ? <span lang={place.own && locale === "cy" ? "en" : undefined}>, {place.text}</span> : null}
                          <span className="block text-ink-2">{partyName(locale, p.partyId, p.partyLabel)}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-small text-ink-2">
                  {x.now ? (
                    <Rich text={t.committees.membersNow} links={{ now: href(locale, `/${c.id}/committees/${x.now}`) }} />
                  ) : c.system === "vale" ? (
                    t.committees.membersUnavailable
                  ) : (
                    t.committees.membersNone
                  )}
                </p>
              )}
            </Section>
          </aside>
        )}
        <div className="min-w-0 lg:col-start-1 lg:row-start-1">
          <Section id="meetings" title={outside ? t.committees.outside.byDate : t.committees.meetingsTitle} className="border-t border-rule">
            <Suspense fallback={<ListSkeleton rows={4} label={common[locale].words.loading} />}>
              <Meetings locale={locale} councilId={c.id} committeeId={x.id} searchParams={searchParams} none={outside ? t.committees.outside.none : t.meetings.none} />
            </Suspense>
            {x.before.map((b) => (
              <p key={b.id} className="mt-3 text-small text-ink-2">
                <Rich text={t.committees.before} values={{ date: formatDate(locale, b.last) }} links={{ before: href(locale, `/${c.id}/committees/${b.id}`) }} />
              </p>
            ))}
          </Section>
        </div>
      </div>
    </>
  );
}

/** The committee's next three meetings, then its past ones, newest first, a page at a time. */
async function Meetings({
  locale,
  councilId,
  committeeId,
  searchParams,
  none,
}: {
  locale: Locale;
  councilId: string;
  committeeId: number;
  searchParams: Promise<SearchParams>;
  none: string;
}) {
  const page = pageParam(await searchParams);
  const [upcoming, past, held] = await Promise.all([
    page === 1 ? listMeetings(councilId, { when: "upcoming", page: 1, committeeId }) : null,
    listMeetings(councilId, { when: "past", page, committeeId }),
    papersOf(councilId),
  ]);
  const rows = [...(upcoming?.rows.slice(0, 3).reverse() ?? []), ...past.rows];
  if (!rows.length && !past.total) return <p className="text-ink-2">{none}</p>;
  return (
    <>
      <div className="rows">
        {rows.map((r) => (
          <MeetingItem key={r.id} locale={locale} row={r} minutesHeld={held.minutes} />
        ))}
      </div>
      <Pagination locale={locale} path={`/${councilId}/committees/${committeeId}`} page={page} total={past.total} pageSize={PAGE_SIZE} anchor="meetings" />
    </>
  );
}
