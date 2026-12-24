import { notFound } from "next/navigation";
import { CouncilCabinetBlock, Named } from "@/components/cabinet";
import { CouncilBrief } from "@/components/council-brief";
import { CouncilTax } from "@/components/council-tax";
import { Ombudsman } from "@/components/ombudsman";
import { PlanningPermission } from "@/components/planning-permission";
import { Regulators } from "@/components/regulators";
import { ComingToCabinetBlock } from "@/components/planned";
import { CouncilMoney, CouncilRisks } from "@/components/council-papers";
import { FollowLinks } from "@/components/follow-links";
import { COUNCIL_SEATS } from "@data/curated/council-seats";
import { onsCodeFor } from "@/data/postcode";
import { familyUrl, SITE } from "@/lib/site";
import { edauUkArea } from "@/lib/edau-uk";
import { registerEntry } from "@/lib/register";
import { softMutate, ynPlace } from "@/i18n/welsh";
import { engageMessages } from "@/i18n/messages/engage";
import { followMessages } from "@/i18n/messages/follow";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MeetingItem } from "@/components/meeting-item";
import { NothingFound } from "@/components/nothing-found";
import { PageHeader, Section } from "@/components/page-header";
import { ClimateAndFoi } from "@/components/outside";
import { Arriving, BlockSkeleton, ListSkeleton } from "@/components/skeleton";
import { councilCabinet, leadersOf } from "@/data/cabinets";
import { comingUp, councilActivity, councilFacts, hasMeetings, lastReadIfLate, papersOf, recentlyDecided } from "@/data/council";
import { getComposition } from "@/data/outside";
import { topicStats } from "@/data/search";
import { Figures } from "@/components/figures";
import { TOPIC_BY_SLUG, topicName } from "@/lib/topics";
import { forwardPlanCoverage } from "@/data/forward-plans";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatList, formatNumber, formatPercent } from "@/i18n/format";
import { cabinetMessages } from "@/i18n/messages/cabinets";
import { common } from "@/i18n/messages/common";
import { councilMessages } from "@/i18n/messages/council";
import { getLocale } from "@/i18n/server";
import { councilName, councilShort, liveCouncil, type CouncilConfig } from "@/lib/councils";
import { pageMetadata } from "@/lib/metadata";
import { councilFrom } from "@/lib/route";
import { rowsFor } from "@/components/seats";
import { Chamber, chamberGroups } from "@/components/chamber";
import { graphicsMessages } from "@/i18n/messages/graphics";
import { seatsNow } from "@/data/elections";
import { electionFor } from "@data/curated/elections";
import { electionDay } from "@/data/election-day";
import { daysToElection } from "@/data/elections";
import { electionDayMessages } from "@/i18n/messages/election-day";
import { ReorgLine } from "@/components/reorg-line";
import { balanceOf, type Balance } from "@/lib/largest-group";
import { atStart, partyColour, partySubject } from "@/lib/parties";
import { ukMessages } from "@/i18n/messages/uk";

type Params = Promise<{ council: string }>;

export async function generateMetadata({ params }: PageProps<"/[lang]/[council]">): Promise<Metadata> {
  const locale = await getLocale();
  const c = liveCouncil((await params).council);
  if (!c) notFound();
  const name = councilName(locale, c);
  return pageMetadata({
    locale,
    path: `/${c.id}`,
    title: name,
    description: await overviewLede(locale, c),
  });
}

/** What the page holds: it promises decisions only where we can read the council's minutes, and its records only where we hold some. */
async function overviewLede(locale: Locale, c: CouncilConfig): Promise<string> {
  const t = councilMessages[locale].overview;
  const [papers, meetings, facts] = await Promise.all([papersOf(c.id), hasMeetings(c.id), councilFacts(c.id)]);
  return (papers.minutes ? t.lede : meetings || facts.councillors ? t.ledeUnread : t.ledeOutside).replace("{name}", councilName(locale, c));
}

