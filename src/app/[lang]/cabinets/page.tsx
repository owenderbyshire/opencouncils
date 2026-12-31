import type { Metadata } from "next";
import Link from "next/link";
import { AlsoListed, ByCommittees, CabinetRows, ChairRows, Holder, LeaderRows, missingPortfolios, Named, Portfolio, sortName, topicLeads } from "@/components/cabinet";
import { Figures } from "@/components/figures";
import { FilterForm } from "@/components/filter-form";
import { PageHeader, Section } from "@/components/page-header";
import { NoRecords, noRecordsLede } from "@/components/no-records";
import { queryString } from "@/components/pagination";
import { partsFrom, SeatsBar } from "@/components/seats";
import { allCabinets, leadersOf, type CouncilCabinet } from "@/data/cabinets";
import { PORTFOLIO_TOPIC_RULES } from "@data/curated/portfolio-topics";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatList, formatNumber } from "@/i18n/format";
import { cabinetMessages } from "@/i18n/messages/cabinets";
import { Rich } from "@/i18n/rich";
import { getLocale } from "@/i18n/server";
import { councilConfig, councilInText, councilName, liveCouncil } from "@/lib/councils";
import type { Unfiltered } from "@/lib/lists";
import { pageMetadata } from "@/lib/metadata";
import { param, type SearchParams } from "@/lib/params";
import { isNationalParty } from "@/lib/parties";
import { SITE } from "@/lib/site";
import { TOPIC_BY_SLUG, topicName } from "@/lib/topics";

/*
 * Who holds what, across every council we read. With no choice made the page shows
 * its figures, the leaders by party and the first few leaders. Choosing a
 * council shows that council's Cabinet in full; choosing a topic shows who
 * leads on it in every council. Every view has its own address.
 */

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

/** The law that asks councils run by committees to change. */
const COMMITTEE_LAW = "https://www.legislation.gov.uk/ukpga/2026/23/section/61";

/** Every role as a spreadsheet, from the open data API: a file to download, so a plain link. */
const ROLES_CSV = "/api/v1/cabinets?format=csv";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = cabinetMessages[locale];
  return pageMetadata({ locale, path: "/cabinets", title: t.metaTitle, description: t.description });
}

// With a filter chosen, made when it is asked for (src/lib/lists.ts).
export const instant = false;

export default async function CabinetsPage({ searchParams, unfiltered }: PageProps<"/[lang]/cabinets"> & Unfiltered) {
  const locale = await getLocale();
  const t = cabinetMessages[locale];
  return (
    <div className="container-page">
      <PageHeader title={t.title} lede={t.lede} />
      <Body locale={locale} filters={unfiltered ? {} : await searchParams} />
    </div>
  );
}

async function Body({ locale, filters: sp }: { locale: Locale; filters: SearchParams }) {
  const t = cabinetMessages[locale];
  const councilRaw = param(sp, "council");
  const council = councilRaw && liveCouncil(councilRaw) ? councilRaw : undefined;
  const topicRaw = param(sp, "topic");
  const topic = topicRaw && TOPIC_BY_SLUG.has(topicRaw) ? topicRaw : undefined;
  const all = await allCabinets();
  const one = council ? all.find((c) => c.councilId === council) : undefined;
  return (
    <>
      {!council && !topic ? <Summary locale={locale} all={all} /> : null}
      <div className="border-t border-rule pt-6">
        <p className="mb-3 measure-62 text-small text-ink-2">{t.choose}</p>
        <FilterForm locale={locale} path="/cabinets" council={council} topic={topic} />
      </div>
      {one ? <CouncilView locale={locale} c={one} topic={topic} /> : topic ? <TopicView locale={locale} all={all} topic={topic} /> : <Leaders locale={locale} all={all} />}
      <Method locale={locale} all={all} />
    </>
  );
}

/**
 * The page's figures and its lead. The lead counts the people who lead a council by party, in the order the site's
 * charts use: national parties by name, independents and local groups together. A second sentence names the councils
 * whose records name nobody.
 */
