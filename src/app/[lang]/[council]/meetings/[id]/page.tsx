import type { Metadata } from "next";
import { committeeName } from "@/lib/committees";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHeader, Section } from "@/components/page-header";
import { BlockSkeleton } from "@/components/skeleton";
import { getMeeting, papersOf, type MeetingDetail } from "@/data/council";
import { absUrl, href, type Locale } from "@/i18n/config";
import { Rich } from "@/i18n/rich";
import { summaryMismatches } from "@/lib/summary";
import { formatDate, formatNumber } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { councilMessages } from "@/i18n/messages/council";
import { pickText } from "@/i18n/pick";
import { getLocale } from "@/i18n/server";
import { councilName, liveCouncil, type CouncilConfig } from "@/lib/councils";
import { excerpt, pageMetadata } from "@/lib/metadata";
import { decidedGap, declarationsPart, papersUnread } from "@/lib/meeting-record";
import { meetingUrl } from "@/lib/official-urls";
import { issuesForMeeting } from "@/data/issues";
import { SHOW_ISSUES } from "@/lib/features";
import { issueMessages } from "@/i18n/messages/issues";
import { FollowLinks } from "@/components/follow-links";
import { TakePart } from "@/components/take-part";
import { engageMessages } from "@/i18n/messages/engage";
import { partyColour, partyName } from "@/lib/parties";
import { tidyMinute, tidyTitle } from "@/lib/agenda";
import { councilFrom, idFrom, isId } from "@/lib/route";
import { SharePicture } from "@/components/share-picture";
import { shareMessages } from "@/i18n/messages/share";
import { meetingLines } from "@/lib/meeting-picture";

type Params = Promise<{ council: string; id: string }>;

// No generateStaticParams: with it, every meeting page anyone opens is saved as its own copy, and Vercel
// bills each save (AGENTS.md, Conventions). tests/page-copies.test.ts holds this line.

export async function generateMetadata({ params }: PageProps<"/[lang]/[council]/meetings/[id]">): Promise<Metadata> {
  const locale = await getLocale();
  const { council, id } = await params;
  const c = liveCouncil(council);
  const m = c && isId(id) ? await getMeeting(c.id, Number(id)) : null;
  if (!c || !m) notFound();
  const name = committeeName(locale, m.committeeEn, m.committeeCy).text;
  const overview = pickText(locale, m.summary?.overviewEn, m.summary?.overviewCy).text;
  return pageMetadata({
    locale,
    path: `/${c.id}/meetings/${m.id}`,
    title: `${name}, ${formatDate(locale, m.date)}`,
    description: excerpt(overview || `${name}, ${councilName(locale, c)}, ${formatDate(locale, m.date)}`),
    shareImage: true,
  });
}

async function meetingFor(params: Params): Promise<{ c: CouncilConfig; m: MeetingDetail }> {
  const c = await councilFrom(params);
  const m = await getMeeting(c.id, idFrom((await params).id));
  if (!m) notFound();
  return { c, m };
}

export default async function MeetingPage({ params }: PageProps<"/[lang]/[council]/meetings/[id]">) {
  const locale = await getLocale();
  return (
    <div className="container-page">
      <Suspense fallback={<BlockSkeleton lines={12} label={common[locale].words.loading} />}>
        <Meeting locale={locale} params={params} />
      </Suspense>
    </div>
  );
}