export default async function CouncilPage({ params }: PageProps<"/[lang]/[council]">) {
  const locale = await getLocale();
  const loading = common[locale].words.loading;
  return (
    <div className="container-page">
      <Suspense fallback={<BlockSkeleton lines={2} label={loading} />}>
        <Header locale={locale} params={params} />
      </Suspense>
      <Suspense fallback={<Arriving />}>
        <YearGlance locale={locale} params={params} />
      </Suspense>
      <Suspense fallback={<Arriving />}>
        <Overview locale={locale} params={params} />
      </Suspense>
      <Suspense fallback={<BlockSkeleton lines={4} label={loading} />}>
        <Seats locale={locale} params={params} />
      </Suspense>
      <Suspense fallback={<Arriving />}>
        <WhoAndWhat locale={locale} params={params} />
      </Suspense>
      <Suspense fallback={<ListSkeleton rows={6} label={loading} />}>
        <Body locale={locale} params={params} />
        <More locale={locale} params={params} />
        <Outside locale={locale} params={params} />
        <Elsewhere locale={locale} params={params} />
      </Suspense>
    </div>
  );
}

async function Header({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  const t = councilMessages[locale].overview;
  const facts = await councilFacts(c.id);
  const name = councilName(locale, c);
  return (
    <PageHeader title={name} lede={await overviewLede(locale, c)}>
      {facts.councillors ? (
        <p className="text-small text-ink-2">
          {(facts.wards ? t.facts : t.factsNoWards)
            .replace("{councillors}", formatNumber(locale, facts.councillors))
            .replace("{wards}", formatNumber(locale, facts.wards))}{" "}
          <OfficialLink c={c} text={t.officialSite} />
        </p>
      ) : (
        <p className="text-small text-ink-2">
          <OfficialLink c={c} text={t.officialSite} />
        </p>
      )}
      {registerEntry(c.id)?.nation === "Wales" ? (
        <p className="mt-1.5 text-small">
          <a href={`${SITE.sister.url}/${c.id}`} rel="noopener">
            {t.fullRecord.replace("{name}", councilShort(locale, c))}
          </a>
        </p>
      ) : null}
      <Suspense fallback={<Arriving />}>
        <LateLine locale={locale} councilId={c.id} />
      </Suspense>
      <Suspense fallback={<Arriving />}>
        <RunsLine locale={locale} councilId={c.id} />
      </Suspense>
      <Suspense fallback={<Arriving />}>
        <NextElection locale={locale} councilId={c.id} />
      </Suspense>
      <ReorgLine locale={locale} councilId={c.id} />
    </PageHeader>
  );
}


/** Says when the council's records were last read, once its website has stopped letting us read them, or that they never were. */
async function LateLine({ locale, councilId }: { locale: Locale; councilId: string }) {
  const t = ukMessages[locale].council;
  const [last, meetings, facts] = await Promise.all([lastReadIfLate(councilId), hasMeetings(councilId), councilFacts(councilId)]);
  const line = last ? t.lastRead.replace("{date}", formatDate(locale, last)) : !meetings && !facts.councillors ? t.neverRead : null;
  return line ? <p className="mt-3 measure-62 text-small text-ink-2">{line}</p> : null;
}

/** How many seats the council has, so that an empty one shows as empty. Open Council Data UK counts them each year. */
async function councilSize(councilId: string): Promise<number | null> {
  return electionFor(councilId)?.election2022.total ?? (await getComposition(councilId))?.seats ?? null;
}

/** The council's chamber now: one dot per seat, by party or group, from its own list of current councillors. */
async function Seats({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  const [seats, size] = await Promise.all([seatsNow(), councilSize(c.id)]);
  const groups = chamberGroups(locale, rowsFor(seats, c.id), size);
  if (!groups.length) return null;
  return (
    <Section id="chamber" icon="council" title={graphicsMessages[locale].chamber.title} className="border-t border-rule">
      <Chamber locale={locale} name={councilName(locale, c)} groups={groups} />
    </Section>
  );
}

/** The next election day, where this council is on the list of those voting (pipeline/jobs/election-day.ts). */
async function NextElection({ locale, councilId }: { locale: Locale; councilId: string }) {
  const [day, days] = await Promise.all([electionDay(), daysToElection()]);
  if (!day?.councils[councilId] || days <= 0) return null;
  const t = electionDayMessages[locale];
  return (
    <p className="mt-2 text-small text-ink-2">
      {t.councilLine.replace("{day}", formatDate(locale, day.date, "weekday"))} <Link href={href(locale, "/elections")}>{t.councilLink}</Link>
    </p>
  );
}

/** Who has the most seats, in a sentence. */
function balanceWords(locale: Locale, b: Balance): string {
  const t = ukMessages[locale].council;
  const words = () => {
    if (b.kind === "unrecorded") return t.unrecorded;
    if (b.kind === "level") return t.groupsLevel.replace("{parties}", atStart(formatList(locale, b.groups.map((g) => partySubject(g.partyId, g.label).name))));
    const party = partySubject(b.partyId, b.label);
    return (b.majority ? t.groupMajority : t.groupLargest)[party.plural ? "many" : "one"].replace("{party}", atStart(party.name));
  };
  return words().replace("{n}", formatNumber(locale, b.seats)).replace("{total}", formatNumber(locale, b.total));
}

/**
 * Who runs the council, in a line: the largest group among its current
 * councillors and whether it has a majority, then the leader, then whether it
 * is run by committees. From the council's own records; each part is left out
 * when they don't give it.
 */
async function RunsLine({ locale, councilId }: { locale: Locale; councilId: string }) {
  const t = ukMessages[locale].council;
  const [seats, size, cabinet] = await Promise.all([seatsNow(), councilSize(councilId), councilCabinet(councilId)]);
  const top = balanceOf(rowsFor(seats, councilId), size);
  const leaders = cabinet ? leadersOf(cabinet) : [];
  // Nobody is called leader who isn't in the council's records: whoever chairs its Cabinet is named as that.
  const chair = leaders.length ? null : (cabinet?.chairedBy ?? null);
  const people = chair ? [chair] : leaders;
  const byCommittees = Boolean(cabinet?.byCommittees);
  if (!top && !people.length && !byCommittees) return null;
  const group = top ? balanceWords(locale, top) : null;
  // The party's colour marks the line, as it marks the party's seats in the chart below.
  const colour = top?.kind === "largest" ? partyColour(top.partyId === "ind" ? null : top.partyId) : "var(--rule-strong)";
  return (
    <p className="mt-4 measure-62 border-l-[3px] pl-3 text-body" style={{ borderColor: colour }}>
      {group}
      {group && people.length ? " " : ""}
      {people.length ? (
        <>
          {chair ? t.cabinetChair : cabinet?.electedMayor ? t.mayorIs : people.length > 1 ? t.leadersAre : t.leaderIs} <Named locale={locale} councilId={councilId} people={people} />.
        </>
      ) : null}
      {byCommittees ? ` ${cabinetMessages[locale].committees.line}` : ""}
    </p>
  );
}

/**
 * The council's last 12 months at a glance: how often it met, how many
 * meetings are explained here, how often councillors turned up, and a bar for
 * each topic it took most business on. Counted from the council's own
 * records; nothing here is written by AI. The council's register of formal
 * decisions is left out: most councils keep none, and a nought would mislead.
 */
async function YearGlance({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  const t = ukMessages[locale].council;
  const [activity, stats] = await Promise.all([councilActivity(), topicStats(c.id)]);
  const a = activity.find((x) => x.councilId === c.id);
  if (!a || !a.meetings) return null;
  const topics = stats
    .filter((x) => x.topic !== "council-running" && TOPIC_BY_SLUG.has(x.topic))
    .sort((x, y) => y.items - x.items)
    .slice(0, 6);
  const max = Math.max(1, ...topics.map((x) => x.items));
  return (
    <Section id="year" icon="latest" title={a.fullYear ? t.yearTitle : t.yearTitlePart} className="border-t border-rule">
      <div className="grid items-start gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Figures
          items={[
            { value: formatNumber(locale, a.meetings), label: t.yearMeetings },
            ...(a.summarised ? [{ value: formatNumber(locale, a.summarised), label: t.yearSummarised }] : []),
            ...(a.attendance !== null ? [{ value: formatPercent(locale, a.attendance), label: t.yearAttendance }] : []),
          ]}
        />
        {topics.length ? (
          <figure>
            <figcaption className="mb-2 text-small font-semibold">{t.yearTopics}</figcaption>
            <ul className="space-y-1.5">
              {topics.map((x, i) => (
                <li key={x.topic} className="grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_3rem] items-center gap-x-3 text-small sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_3rem]">
                  <Link href={`${href(locale, `/topics/${x.topic}`)}?council=${c.id}`} className="link-quiet leading-tight">
                    {topicName(locale, x.topic)}
                  </Link>
                  <div className="h-3.5 rounded-sm bg-surface" aria-hidden="true">
                    <div className={`h-3.5 rounded-sm ${i === 0 ? "bg-accent" : "bg-[var(--map-2)]"}`} style={{ width: `${(x.items / max) * 100}%` }} />
                  </div>
                  <span className="text-right font-semibold num">{formatNumber(locale, x.items)}</span>
                </li>
              ))}
            </ul>
          </figure>
        ) : null}
      </div>
    </Section>
  );
}

function OfficialLink({ c, text }: { c: CouncilConfig; text: string }) {
  return c.recordsUrl ? (
    <a href={c.recordsUrl} rel="noopener">
      {text}
    </a>
  ) : null;
}

async function Overview({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  return (
    <>
      <CouncilBrief locale={locale} councilId={c.id} />
      <CouncilTax locale={locale} councilId={c.id} name={councilName(locale, c)} short={councilShort(locale, c)} />
      <PlanningPermission locale={locale} councilId={c.id} />
      <CouncilMoney locale={locale} councilId={c.id} moreLink />
      <CouncilRisks locale={locale} councilId={c.id} />
      <Regulators locale={locale} councilId={c.id} />
      <Ombudsman locale={locale} councilId={c.id} name={councilName(locale, c)} />
    </>
  );
}

/** Who runs the council, and what it has said is coming to its Cabinet: each shown only where the council's records give it. */
async function WhoAndWhat({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  const [cabinet, coverage] = await Promise.all([councilCabinet(c.id), forwardPlanCoverage()]);
  const hasCabinet = Boolean(cabinet?.members.length || cabinet?.byCommittees);
  const hasPlan = coverage.some((x) => x.councilId === c.id && x.shown);
  if (!hasCabinet && !hasPlan) return null;
  // Side by side only when both are there: one alone takes the full width.
  return (
    <div className={hasCabinet && hasPlan ? "grid gap-x-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : undefined}>
      <CouncilCabinetBlock locale={locale} councilId={c.id} />
      <ComingToCabinetBlock locale={locale} councilId={c.id} />
    </div>
  );
}

async function Body({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  const t = councilMessages[locale].overview;
  const [upcoming, recent, loadedMeetings] = await Promise.all([comingUp(c.id, 6), recentlyDecided(c.id, 8), hasMeetings(c.id)]);
  return (
    <div className="grid gap-x-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Section id="recent" icon="decisions" title={t.recent} className="border-t border-rule">
        {recent.length ? (
          <div className="rows">
            {recent.map((r) => (
              <MeetingItem key={r.id} locale={locale} row={r} />
            ))}
          </div>
        ) : (
          <NothingFound locale={locale} council={loadedMeetings ? c.id : undefined} needs="minutes">
            {loadedMeetings ? t.recentNone : t.meetingsNotLoaded}
          </NothingFound>
        )}
      </Section>
      <Section
        id="upcoming"
        icon="meetings"
        title={t.upcoming}
        className="border-t border-rule"
        aside={loadedMeetings ? <Link href={href(locale, `/${c.id}/meetings`)}>{t.allMeetings}</Link> : undefined}
      >
        {upcoming.length ? (
          <div className="rows">
            {upcoming.map((r) => (
              <MeetingItem key={r.id} locale={locale} row={r} showOverview={false} />
            ))}
          </div>
        ) : (
          <p className="text-ink-2">{loadedMeetings ? t.upcomingNone : t.meetingsNotLoaded}</p>
        )}
      </Section>
    </div>
  );
}

/**
 * Following the council. OpenCouncils drops the Welsh site's area figures,
 * Welsh election notice, postcode finder and Welsh Government consultations
 * (Wales only, and unrouted here).
 */
async function More({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  const e = engageMessages[locale];
  return (
    <Section id="have-your-say" icon="have" title={e.title} className="border-t border-rule">
      <ul className="space-y-2">
        <li>
          <Link href={`${href(locale, "/follow")}?council=${c.id}`} className="font-semibold">
            {followMessages[locale].title}
          </Link>
        </li>
        <li>
          <Link href={href(locale, "/guide#have-your-say")}>{e.howCouncilsWork}</Link>
        </li>
      </ul>
      {(await hasMeetings(c.id)) ? (
        <div className="mt-6">
          <FollowLinks locale={locale} ics={`/feeds/${c.id}.ics`} />
        </div>
      ) : null}
    </Section>
  );
}

/** Climate plans and freedom of information, from mySociety's CAPE and WhatDoTheyKnow. */
async function Outside({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  return <ClimateAndFoi locale={locale} councilId={c.id} name={c.nameEn} />;
}

/** The same area on the sibling sites, by its ONS code or the sibling's own slug: plain links, nothing fetched. */
async function Elsewhere({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  const a = councilMessages[locale].overview;
  const entry = registerEntry(c.id);
  const code = entry?.nation === "Wales" ? onsCodeFor(c.id) : null;
  const cy = locale === "cy";
  const name = cy ? c.shortCy : c.shortEn;
  const area = entry ? edauUkArea(c.id, entry.kind) : null;
  const links = [
    // A Welsh council's fuller record is on the Welsh site, which holds planning, spending and performance too.
    ...(entry?.nation === "Wales" ? [{ key: "opencouncil", href: `${SITE.sister.url}/${c.id}`, text: a.elsewhereWales.replace("{name}", name) }] : []),
    ...(area ? [{ key: "edau-uk", href: area, text: a.elsewhereEdauUk.replace("{name}", name) }] : []),
    ...(code
      ? [
          { key: "openeconomy", href: `${familyUrl("openeconomy", locale)}/local-authority/${code}`, text: a.elsewhereEconomy.replace("{name}", name) },
          ...(COUNCIL_SEATS[code] ?? []).map((s) => ({
            key: s.slug,
            href: `${familyUrl("opensenedd", locale)}/constituencies/${s.slug}`,
            text: a.elsewhereSenedd.replace("{seat}", cy ? softMutate(s.name) : s.name),
          })),
          {
            key: "opencharity",
            href: `${familyUrl("opencharity", locale)}/charities?council=${code}`,
            text: a.elsewhereCharity.replace("{name}", name).replace("{yn}", ynPlace(name)),
          },
        ]
      : []),
  ];
  if (!links.length) return null;
  return (
    <Section id="elsewhere" title={a.elsewhere} className="border-t border-rule">
      <ul className="rows max-w-[44rem]">
        {links.map((l) => (
          <li key={l.key} className="py-2.5">
            <a href={l.href} rel="noopener">
              {l.text}
            </a>
          </li>
        ))}
      </ul>
    </Section>
  );
}