function Summary({ locale, all }: { locale: Locale; all: CouncilCabinet[] }) {
  const t = cabinetMessages[locale];
  const members = all.flatMap((c) => c.members);
  const leaders = all.flatMap(leadersOf);
  const chairs = all.reduce((n, c) => n + c.chairs.length, 0);
  const read = all.map((c) => c.readOn).filter((d): d is string => Boolean(d)).sort();
  const inParties = partsFrom(
    locale,
    leaders.map((l) => ({ partyId: isNationalParty(l.partyId) ? l.partyId : null, seats: 1 })),
    t.leadersOther,
  );
  const others = leaders.filter((l) => !isNationalParty(l.partyId));
  const local = others.filter((l) => l.partyId === "ind" || (l.partyLabel?.trim() && l.partyLabel.trim() !== "No party recorded")).length;
  const unrecorded = others.length - local;
  const part = (n: number, one: string, many: string, party = "") => fill(n === 1 ? one : many, { n: formatNumber(locale, n), party });
  const parts = [
    ...inParties.filter((p) => p.key !== "other").map((p) => part(p.seats, t.leadPartOne, t.leadPart, p.label)),
    ...(local ? [part(local, t.leadLocalOne, t.leadLocal)] : []),
    ...(unrecorded ? [part(unrecorded, t.leadNoPartyOne, t.leadNoParty)] : []),
  ];
  const readable = all.filter((c) => c.readOn);
  const unnamed = readable.filter((c) => !leadersOf(c).length).map((c) => sortName(locale, c.councilId)).sort((x, y) => x.localeCompare(y, locale));
  const byCommittees = all.filter((c) => c.byCommittees).length;
  return (
    <div className="pb-8">
      <Figures
        items={[
          { value: formatNumber(locale, members.length), label: t.figures.members },
          { value: fill(t.figures.leadersValue, { n: formatNumber(locale, readable.length - unnamed.length), total: formatNumber(locale, readable.length) }), label: t.figures.leaders },
          { value: formatNumber(locale, members.filter((m) => m.portfolio).length), label: t.figures.portfolios },
          { value: formatNumber(locale, chairs), label: t.figures.chairs },
        ]}
      />
      <p className="mt-6 measure-62 text-read">
        {leaders.length ? fill(t.lead, { n: formatNumber(locale, leaders.length), list: formatList(locale, parts) }) : t.leadNone}
        {leaders.length && unnamed.length ? ` ${unnamed.length <= 5 ? fill(t.leadMissing, { councils: formatList(locale, unnamed, { places: true }) }) : fill(t.leadMissingMany, { n: formatNumber(locale, unnamed.length) })}` : ""}
      </p>
      {byCommittees > 1 ? (
        <p className="mt-3 measure-62 text-small text-ink-2">
          {fill(t.committees.count, { n: formatNumber(locale, byCommittees) })} <Rich text={t.committees.change} links={{ law: COMMITTEE_LAW }} />
        </p>
      ) : null}
      {leaders.length > 1 ? (
        <div className="mt-5 max-w-[44rem]">
          <SeatsBar locale={locale} parts={inParties} label={t.leadersBar} compact />
        </div>
      ) : null}
      {read.length ? (
        <p className="mt-2 text-meta text-ink-2">
          {read[0] === read.at(-1) ? fill(t.readOnDay, { date: formatDate(locale, read[0]) }) : fill(t.readBetween, { from: formatDate(locale, read[0]), to: formatDate(locale, read.at(-1)) })}
        </p>
      ) : null}
    </div>
  );
}

const councilLink = (locale: Locale, council: string, topic?: string) => href(locale, "/cabinets") + queryString({ council, topic });

/** The councils whose records we don't have, folded away under one line. */
function Unread({ locale, councils, className }: { locale: Locale; councils: CouncilCabinet[]; className: string }) {
  const t = cabinetMessages[locale];
  if (!councils.length) return null;
  return (
    <details className={className}>
      <summary className="cursor-pointer py-3 text-small">{councils.length === 1 ? t.unreadOne : fill(t.unread, { n: formatNumber(locale, councils.length) })}</summary>
      <p className="measure-68 pb-3 text-small text-ink-2">
        <CouncilList locale={locale} councils={councils} />
      </p>
    </details>
  );
}

/** Councils in a line, each a link to who runs it. */
const CouncilList = ({ locale, councils }: { locale: Locale; councils: CouncilCabinet[] }) =>
  [...councils]
    .sort((a, b) => sortName(locale, a.councilId).localeCompare(sortName(locale, b.councilId), locale))
    .map((c, i) => (
      <span key={c.councilId}>
        {i ? ", " : ""}
        <Link href={councilLink(locale, c.councilId)} scroll={false}>
          {sortName(locale, c.councilId)}
        </Link>
      </span>
    ));

