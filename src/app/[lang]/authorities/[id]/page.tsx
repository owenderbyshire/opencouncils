import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, Section } from "@/components/page-header";
import { authorityMeetings, type ListedMeeting } from "@/data/authorities";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatList, formatNumber, formatTime } from "@/i18n/format";
import { authorityMessages } from "@/i18n/messages/authorities";
import { Rich } from "@/i18n/rich";
import { getLocale } from "@/i18n/server";
import { pageMetadata } from "@/lib/metadata";
import { registerEntry } from "@/lib/register";
import { AUTHORITIES, authorityById, authoritySource, siteOf, type Authority } from "@data/curated/authorities";
import combined from "@data/curated/combined-authorities.json";

/** Meetings to come that stand open. The rest are one click away: London lists about 80. */
const SOON = 12;

export const generateStaticParams = () => AUTHORITIES.filter((a) => a.sources.length).map((a) => ({ id: a.id }));

/** One we read, or the 404 page. The rest are on /authorities, which says why. */
async function authorityFrom(params: Promise<{ id: string }>): Promise<Authority> {
  const a = authorityById((await params).id);
  if (!a?.sources.length) notFound();
  return a;
}

export async function generateMetadata({ params }: PageProps<"/[lang]/authorities/[id]">): Promise<Metadata> {
  const locale = await getLocale();
  const a = await authorityFrom(params);
  return pageMetadata({ locale, path: `/authorities/${a.id}`, title: a.name, description: authorityMessages[locale].authorityDescription.replace("{name}", a.name) });
}

export default async function AuthorityPage({ params }: PageProps<"/[lang]/authorities/[id]">) {
  const locale = await getLocale();
  const t = authorityMessages[locale];
  const a = await authorityFrom(params);
  const { upcoming, recent, earlier } = await authorityMeetings(a.id);
  const members = combined.authorities.find((c) => c.name === a.name)?.councils.map((id) => registerEntry(id)?.short ?? id) ?? [];
  const several = a.sources.length > 1;
  const sites = a.sources.map((s) => ({ label: s.label, url: siteOf(s) })).filter((s) => s.url);
  return (
    <div className="container-page">
      <PageHeader kicker={<Link href={href(locale, "/authorities")}>{t.back}</Link>} title={a.name} lede={a.id === "greater-london" ? t.londonLede : t.authorityLede}>
        <div className="measure-62 space-y-2 text-small">
          {members.length ? <p className="text-ink-2">{t.members.replace("{councils}", formatList(locale, members.sort((x, y) => x.localeCompare(y))))}</p> : null}
          {sites.map((s) => (
            <p key={s.url}>
              <a href={s.url!}>{s.label ? `${t.ownSite}: ${s.label}` : t.ownSite}</a>
            </p>
          ))}
          {a.sources.some((s) => s.saidNo) ? <p>{t.saidNo.replace("{date}", formatDate(locale, a.sources.find((s) => s.saidNo)!.saidNo!))}</p> : null}
          {a.sources.some((s) => s.minutesAsDocuments) ? <p>{t.noMinutesText}</p> : null}
        </div>
      </PageHeader>
      <Section id="upcoming" title={t.upcomingTitle} className="border-t border-rule">
        {upcoming.length ? <Meetings locale={locale} list={upcoming.slice(0, SOON)} several={several} /> : <p className="text-ink-2">{t.upcomingNone}</p>}
        {upcoming.length > SOON ? (
          <details className="mt-4">
            <summary className="cursor-pointer text-small text-ink-2">{t.more.replace("{n}", formatNumber(locale, upcoming.length - SOON))}</summary>
            <Meetings locale={locale} list={upcoming.slice(SOON)} several={several} />
          </details>
        ) : null}
      </Section>
      <Section id="recent" title={t.recentTitle} className="border-t border-rule">
        {recent.length ? <Meetings locale={locale} list={recent} several={several} /> : <p className="text-ink-2">{t.recentNone}</p>}
        {earlier ? (
          <p className="mt-4 text-small text-ink-2">
            <Rich text={t.earlier} values={{ n: formatNumber(locale, earlier) }} links={{ data: href(locale, "/data") }} />
          </p>
        ) : null}
      </Section>
    </div>
  );
}

/** `several`: the authority has more than one set of meetings, so each row says which it is from. */
function Meetings({ locale, list, several }: { locale: Locale; list: ListedMeeting[]; several: boolean }) {
  const t = authorityMessages[locale];
  return (
    <ul className="rows measure-72">
      {list.map((m) => {
        const s = m.standing;
        const notes = [
          several ? authoritySource(m.source)?.source.label : null,
          s ? t.standing[s.kind].replace("{day}", s.day ? formatDate(locale, s.day) : "") : null,
          m.decisions ? (m.decisions === 1 ? t.hasDecisions.one : t.hasDecisions.other.replace("{n}", formatNumber(locale, m.decisions))) : null,
          m.summarised ? t.hasSummary : null,
        ].filter(Boolean);
        return (
          <li key={`${m.source}/${m.id}`} className="grid gap-x-6 py-3 sm:grid-cols-[11rem_1fr]">
            <span className="text-small text-ink-2">
              <time dateTime={m.date}>{formatDate(locale, m.date)}</time>
              {m.startTime ? `, ${formatTime(locale, m.startTime)}` : ""}
            </span>
            <div>
              <Link href={href(locale, `/authorities/${m.source}/meetings/${m.id}`)}>{m.committee}</Link>
              {notes.length ? <p className="text-small text-ink-2">{notes.join(". ")}</p> : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