async function Meeting({ locale, params }: { locale: Locale; params: Params }) {
  const { c, m } = await meetingFor(params);
  const held = await papersOf(c.id);
  const t = councilMessages[locale];
  const name = committeeName(locale, m.committeeEn, m.committeeCy);
  const official = m.sourceUrl ?? meetingUrl(c, m.id, locale);
  const links = { official: official ?? "" };
  const ahead = m.status === "upcoming";
  const unread = papersUnread(m, held);
  // Held, and its papers readable: the page says what was decided and who came, or that we don't know.
  const record = !m.cancelled && !ahead && !unread;
  const gap = decidedGap(m, held);
  const declarations = declarationsPart(m);
  return (
    <>
      <PageHeader
        kicker={<time dateTime={m.date}>{formatDate(locale, m.date, "weekday")}</time>}
        title={<span lang={name.lang}>{name.text}</span>}
      >
        <dl className="grid measure-60 grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-small">
          {m.startTime ? (
            <>
              <dt className="text-ink-2">{t.meeting.time}</dt>
              <dd className="num">{m.startTime}</dd>
            </>
          ) : null}
          {m.location ? (
            <>
              <dt className="text-ink-2">{t.meeting.location}</dt>
              <dd>{m.location}</dd>
            </>
          ) : null}
          <dt className="text-ink-2">{common[locale].words.source}</dt>
          <dd>{official ? <a href={official}>{t.meeting.officialPage}</a> : null}</dd>
          {m.papers.length ? (
            <>
              <dt className="text-ink-2">{t.meeting.papers}</dt>
              <dd>
                {m.papers.map((d, i) => (
                  <span key={d.id}>
                    {i ? ", " : ""}
                    <a href={d.url} lang={locale === "cy" ? "en" : undefined}>
                      {d.title}
                    </a>
                  </span>
                ))}
              </dd>
            </>
          ) : null}
          {m.recordingUrl ? (
            <>
              <dt className="text-ink-2">{t.meeting.recording}</dt>
              <dd>
                <a href={m.recordingUrl} rel="noopener">
                  {t.meeting.watch}
                </a>
              </dd>
            </>
          ) : null}
        </dl>
        {m.cancelled ? <p className="mt-4 font-semibold">{m.removed ? t.meeting.removedNote : t.meeting.cancelledNote}</p> : null}
      </PageHeader>

      {m.summary ? (
        <Section id="summary" title={summaryTitle(locale, m)} className="border-t border-rule">
          <Summary locale={locale} m={m} />
          {m.summary.mode === "preview" ? (
            <p className="mt-4 measure-62 text-meta text-ink-2">
              {t.meeting.previewNote} {gap === "awaited" ? t.meeting.previewNext : <Rich text={t.meeting.gaps[gap]} links={links} />}
            </p>
          ) : null}
          <Picture locale={locale} c={c} m={m} name={name.text} />
        </Section>
      ) : record ? (
        <Section id="summary" title={t.meeting.decidedTitle} className="border-t border-rule">
          {m.items.some((i) => i.decision) ? (
            <Recorded locale={locale} m={m} />
          ) : (
            <p className="measure-62 text-ink-2">
              <Rich text={t.meeting.gaps[gap]} links={links} />
            </p>
          )}
          <Picture locale={locale} c={c} m={m} name={name.text} />
        </Section>
      ) : null}

      {unread && !m.cancelled ? (
        <Section id="agenda" title={t.meeting.unreadTitle} className="border-t border-rule">
          <p className="measure-62 text-ink-2">
            <Rich text={t.meeting.unread} links={links} />
          </p>
        </Section>
      ) : null}
      {m.items.length || (!unread && !m.cancelled) ? (
        <Section id="agenda" title={t.meeting.agendaTitle} className="border-t border-rule">
          {m.items.length ? (
            <Agenda locale={locale} m={m} issues={SHOW_ISSUES ? new Map((await issuesForMeeting(c.id, m.id)).map((x) => [x.agendaItemId, x])) : new Map()} />
          ) : (
            <p className="measure-62 text-ink-2">
              <Rich text={ahead ? t.meeting.agendaAhead : t.meeting.agendaNone} links={links} />
            </p>
          )}
          {ahead && !m.cancelled && !m.summary && held.minutes ? <p className="mt-4 measure-62 text-small text-ink-2">{t.meeting.summaryAhead}</p> : null}
        </Section>
      ) : null}

      {m.cancelled ? null : (
        <Section id="take-part" title={engageMessages[locale].title} className="border-t border-rule">
          <TakePart locale={locale} m={m} official={official} />
        </Section>
      )}

      {declarations ? (
        <Section id="declarations" title={t.meeting.declarationsTitle} className="border-t border-rule">
          <p className="-mt-1 mb-4 measure-62 text-small text-ink-2">{t.meeting.declarationsLede}</p>
          {declarations === "list" ? (
            <Declarations locale={locale} c={c} m={m} />
          ) : (
            <p className="measure-62 text-ink-2">
              {
                {
                  none: t.meeting.declarationsNone,
                  noEntry: t.meeting.declarationsNoEntry,
                  unsummarised: t.meeting.declarationsUnsummarised,
                }[declarations]
              }
            </p>
          )}
        </Section>
      ) : null}

      {m.attendance.length ? (
        <Section id="attendance" title={t.meeting.attendanceTitle} className="border-t border-rule">
          <Attendance locale={locale} c={c} m={m} />
          <p className="mt-3 measure-62 text-small text-ink-2">{t.meeting.attendanceScope}</p>
        </Section>
      ) : record ? (
        <Section id="attendance" title={t.meeting.attendanceTitle} className="border-t border-rule">
          <p className="text-ink-2">{t.meeting.attendanceNone}</p>
        </Section>
      ) : null}

      <Section id="follow" title={engageMessages[locale].followTitle} className="border-t border-rule">
        <FollowLinks locale={locale} ics={`/feeds/${c.id}-committee-${m.committeeId}.ics`} />
      </Section>
    </>
  );
}