/** Who leads each council: the first eight, the rest one click away. */
function Leaders({ locale, all }: { locale: Locale; all: CouncilCabinet[] }) {
  const t = cabinetMessages[locale];
  // Councils whose records name somebody come first, so the open rows always say something.
  const named = (c: CouncilCabinet) => (leadersOf(c).length ? 0 : 1);
  const sorted = all.filter((c) => c.readOn).sort((a, b) => named(a) - named(b) || sortName(locale, a.councilId).localeCompare(sortName(locale, b.councilId), locale));
  const table = (list: CouncilCabinet[], head: boolean) => (
    <table className="data-table data-table-stack">
      <thead className={head ? undefined : "visually-hidden"}>
        <tr>
          <th scope="col">{t.cols.council}</th>
          <th scope="col">{t.cols.leader}</th>
          <th scope="col">{t.cols.portfolio}</th>
        </tr>
      </thead>
      <tbody>
        {list.map((c) => {
          const leaders = leadersOf(c);
          const posts = [...new Set(leaders.flatMap((l) => l.posts))];
          return (
            <tr key={c.councilId}>
              <th scope="row" className="sm:w-[14rem]">
                <Link href={councilLink(locale, c.councilId)} scroll={false}>
                  {sortName(locale, c.councilId)}
                </Link>
              </th>
              {leaders.length ? (
                <>
                  <td data-label={t.cols.leader} className="sm:w-[16rem]">
                    <div className="space-y-2">
                      {leaders.map((l) => (
                        <Holder key={l.councillorId} locale={locale} councilId={c.councilId} p={l} />
                      ))}
                    </div>
                  </td>
                  <td data-label={t.cols.portfolio}>
                    {posts.length ? (
                      <span className="block" lang={locale === "cy" ? "en" : undefined}>
                        {posts.join("; ")}
                      </span>
                    ) : c.electedMayor ? (
                      <span className="block text-ink-2">{t.roles.mayor}</span>
                    ) : null}
                    {c.byCommittees ? <span className="block text-small text-ink-2">{t.committees.none}</span> : null}
                  </td>
                </>
              ) : (
                <td colSpan={2} className="text-ink-2">
                  {t.leaderUnknown}
                  {c.byCommittees ? `. ${t.committees.none}` : ""}
                  {c.chairedBy ? (
                    <>
                      . {t.chairedBy} <Named locale={locale} councilId={c.councilId} people={[c.chairedBy]} />
                    </>
                  ) : null}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
  return (
    <Section id="leaders" title={t.leadersTitle} className="mt-8 border-t border-rule">
      {table(sorted.slice(0, 8), true)}
      {sorted.length > 8 ? (
        <details className="border-t border-rule">
          <summary className="cursor-pointer py-3 text-small">{fill(t.leadersAll, { n: formatNumber(locale, sorted.length) })}</summary>
          <div className="border-t border-rule">{table(sorted.slice(8), false)}</div>
        </details>
      ) : null}
      <Unread locale={locale} councils={all.filter((c) => !c.readOn)} className="border-t border-rule" />
    </Section>
  );
}

/** One council's Cabinet in full, then its committee chairs, then where it comes from. */
function CouncilView({ locale, c, topic }: { locale: Locale; c: CouncilCabinet; topic?: string }) {
  const t = cabinetMessages[locale];
  const council = councilConfig(c.councilId)!;
  const name = councilName(locale, council);
  const back = (
    <Link href={href(locale, "/cabinets") + queryString({ topic })} scroll={false}>
      {t.allCouncils}
    </Link>
  );
  if (!c.readOn)
    return (
      <Section id="cabinet" title={fill(t.councilTitle, { name })} className="mt-8 border-t border-rule" aside={back}>
        <p className="mb-4 measure-62 text-ink-2">{noRecordsLede(locale, council, "cabinet")}</p>
        <NoRecords locale={locale} council={council} page="cabinet" />
      </Section>
    );
  const members = topic ? c.members.filter((m) => m.topics.includes(topic)) : c.members;
  const missing = missingPortfolios(locale, c);
  // Why nobody is listed, when nobody is.
  const none =
    topic && c.members.length
      ? t.bothNone
      : council.system === "vale"
        ? (missing ?? t.cabinetPageUnread)
        : c.cabinet
          ? t.councilNoMembers
          : t.councilNoCabinet;
  return (
    <>
      <Section
        id="cabinet"
        title={c.byCommittees ? fill(t.committees.title, { name }) : topic ? `${fill(t.councilTitle, { name })}: ${topicName(locale, topic)}` : fill(t.councilTitle, { name })}
        className="mt-8 border-t border-rule"
        aside={back}
      >
        {c.byCommittees ? (
          <ByCommittees locale={locale} c={c} />
        ) : (
          <>
            {topic ? null : <LeaderRows locale={locale} c={c} />}
            {members.length ? <CabinetRows locale={locale} c={c} members={members} /> : <p className={`measure-62 text-ink-2 ${c.leaders.length ? "mt-3" : ""}`}>{none}</p>}
            {topic ? null : <AlsoListed locale={locale} c={c} />}
          </>
        )}
        {topic && c.members.length ? (
          <p className="mt-3 text-small">
            <Link href={councilLink(locale, c.councilId)} scroll={false}>
              {t.seeCabinet}
            </Link>
          </p>
        ) : null}
        <div className="mt-4 measure-68 space-y-1 text-meta text-ink-2">
          {missing && !topic && c.members.length ? <p>{missing}</p> : null}
          {c.readOn ? <p>{fill(t.sourceLine, { name: councilInText(locale, council), date: formatDate(locale, c.readOn) })}</p> : null}
          {c.postsReadOn ? <p>{fill(council.system === "vale" ? t.sourceCabinetPage : t.sourcePosts, { date: formatDate(locale, c.postsReadOn) })}</p> : null}
          <p>
            {c.officialUrl || c.byCommittees ? (
              <a href={c.byCommittees?.source ?? c.officialUrl!} rel="noopener">
                {c.byCommittees ? t.committees.source : t.officialCabinet}
              </a>
            ) : null}
            {c.officialUrl || c.byCommittees ? ". " : ""}
            <Link href={href(locale, `/${c.councilId}`)}>{name}</Link>
          </p>
        </div>
      </Section>
      {!topic ? (
        <Section id="chairs" title={c.byCommittees ? t.committees.chairsTitle : t.chairsTitle} className="border-t border-rule">
          <p className="-mt-1 mb-2 measure-62 text-small text-ink-2">{c.byCommittees ? t.committees.chairsLede : t.chairsLede}</p>
          {c.chairs.length ? <ChairRows locale={locale} councilId={c.councilId} chairs={c.chairs} /> : <p className="text-ink-2">{t.chairsNone}</p>}
        </Section>
      ) : null}
    </>
  );
}

/** Everyone in a Welsh Cabinet whose portfolio is named for one topic, council by council. */
function TopicView({ locale, all, topic }: { locale: Locale; all: CouncilCabinet[]; topic: string }) {
  const t = cabinetMessages[locale];
  const leads = topicLeads(all, topic).sort((a, b) => sortName(locale, a.councilId).localeCompare(sortName(locale, b.councilId), locale) || a.m.name.localeCompare(b.m.name, locale));
  const withLead = new Set(leads.map((l) => l.councilId));
  // Councils whose records name portfolios, none of them for this topic; and councils whose records name none at all, which can't be matched.
  const without = all.filter((c) => !withLead.has(c.councilId) && c.members.some((m) => m.portfolio));
  const unknown = all.filter((c) => c.readOn && !c.members.some((m) => m.portfolio) && !c.byCommittees);
  const byCommittees = all.filter((c) => c.byCommittees);
  // Ten rows on first view, the rest one click away.
  const leadTable = (list: typeof leads, head: boolean) => (
    <table className="data-table data-table-stack">
      <thead className={head ? undefined : "visually-hidden"}>
        <tr>
          <th scope="col">{t.cols.council}</th>
          <th scope="col">{t.cols.name}</th>
          <th scope="col">{t.cols.portfolio}</th>
        </tr>
      </thead>
      <tbody>
        {list.map(({ councilId, m }) => (
          <tr key={`${councilId}-${m.councillorId}`}>
            <th scope="row" className="sm:w-[14rem]">
              <Link href={councilLink(locale, councilId)} scroll={false}>
                {sortName(locale, councilId)}
              </Link>
            </th>
            <td data-label={t.cols.name} className="sm:w-[16rem]">
              <Holder locale={locale} councilId={councilId} p={m} />
            </td>
            <td data-label={t.cols.portfolio}>
              <Portfolio locale={locale} m={m} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <Section
      id="topic"
      title={fill(t.topicTitle, { topic: topicName(locale, topic) })}
      className="mt-8 border-t border-rule"
      aside={
        <Link href={href(locale, "/cabinets")} scroll={false}>
          {t.allCouncils}
        </Link>
      }
    >
      <p className="-mt-1 mb-3 measure-62 text-small text-ink-2">
        {t.topicLede}{" "}
        {leads.length
          ? leads.length === 1
            ? t.topicCountOne
            : fill(t.topicCount, { n: formatNumber(locale, leads.length), councils: formatNumber(locale, withLead.size) })
          : ""}
        {leads.length ? "." : ""}
      </p>
      {leads.length ? (
        <>
          {leadTable(leads.slice(0, 10), true)}
          {leads.length > 10 ? (
            <details className="border-t border-rule">
              <summary className="cursor-pointer py-3 text-small">{fill(t.topicAll, { n: formatNumber(locale, leads.length) })}</summary>
              <div className="border-t border-rule">{leadTable(leads.slice(10), false)}</div>
            </details>
          ) : null}
        </>
      ) : (
        <p className="text-ink-2">{t.topicNone}</p>
      )}
      {leads.length && without.length ? (
        <p className="mt-4 measure-68 text-small text-ink-2">
          {t.topicMissing} <CouncilList locale={locale} councils={without} />.
        </p>
      ) : null}
      {unknown.length ? (
        <p className="mt-2 measure-68 text-small text-ink-2">
          {t.topicUnknown} <CouncilList locale={locale} councils={unknown} />.
        </p>
      ) : null}
      {byCommittees.length ? (
        <p className="mt-2 measure-68 text-small text-ink-2">
          {t.committees.topic} <CouncilList locale={locale} councils={byCommittees} />.
        </p>
      ) : null}
      <Unread locale={locale} councils={all.filter((c) => !c.readOn)} className="mt-2" />
    </Section>
  );
}

/** Where the list comes from, the words that match portfolios to topics, each council's records, and the download: all folded away. */
function Method({ locale, all }: { locale: Locale; all: CouncilCabinet[] }) {
  const t = cabinetMessages[locale];
  const source = (c: CouncilCabinet) => {
    if (!c.readOn) return t.leaderUnread;
    if (c.byCommittees) return t.committees.none;
    if (!c.members.length) return t.coverageNoCabinet;
    const kinds = new Set(c.members.filter((m) => m.portfolio).map((m) => m.source));
    if (kinds.has("key-posts") && kinds.has("executive-posts")) return t.coverageBoth;
    if (kinds.has("key-posts")) return t.coverageKey;
    if (kinds.has("executive-posts")) return t.coveragePosts;
    if (kinds.has("committee-list")) return t.coverageList;
    return t.coverageNone;
  };
  const sorted = [...all].sort((a, b) => sortName(locale, a.councilId).localeCompare(sortName(locale, b.councilId), locale));
  return (
    <section className="mt-8 border-t border-rule py-8">
      <p className="text-small">
        <a href={ROLES_CSV} className="font-semibold">
          {t.download}
        </a>
      </p>
      <p className="mt-1 measure-62 text-meta text-ink-2">
        <Rich text={t.downloadNote} links={{ api: href(locale, "/data") }} />
      </p>
      <details className="mt-5 measure-68">
        <summary className="cursor-pointer text-small font-semibold">{t.methodTitle}</summary>
        <div className="mt-3 space-y-3 text-small">
          {t.method.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          <p>
            <Rich text={t.problem} values={{ email: SITE.contactEmail }} links={{ email: `mailto:${SITE.contactEmail}` }} />
          </p>
        </div>
      </details>
      <details className="mt-3 measure-68">
        <summary className="cursor-pointer text-small font-semibold">{t.topicMethodTitle}</summary>
        <div className="mt-3 text-small">
          <p>{t.topicMethod}</p>
          <dl className="mt-3 space-y-2">
            {PORTFOLIO_TOPIC_RULES.map((r) => (
              <div key={r.topic}>
                <dt className="font-semibold">
                  <Link href={href(locale, "/cabinets") + queryString({ topic: r.topic })}>{topicName(locale, r.topic)}</Link>
                </dt>
                <dd className="text-ink-2">
                  <span lang={locale === "cy" ? "en" : undefined}>{r.words.join(", ")}</span>
                  {r.not ? (
                    <>
                      {" "}
                      ({t.topicMethodNot} <span lang={locale === "cy" ? "en" : undefined}>{r.not.join(", ")}</span>)
                    </>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </details>
      <details className="mt-3">
        <summary className="cursor-pointer text-small font-semibold">{t.coverageTitle}</summary>
        <table className="data-table mt-3 max-w-[44rem] [&_th]:whitespace-normal">
          <thead>
            <tr>
              <th scope="col">{t.coverageCols.council}</th>
              <th scope="col">{t.coverageCols.portfolios}</th>
              <th scope="col">{t.coverageCols.read}</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((c) => (
              <tr key={c.councilId}>
                <th scope="row">
                  <Link href={councilLink(locale, c.councilId)}>{sortName(locale, c.councilId)}</Link>
                </th>
                <td>{source(c)}</td>
                <td className="whitespace-nowrap max-[22em]:whitespace-normal">{c.readOn ? formatDate(locale, c.readOn, "short") : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
