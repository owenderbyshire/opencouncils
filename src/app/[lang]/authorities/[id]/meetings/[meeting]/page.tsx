import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, Section } from "@/components/page-header";
import { PrintedText } from "@/components/printed-text";
import { authorityMeeting, type AuthorityMeetingDetail } from "@/data/authorities";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatTime } from "@/i18n/format";
import { authorityMessages } from "@/i18n/messages/authorities";
import { getLocale } from "@/i18n/server";
import { inTwo, opening, tidyMinute, tidyTitle } from "@/lib/agenda";
import { decidedOn, decidedSomething, lineOutcome } from "@/lib/meeting-record";
import { excerpt, pageMetadata } from "@/lib/metadata";
import { meetingTitle } from "@/lib/page-titles";
import { isId } from "@/lib/route";
import { authoritySource, type Authority } from "@data/curated/authorities";

// Sent whole, and with no generateStaticParams, as a council's meeting is (AGENTS.md, Conventions).
export const instant = false;

type Params = Promise<{ id: string; meeting: string }>;

async function meetingFor(params: Params): Promise<{ authority: Authority; m: AuthorityMeetingDetail }> {
  const { id, meeting } = await params;
  const authority = authoritySource(id)?.authority;
  const m = authority && isId(meeting) ? await authorityMeeting(id, Number(meeting)) : null;
  if (!authority || !m) notFound();
  return { authority, m };
}

export async function generateMetadata({ params }: PageProps<"/[lang]/authorities/[id]/meetings/[meeting]">): Promise<Metadata> {
  const locale = await getLocale();
  const { authority, m } = await meetingFor(params);
  const words = { committee: m.committee, name: authority.name, date: formatDate(locale, m.date) };
  return pageMetadata({
    locale,
    path: `/authorities/${m.source}/meetings/${m.id}`,
    title: meetingTitle(locale, authority.short, m.committee, m.date),
    description: excerpt(m.summary?.overviewEn || authorityMessages[locale].meetingDescription.replace(/\{(\w+)\}/g, (_, k: keyof typeof words) => words[k])),
  });
}

