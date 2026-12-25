import Link from "next/link";
import { Fragment } from "react";
import { Section } from "@/components/page-header";
import { allCabinets, councilCabinet, leadersOf, type CabinetMember, type CommitteeChair, type CouncilCabinet, type MainCommittee, type OfficeHolder } from "@/data/cabinets";
import { href, type Locale } from "@/i18n/config";
import { andBefore, formatDate, formatNumber } from "@/i18n/format";
import { cabinetMessages } from "@/i18n/messages/cabinets";
import { isExecutivePost, saysDeputyLeader, saysDeputyMayor, saysElectedMayor, saysLeader } from "@/lib/cabinet";
import { committeeName } from "@/lib/committees";
import { councilConfig, councilInText, councilShort } from "@/lib/councils";
import { atStart, partyColour, partyName } from "@/lib/parties";

/*
 * Who holds what: the pieces shared by the all-Wales page, a council's
 * overview and the topic pages. Portfolios are the council's own words,
 * usually English, so they carry lang="en" on Welsh pages.
 */

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

/** A party's colour as a data mark beside a name. The party is always written out as well. */
export function PartyDot({ partyId, partyLabel }: { partyId: string | null; partyLabel: string | null }) {
  return <span aria-hidden="true" className="mt-[0.45rem] inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: partyColour(partyId, partyLabel) }} />;
}

/** A councillor's name, linked to their page, with their party beneath. */
export function Holder({ locale, councilId, p }: { locale: Locale; councilId: string; p: OfficeHolder }) {
  return (
    <span className="flex items-start gap-2">
      <PartyDot partyId={p.partyId} partyLabel={p.partyLabel} />
      <span>
        <Link href={href(locale, `/${councilId}/councillors/${p.councillorId}`)} className="font-semibold">
          {p.name}
        </Link>
        <span className="block text-small text-ink-2">{partyName(locale, p.partyId, p.partyLabel)}</span>
      </span>
    </span>
  );
}

/** People named in a sentence: each linked to their page, with their party after. */
export function Named({ locale, councilId, people }: { locale: Locale; councilId: string; people: OfficeHolder[] }) {
  return people.map((p, i) => (
    <Fragment key={p.councillorId}>
      {i === 0 ? "" : i === people.length - 1 ? ` ${andBefore(locale, p.name)} ` : ", "}
      <Link href={href(locale, `/${councilId}/councillors/${p.councillorId}`)}>{p.name}</Link>
      {p.partyId || p.partyLabel ? ` (${partyName(locale, p.partyId, p.partyLabel)})` : ""}
    </Fragment>
  ));
}

/** The portfolio in the council's words, or a plain statement that its records give none. */
export function Portfolio({ locale, m }: { locale: Locale; m: CabinetMember }) {
  const t = cabinetMessages[locale];
  if (!m.posts.length) return <span className="text-ink-2">{m.unread ? t.portfolioUnread : t.noPortfolio}</span>;
  return <span lang={locale === "cy" ? "en" : undefined}>{m.posts.join("; ")}</span>;
}

/** Whether the council's wording already says the member's role ("Deputy Leader & Cabinet Member for Education"). */
function wordingSaysRole(m: CabinetMember, c: CouncilCabinet): boolean {
  const mayor = c.electedMayor ? councilConfig(c.councilId) : null;
  return m.posts.some((p) => {
    if (m.role === "leader") return mayor ? saysElectedMayor(p, mayor) : saysLeader(p);
    if (m.role === "deputy") return mayor ? saysDeputyMayor(p) : saysDeputyLeader(p);
    return isExecutivePost(p, mayor);
  });
}

/** A member's role in a word or two. */
function roleName(locale: Locale, m: CabinetMember, c: CouncilCabinet): string {
  const t = cabinetMessages[locale].roles;
  if (m.role === "leader") return c.electedMayor ? t.mayor : t.leader;
  if (m.role === "deputy") return c.electedMayor ? t.deputyMayor : t.deputy;
  return m.councillorId === c.chairedBy?.councillorId && !leadersOf(c).length ? t.chair : t.member;
}