/** What the AI summary is of: what was decided, or what the reports propose, in the past once the meeting has been held. */
function summaryTitle(locale: Locale, m: MeetingDetail): string {
  const t = councilMessages[locale].meeting;
  if (m.summary?.mode !== "preview") return t.summaryTitle;
  return m.status === "upcoming" ? t.previewTitle : t.previewTitlePast;
}

/** The picture of what was decided, to share. Nothing is offered until something has been. */
function Picture({ locale, c, m, name }: { locale: Locale; c: CouncilConfig; m: MeetingDetail; name: string }) {
  if (!meetingLines(locale, m)) return null;
  const sh = shareMessages[locale];
  return (
    <SharePicture
      picture={href(locale, `/${c.id}/meetings/${m.id}/picture`)}
      url={absUrl(locale, `/${c.id}/meetings/${m.id}`)}
      title={`${name}, ${councilName(locale, c)}, ${formatDate(locale, m.date)}`}
      fileName={`opencouncils-${c.id}-${m.id}.png`}
      alt={sh.meetingPictureAlt.replace("{committee}", name).replace("{council}", councilName(locale, c)).replace("{date}", formatDate(locale, m.date))}
      labels={{ heading: sh.meetingPicture, share: sh.sharePicture, download: sh.downloadPicture, copy: sh.copy, copied: sh.copied }}
      className="mt-8"
    />
  );
}

/** No summary, but the minutes record decisions: show them as written. */
function Recorded({ locale, m }: { locale: Locale; m: MeetingDetail }) {
  const t = councilMessages[locale].meeting;
  return (
    <>
      <p className="measure-62 text-small text-ink-2">{t.recordedNote}</p>
      <ol className="rows mt-4 measure-72">
        {m.items
          .filter((i) => i.decision)
          .map((i) => (
            <li key={i.id} className="py-4">
              <h3 className="font-sans text-body font-semibold" lang={locale === "cy" ? "en" : undefined}>
                <a href={`#item-${i.id}`} className="link-quiet">
                  {tidyTitle(i.title)}
                </a>
              </h3>
              <p className="mt-1 whitespace-pre-line text-small" lang={locale === "cy" ? "en" : undefined}>
                {tidyMinute(i.decision!)}
              </p>
            </li>
          ))}
      </ol>
    </>
  );
}

