import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { KindGuideLink, kindNote } from "@/components/take-part";
import { MeetingItem } from "@/components/meeting-item";
import { NoRecords, noRecordsLede } from "@/components/no-records";
import { WeekStrip } from "@/components/week-strip";
import { PageHeader } from "@/components/page-header";
import { FilterGroup, Pagination } from "@/components/pagination";
import { hasMeetings, hasPapers, listMeetings, papersOf, type MeetingWhen } from "@/data/council";
import { PAGE_SIZE } from "@/data/db";
import type { Locale } from "@/i18n/config";
import { common } from "@/i18n/messages/common";
import { councilMessages } from "@/i18n/messages/council";
import { getLocale } from "@/i18n/server";
import { ukMessages } from "@/i18n/messages/uk";
import { councilInText, councilName, liveCouncil, saidNo, type CouncilConfig } from "@/lib/councils";
import type { Unfiltered } from "@/lib/lists";
import { runByCommittees, shownKinds } from "@/lib/main-committees";
import { pageMetadata } from "@/lib/metadata";
import { oneOf, pageParam, type SearchParams } from "@/lib/params";
import { councilFrom } from "@/lib/route";

const WHEN = ["upcoming", "past"] as const satisfies readonly MeetingWhen[];
const CANCELLED = ["hide"] as const;

type Params = Promise<{ council: string }>;

export async function generateMetadata({ params }: PageProps<"/[lang]/[council]/meetings">): Promise<Metadata> {
  const locale = await getLocale();
  const c = liveCouncil((await params).council);
  if (!c) notFound();
  const t = councilMessages[locale].meetings;
  return pageMetadata({ locale, path: `/${c.id}/meetings`, title: `${t.title}: ${councilName(locale, c)}`, description: await meetingsLede(locale, c) });
}

/** Which of the council's meetings are explained: its Cabinet's, or its main committees' where it has none. Or that we can't read its papers, or any of its records, or read them no more. */
async function meetingsLede(locale: Locale, c: CouncilConfig): Promise<string> {
  if (!(await hasMeetings(c.id))) return noRecordsLede(locale, c, "meetings");
  if (saidNo(c.id)) return ukMessages[locale].council.meetingsAsRead.replace("{name}", councilInText(locale, c));
  const t = councilMessages[locale].meetings;
  const held = await papersOf(c.id);
  const lede = !held.agendas ? t.ledeUnread.agendas : !held.minutes ? t.ledeUnread.minutes : runByCommittees(c.id) ? t.ledeCommittees : t.lede;
  return lede.replace("{name}", councilInText(locale, c));
}

// With a filter chosen, made when it is asked for (src/lib/lists.ts).
export const instant = false;

export default async function MeetingsPage({ params, searchParams, unfiltered }: PageProps<"/[lang]/[council]/meetings"> & Unfiltered) {
  const locale = await getLocale();
  return (
    <div className="container-page">
      <Header locale={locale} params={params} />
      <Week locale={locale} params={params} />
      <List locale={locale} params={params} filters={unfiltered ? {} : await searchParams} />
    </div>
  );
}

async function Header({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  const t = councilMessages[locale].meetings;
  return <PageHeader title={t.title} lede={await meetingsLede(locale, c)} />;
}

async function Week({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  return <WeekStrip locale={locale} councilId={c.id} />;
}

async function List({ locale, params, filters: sp }: { locale: Locale; params: Params; filters: SearchParams }) {
  const c = await councilFrom(params);
  if (!(await hasMeetings(c.id))) return <NoRecords locale={locale} council={c} page="meetings" />;
  const t = councilMessages[locale];
  const kinds = shownKinds(c.id, await hasPapers(c.id));
  const kind = oneOf(sp, "kind", kinds);
  const when = oneOf(sp, "when", WHEN) ?? "past";
  const page = pageParam(sp);
  const cancelled = oneOf(sp, "cancelled", CANCELLED);
  const [{ rows, total }, held] = await Promise.all([listMeetings(c.id, { kind, when, page, hideCancelled: cancelled === "hide" }), papersOf(c.id)]);
  const path = `/${c.id}/meetings`;
  return (
    <>
      <div className="mb-6 space-y-3 border-t border-rule pt-6">
        <FilterGroup
          label={t.meetings.filterWhen}
          locale={locale}
          path={path}
          param="when"
          current={when === "past" ? undefined : when}
          params={{ kind, cancelled }}
          options={[
            { value: undefined, label: t.meetings.past },
            { value: "upcoming", label: t.meetings.upcoming },
          ]}
        />
        <FilterGroup
          label={t.meetings.filterKind}
          locale={locale}
          path={path}
          param="kind"
          current={kind}
          params={{ when: when === "past" ? undefined : when, cancelled }}
          options={[{ value: undefined, label: common[locale].words.all }, ...kinds.map((k) => ({ value: k, label: t.kinds[k] }))]}
        />
        <FilterGroup
          label={t.meetings.filterCancelled}
          locale={locale}
          path={path}
          param="cancelled"
          current={cancelled}
          params={{ kind, when: when === "past" ? undefined : when }}
          options={[
            { value: undefined, label: t.meetings.showCancelled },
            { value: "hide", label: t.meetings.hideCancelled },
          ]}
        />
        {kind ? (
          <p className="measure-62 text-small text-ink-2">
            {kindNote(locale, c.id, kind)} <KindGuideLink locale={locale} kind={kind} />
          </p>
        ) : null}
      </div>
      {rows.length ? (
        <div className="rows">
          {rows.map((r) => (
            <MeetingItem key={r.id} locale={locale} row={r} showOverview={when === "past"} minutesHeld={held.minutes} heading="h2" />
          ))}
        </div>
      ) : (
        <p className="text-ink-2">{t.meetings.none}</p>
      )}
      <Pagination locale={locale} path={path} page={page} total={total} pageSize={PAGE_SIZE} params={{ kind, when: when === "past" ? undefined : when, cancelled }} />
    </>
  );
}