export default async function AuthorityMeetingPage({ params }: PageProps<"/[lang]/authorities/[id]/meetings/[meeting]">) {
  const locale = await getLocale();
  const t = authorityMessages[locale];
  const { authority, m } = await meetingFor(params);
  const recorded = m.items.filter(decidedOn);
  // The authority's own words stand where no summary of its minutes does.
  const listed = !m.cancelled && recorded.length > 0 && (!m.summary || m.summary.mode === "preview");
  return (
    <div className="container-page">
      <PageHeader
        kicker={
          <>
            <Link href={href(locale, `/authorities/${authority.id}`)}>{authority.name}</Link>
            {", "}
            <time dateTime={m.date}>{formatDate(locale, m.date, "weekday")}</time>
          </>
        }
        title={m.committee}
      >
        <dl className="grid measure-60 grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-small">
          {m.startTime ? <Fact label={t.time}>{formatTime(locale, m.startTime)}</Fact> : null}
          {m.location ? <Fact label={t.place}>{m.location}</Fact> : null}
          {m.official ? (
            <Fact label={t.source}>
              <a href={m.official}>{t.official}</a>
            </Fact>
          ) : null}
          {m.papers.length ? (
            <Fact label={t.papers}>
              <Papers list={m.papers} />
            </Fact>
          ) : null}
          {m.recordingUrl ? (
            <Fact label={t.recording}>
              <a href={m.recordingUrl} rel="noopener">
                {t.watch}
              </a>
            </Fact>
          ) : null}
        </dl>
        {m.standing ? <p className="mt-4 measure-62 font-semibold">{t.standingNote[m.standing.kind].replace("{day}", m.standing.day ? formatDate(locale, m.standing.day) : "")}</p> : null}
      </PageHeader>

      {listed ? (
        <Section id="decided" title={t.decidedTitle} className="border-t border-rule">
          <p className="measure-62 text-small text-ink-2">{t.recordedNote}</p>
          <ol className="rows mt-4 measure-72">
            {recorded.map((i) => (
              <li key={i.id} className="py-4">
                <h3 className="font-sans text-body font-semibold">
                  <a href={`#item-${i.id}`} className="link-quiet">
                    {tidyTitle(i.title)}
                  </a>
                </h3>
                <Words locale={locale} text={i.decision!} />
              </li>
            ))}
          </ol>
        </Section>
      ) : m.past && !m.cancelled && !m.summary ? (
        <Section id="decided" title={t.decidedTitle} className="border-t border-rule">
          <p className="measure-62 text-ink-2">{m.items.some((i) => i.minutes) ? t.noneFound : t.gapPast}</p>
        </Section>
      ) : null}

      {m.summary && !m.cancelled ? <Summary locale={locale} m={m} /> : null}

      <Section id="agenda" title={t.agendaTitle} className="border-t border-rule">
        {m.items.length ? (
          <ol className="rows">
            {m.items.map((i) => (
              <li key={i.id} id={`item-${i.id}`} className="grid gap-x-6 py-4 sm:grid-cols-[3rem_1fr]">
                <span className="text-small text-ink-2 num">{i.number}</span>
                <div className="min-w-0 measure-72">
                  <h3 className="font-sans text-body font-semibold">{tidyTitle(i.title)}</h3>
                  {i.decision && !(listed && decidedOn(i)) ? <Words locale={locale} text={i.decision} /> : null}
                  {i.minutes ? (
                    <details className="mt-2 text-small">
                      <summary className="cursor-pointer text-ink-2">{t.minute}</summary>
                      <p className="mt-2 whitespace-pre-line">
                        <PrintedText text={i.minutes} />
                      </p>
                    </details>
                  ) : null}
                  {i.documents.length ? (
                    <p className="mt-2 text-small">
                      <span className="text-ink-2">{t.papers}: </span>
                      <Papers list={i.documents} />
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="measure-62 text-ink-2">{t.agendaNone}</p>
        )}
      </Section>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-ink-2">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function Papers({ list }: { list: Array<{ id: number; title: string; url: string }> }) {
  return list.map((d, n) => (
    <span key={d.id}>
      {n ? ", " : ""}
      <a href={d.url} rel="noopener">
        {d.title}
      </a>
    </span>
  ));
}

/** The authority's own words, with the later part of a long text folded away. */
function Words({ locale, text }: { locale: Locale; text: string }) {
  const [start, rest] = inTwo(tidyMinute(text));
  return (
    <>
      <p className="mt-1 whitespace-pre-line text-small">
        <PrintedText text={start} />
      </p>
      {rest ? (
        <details className="mt-2 text-small">
          <summary className="cursor-pointer text-ink-2">{authorityMessages[locale].rest}</summary>
          <p className="mt-2 whitespace-pre-line">
            <PrintedText text={rest} />
          </p>
        </details>
      ) : null}
    </>
  );
}

/** Written by AI, and headed so. What a line can say was decided goes by the same rule as at a council (src/lib/meeting-record.ts). */
function Summary({ locale, m }: { locale: Locale; m: AuthorityMeetingDetail }) {
  const t = authorityMessages[locale];
  const s = m.summary!;
  const preview = s.mode === "preview";
  const decidedAny = decidedSomething(s.items.map((i) => i.decidedEn), m.items.filter((i) => i.decision).map((i) => i.title));
  const title = preview ? (m.past ? t.previewTitlePast : t.previewTitle) : decidedAny ? t.summaryTitle : t.discussedTitle;
  return (
    <Section id="summary" title={title} className="border-t border-rule">
      <p className="prose-read">{s.overviewEn}</p>
      <ol className="mt-6 rows measure-72">
        {s.items.map((line) => {
          const item = m.items.find((i) => i.id === line.agendaItemId);
          const outcome = lineOutcome(line.decidedEn, item);
          return (
            <li key={line.agendaItemId} className="py-5">
              <h3 className="text-h4">{line.headlineEn || (item ? tidyTitle(item.title) : "")}</h3>
              <dl className="mt-2 space-y-2">
                {preview ? null : (
                  <Line label={t.decided}>
                    {outcome === "written" ? line.decidedEn : outcome === "recorded" ? <span className="whitespace-pre-line">{opening(tidyMinute(item!.decision!))}</span> : <span className="text-ink-2">{t.outcome[outcome]}</span>}
                  </Line>
                )}
                {line.proposedEn && (preview || outcome === "notFound" || outcome === "noMinute") ? <Line label={t.proposed}>{line.proposedEn}</Line> : null}
                {line.whyEn ? <Line label={t.why_}>{line.whyEn}</Line> : null}
              </dl>
              <p className="mt-2 text-meta text-ink-2">
                {t.basedOn} <a href={`#item-${line.agendaItemId}`}>{preview || !item?.minutes ? t.agenda : t.minutes}</a>
              </p>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 measure-62 text-meta text-ink-2">{preview ? t.previewNote : t.summaryNote}</p>
    </Section>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-small font-semibold">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