function Summary({ locale, m }: { locale: Locale; m: MeetingDetail }) {
  const t = councilMessages[locale].meeting;
  const s = m.summary!;
  const preview = s.mode === "preview";
  const overview = pickText(locale, s.overviewEn, s.overviewCy);
  const docs = new Map(m.items.flatMap((i) => i.documents).map((d) => [d.id, d]));
  // Summaries written before English and Welsh were checked together can be shorter in one language.
  const shorter = summaryMismatches(s).some((x) => (locale === "cy" ? x.cy < x.en : x.en < x.cy));
  return (
    <>
      <p className="prose-read" lang={overview.lang}>
        {overview.text}
      </p>
      {shorter ? (
        <p className="mt-3 measure-62 border-l-2 border-rule-strong pl-3 text-small">
          <Rich text={t.partLost} links={{ other: absUrl(locale === "cy" ? "en" : "cy", `/${m.councilId}/meetings/${m.id}`) }} />
        </p>
      ) : null}

      <ol className="mt-6 rows measure-72">
        {s.items.map((it) => {
          // The grounding check can remove a whole headline; the agenda title stands in, so no heading is left empty.
          const title = m.items.find((i) => i.id === it.agendaItemId)?.title;
          const written = pickText(locale, it.headlineEn, it.headlineCy);
          const headline = written.text || !title ? written : { text: tidyTitle(title), lang: locale === "cy" ? ("en" as const) : undefined };
          const decided = pickText(locale, it.decidedEn, it.decidedCy);
          const proposed = pickText(locale, it.proposedEn, it.proposedCy);
          const why = pickText(locale, it.whyEn, it.whyCy);
          const sources = it.sources.map((id) => docs.get(id)).filter((d) => d !== undefined);
          return (
            <li key={it.agendaItemId} className="py-5">
              <h3 className="text-h4" lang={headline.lang}>
                {headline.text}
              </h3>
              <dl className="mt-2 space-y-2">
                {preview ? (
                  proposed.text ? (
                    <div>
                      <dt className="text-small font-semibold">{t.proposed}</dt>
                      <dd lang={proposed.lang}>{proposed.text}</dd>
                    </div>
                  ) : null
                ) : (
                  <div>
                    <dt className="text-small font-semibold">{t.decided}</dt>
                    <dd lang={decided.lang}>{decided.text || <span className="text-ink-2">{t.noDecision}</span>}</dd>
                  </div>
                )}
                {why.text ? (
                  <div>
                    <dt className="text-small font-semibold">{t.why}</dt>
                    <dd lang={why.lang}>{why.text}</dd>
                  </div>
                ) : null}
              </dl>
              <p className="mt-2 text-meta text-ink-2">
                {t.basedOn}{" "}
                <a href={`#item-${it.agendaItemId}`}>{preview ? t.agendaOnly : t.minutesOnly}</a>
                {sources.map((d) => (
                  <span key={d.id}>
                    {", "}
                    <a href={d.url} rel="noopener" lang={locale === "cy" ? "en" : undefined}>
                      {d.title}
                    </a>
                  </span>
                ))}
              </p>
            </li>
          );
        })}
      </ol>
      {preview ? null : <p className="mt-4 measure-62 text-meta text-ink-2">{t.summaryNote}</p>}
    </>
  );
}