/**
 * Cabinet members as rows: who, their role, and their post in the council's words. The role is left out in English
 * where the wording already says it, unless they chair a Cabinet whose leader isn't named; Welsh pages keep it,
 * because the wording is usually English. Where the council's records give no member a post, the rows don't each say
 * so: the note under the list does. A leader needs no portfolio, so nothing is said of one they don't have.
 */
export function CabinetRows({ locale, c, members }: { locale: Locale; c: CouncilCabinet; members: CabinetMember[] }) {
  const noPosts = !c.members.some((m) => m.posts.length);
  return (
    <ul className="rows">
      {members.map((m) => {
        const name = roleName(locale, m, c);
        const role = locale === "en" && wordingSaysRole(m, c) && name !== cabinetMessages[locale].roles.chair ? null : name;
        return (
          <li key={m.councillorId} className="grid gap-x-8 gap-y-1 py-3 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
            <Holder locale={locale} councilId={c.councilId} p={m} />
            <p className="pl-[1.125rem] text-small sm:pl-0 sm:text-body">
              {role ? <span className="block text-ink-2">{role}</span> : null}
              {(noPosts || m.role === "leader") && !m.posts.length ? null : (
                <span className="block">
                  <Portfolio locale={locale} m={m} />
                </span>
              )}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** People the council lists with its Cabinet who have no post on it, as one line under its members. */
export function AlsoListed({ locale, c }: { locale: Locale; c: CouncilCabinet }) {
  if (!c.alsoListed.length) return null;
  return (
    <p className="my-3 measure-62 text-small text-ink-2">
      {cabinetMessages[locale].alsoListed}{" "}
      {c.alsoListed.map((p, i) => (
        <Fragment key={p.councillorId}>
          {i === 0 ? "" : i === c.alsoListed.length - 1 ? ` ${andBefore(locale, p.name)} ` : ", "}
          <Link href={href(locale, `/${c.councilId}/councillors/${p.councillorId}`)}>{p.name}</Link>
          {p.posts.length ? (
            <>
              {" ("}
              <span lang={locale === "cy" ? "en" : undefined}>{p.posts.join("; ")}</span>)
            </>
          ) : null}
        </Fragment>
      ))}
      .
    </p>
  );
}

/** Chairs of a council's scrutiny and planning committees. */
export function ChairRows({ locale, councilId, chairs }: { locale: Locale; councilId: string; chairs: CommitteeChair[] }) {
  return (
    <ul className="rows">
      {chairs.map((c) => {
        const name = committeeName(locale, c.committeeEn, c.committeeCy);
        return (
          <li key={`${c.committeeId}-${c.councillorId}`} className="grid gap-x-8 gap-y-1 py-3 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
            <Holder locale={locale} councilId={councilId} p={c} />
            <p className="pl-[1.125rem] text-small sm:pl-0 sm:text-body">
              <Link href={href(locale, `/${councilId}/committees/${c.committeeId}`)} lang={name.lang}>
                {name.text}
              </Link>
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** The committees that take the main decisions at a council with no Cabinet, each with whoever chairs it. */
function MainCommitteeRows({ locale, councilId, committees }: { locale: Locale; councilId: string; committees: MainCommittee[] }) {
  const t = cabinetMessages[locale].committees;
  return (
    <ul className="rows">
      {committees.map((c) => {
        const name = committeeName(locale, c.nameEn, c.nameCy);
        return (
          <li key={c.id} className="py-3">
            <Link href={href(locale, `/${councilId}/committees/${c.id}`)} className="font-semibold" lang={name.lang}>
              {name.text}
            </Link>
            <span className="mt-1 block text-small text-ink-2">
              {c.chairs.length ? `${t.chair} ` : t.noChair}
              {c.chairs.map((p, i) => (
                <span key={p.councillorId}>
                  {i ? ", " : ""}
                  <Link href={href(locale, `/${councilId}/councillors/${p.councillorId}`)}>{p.name}</Link> ({partyName(locale, p.partyId, p.partyLabel)})
                </span>
              ))}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Whoever leads the council and isn't listed on a Cabinet: their post in the council's words, or what they are in ours. */
export function LeaderRows({ locale, c }: { locale: Locale; c: CouncilCabinet }) {
  const t = cabinetMessages[locale].roles;
  if (!c.leaders.length) return null;
  const role = c.electedMayor ? t.mayor : c.leaders.length > 1 ? t.sharedLeader : t.leader;
  return (
    <ul className="rows border-b border-rule">
      {c.leaders.map((p) => (
        <li key={p.councillorId} className="grid gap-x-8 gap-y-1 py-3 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
          <Holder locale={locale} councilId={c.councilId} p={p} />
          <p className="pl-[1.125rem] text-small sm:pl-0 sm:text-body">
            {locale === "en" && p.posts.length && c.leaders.length === 1 ? null : <span className="block text-ink-2">{role}</span>}
            {p.posts.length ? (
              <span className="block" lang={locale === "cy" ? "en" : undefined}>
                {p.posts.join("; ")}
              </span>
            ) : null}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** Who runs a council with no Cabinet: what that means, its leader where its records name one, and its main committees. */
export function ByCommittees({ locale, c, first = Infinity }: { locale: Locale; c: CouncilCabinet; first?: number }) {
  const t = cabinetMessages[locale];
  const council = councilConfig(c.councilId);
  if (!c.byCommittees || !council) return null;
  const { committees } = c.byCommittees;
  return (
    <>
      <p className="-mt-1 mb-2 measure-62 text-small text-ink-2">{fill(t.committees.lede, { name: atStart(councilInText(locale, council)) })}</p>
      <LeaderRows locale={locale} c={c} />
      <MainCommitteeRows locale={locale} councilId={c.councilId} committees={committees.slice(0, first)} />
      {committees.length > first ? (
        <details className="border-t border-rule">
          <summary className="cursor-pointer py-3 text-small">{fill(t.committees.showAll, { n: formatNumber(locale, committees.length) })}</summary>
          <div className="border-t border-rule">
            <MainCommitteeRows locale={locale} councilId={c.councilId} committees={committees.slice(first)} />
          </div>
        </details>
      ) : null}
    </>
  );
}

/** How many of a Cabinet's members the council's records give no portfolio for, as a sentence; nothing when all have one. */
export function missingPortfolios(locale: Locale, c: CouncilCabinet): string | null {
  const t = cabinetMessages[locale];
  // The pages that give the portfolios have not been readable lately: say that, and not that the records give none.
  if (c.postsStaleSince) {
    const date = formatDate(locale, c.postsStaleSince);
    if (councilConfig(c.councilId)?.system === "vale") return fill(t.cabinetPageStale, { date });
    if (c.members.some((m) => m.unread)) return fill(t.postsStale, { date });
  }
  const without = c.members.filter((m) => !m.portfolio && m.role !== "leader").length;
  const others = c.members.filter((m) => m.role !== "leader").length;
  if (!without || !others) return null;
  if (without === others) return t.portfoliosMissingAll;
  return without === 1 ? t.portfoliosMissingOne : fill(t.portfoliosMissingSome, { n: formatNumber(locale, without) });
}

/**
 * "Who runs the council" on a council's overview: the leader, deputy leaders
 * and the first Cabinet members, with the rest and the committee chairs one
 * click away. A council run by committees shows those and their chairs.
 * Nothing is shown for any other council whose records give no Cabinet.
 */
export async function CouncilCabinetBlock({ locale, councilId }: { locale: Locale; councilId: string }) {
  const c = await councilCabinet(councilId);
  if (!c || !(c.members.length || c.byCommittees)) return null;
  const t = cabinetMessages[locale];
  const first = c.members.slice(0, 5);
  const rest = c.members.slice(5);
  const missing = missingPortfolios(locale, c);
  return (
    <Section id="cabinet" icon="council" title={t.block.title} className="border-t border-rule" aside={<Link href={href(locale, "/cabinets")}>{t.block.all}</Link>}>
      {c.byCommittees ? (
        <ByCommittees locale={locale} c={c} first={6} />
      ) : (
        <>
          <p className="-mt-1 mb-2 measure-62 text-small text-ink-2">{c.electedMayor ? t.block.ledeMayor : t.block.lede}</p>
          <LeaderRows locale={locale} c={c} />
          <CabinetRows locale={locale} c={c} members={first} />
        </>
      )}
      {rest.length ? (
        <details className="border-t border-rule">
          <summary className="cursor-pointer py-3 text-small">{fill(t.block.showAll, { n: formatNumber(locale, c.members.length) })}</summary>
          <div className="border-t border-rule">
            <CabinetRows locale={locale} c={c} members={rest} />
          </div>
        </details>
      ) : null}
      <AlsoListed locale={locale} c={c} />
      {c.chairs.length ? (
        <details className="border-t border-rule">
          <summary className="cursor-pointer py-3 text-small">{fill(t.block.chairs, { n: formatNumber(locale, c.chairs.length) })}</summary>
          <div className="border-t border-rule">
            <ChairRows locale={locale} councilId={councilId} chairs={c.chairs} />
          </div>
        </details>
      ) : null}
      <p className="mt-3 measure-62 text-meta text-ink-2">
        {missing ? `${missing} ` : ""}
        {c.readOn ? fill(t.block.source, { date: formatDate(locale, c.readOn) }) : ""}
        {c.byCommittees ? (
          <>
            {" "}
            <a href={c.byCommittees.source} rel="noopener">
              {t.committees.source}
            </a>
          </>
        ) : null}
      </p>
    </Section>
  );
}

/** Cabinet members across Wales whose portfolio is named for a topic, with the council each belongs to. */
export function topicLeads(all: CouncilCabinet[], topic: string): Array<{ councilId: string; m: CabinetMember }> {
  return all.flatMap((c) => c.members.filter((m) => m.topics.includes(topic)).map((m) => ({ councilId: c.councilId, m })));
}

/** "Who leads on this" on a topic page: the first few lead members, and a link to them all. Nothing when no portfolio is named for the topic. */
export async function TopicLeadsBlock({ locale, topic }: { locale: Locale; topic: string }) {
  const t = cabinetMessages[locale];
  const leads = topicLeads(await allCabinets(), topic).sort((a, b) => sortName(locale, a.councilId).localeCompare(sortName(locale, b.councilId), locale));
  if (!leads.length) return null;
  return (
    <Section id="leads" title={t.topicBlock.title} className="border-t border-rule">
      <p className="-mt-1 mb-2 text-meta text-ink-2">{t.topicBlock.lede}</p>
      <ul className="rows text-small">
        {leads.slice(0, 4).map(({ councilId, m }) => (
          <li key={`${councilId}-${m.councillorId}`} className="py-2.5">
            <span className="text-ink-2">{sortName(locale, councilId)}</span>
            <span className="block">
              <Link href={href(locale, `/${councilId}/councillors/${m.councillorId}`)}>{m.name}</Link>
            </span>
            <span className="block text-meta text-ink-2" lang={locale === "cy" ? "en" : undefined}>
              {m.posts.join("; ")}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-small">
        <Link href={`${href(locale, "/cabinets")}?topic=${topic}`}>{fill(t.topicBlock.showAll, { n: formatNumber(locale, leads.length) })}</Link>
      </p>
    </Section>
  );
}

/** A council's short name in the page's language, for sorting and labels. */
export function sortName(locale: Locale, councilId: string): string {
  const c = councilConfig(councilId);
  return c ? councilShort(locale, c) : councilId;
}