function Agenda({ locale, m, issues }: { locale: Locale; m: MeetingDetail; issues: Map<number, { issueId: number; steps: number }> }) {
  const t = councilMessages[locale].meeting;
  const it = issueMessages[locale];
  return (
    <ol className="rows">
      {m.items.map((i) => (
        <li key={i.id} id={`item-${i.id}`} className="grid gap-x-6 py-4 sm:grid-cols-[3rem_1fr]">
          <span className="text-small text-ink-2 num">{i.number}</span>
          <div className="min-w-0 measure-72">
            {/* Agenda titles and minutes are published in English only by most councils. */}
            <h3 className="font-sans text-body font-semibold" lang={locale === "cy" ? "en" : undefined}>
              {tidyTitle(i.title)}
            </h3>
            {i.decision ? (
              <div className="mt-2">
                <p className="text-small font-semibold">{t.recordedDecision}</p>
                <p className="whitespace-pre-line text-small" lang={locale === "cy" ? "en" : undefined}>
                  {i.decision}
                </p>
              </div>
            ) : null}
            {i.minutes ? (
              <details className="mt-2 text-small">
                <summary className="cursor-pointer text-ink-2">{t.minuteLabel}</summary>
                <p className="mt-2 whitespace-pre-line" lang={locale === "cy" ? "en" : undefined}>
                  {i.minutes}
                </p>
              </details>
            ) : null}
            {issues.get(i.id) ? (
              <p className="mt-2 text-small">
                <Link href={href(locale, `/${m.councilId}/issues/${issues.get(i.id)!.issueId}`)}>
                  {it.partOf.replace("{n}", formatNumber(locale, issues.get(i.id)!.steps))}
                </Link>
              </p>
            ) : null}
            {i.documents.length ? (
              <div className="mt-2 text-small">
                <span className="text-ink-2">{t.papers}: </span>
                {i.documents.map((d, n) => (
                  <span key={d.id}>
                    {n ? ", " : ""}
                    <a href={d.url} rel="noopener" lang={locale === "cy" ? "en" : undefined}>
                      {d.title}
                    </a>
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

function Declarations({ locale, c, m }: { locale: Locale; c: CouncilConfig; m: MeetingDetail }) {
  const t = councilMessages[locale];
  return (
    <ul className="rows measure-72">
      {m.declarations.map((d, i) => {
        const nature = pickText(locale, d.natureEn, d.natureCy);
        return (
          <li key={i} className="py-3">
            <p>
              <span className="font-semibold">
                {d.councillorId ? <Link href={href(locale, `/${c.id}/councillors/${d.councillorId}`)}>{d.name}</Link> : d.name}
              </span>
              {": "}
              {t.declarationKinds[d.kind as keyof typeof t.declarationKinds] ?? t.declarationKinds.other}
              {d.item && d.agendaItemId ? (
                <>
                  {" "}
                  <a href={`#item-${d.agendaItemId}`}>
                    {t.meeting.declarationOn.split("{item}")[0]}
                    {/* Agenda titles are English only: mark them on Welsh pages. */}
                    <span lang={locale === "cy" ? "en" : undefined}>{d.item}</span>
                    {t.meeting.declarationOn.split("{item}")[1]}
                  </a>
                </>
              ) : null}
            </p>
            {nature.text ? (
              <p className="text-small text-ink-2" lang={nature.lang}>
                {nature.text}
              </p>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function Attendance({ locale, c, m }: { locale: Locale; c: CouncilConfig; m: MeetingDetail }) {
  const t = councilMessages[locale];
  return (
    <ul className="grid gap-x-10 gap-y-2 text-small sm:grid-cols-2 lg:grid-cols-3">
      {m.attendance.map((a) => (
        <li key={a.councillorId} className="flex items-start gap-2">
          <span
            aria-hidden="true"
            className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ background: partyColour(a.partyId, a.partyLabel) }}
          />
          <span>
            <Link href={href(locale, `/${c.id}/councillors/${a.councillorId}`)}>{a.name}</Link>
            {a.role && !/^member$/i.test(a.role) ? `, ${a.role}` : ""}
            <span className="block text-ink-2">{partyName(locale, a.partyId, a.partyLabel)}</span>
            {a.status === "other" && a.statusRaw ? (
              <span className="block" lang={locale === "cy" ? "en" : undefined}>
                {a.statusRaw}
              </span>
            ) : (
              <span className="block">{t.attendance[a.status]}</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
