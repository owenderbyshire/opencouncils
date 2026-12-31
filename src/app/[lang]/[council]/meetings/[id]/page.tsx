import type { Metadata } from "next";
import { committeeName } from "@/lib/committees";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, Section } from "@/components/page-header";
import { PrintedText } from "@/components/printed-text";
import { getMeeting, papersOf, type MeetingDetail } from "@/data/council";
import { absUrl, href, type Locale } from "@/i18n/config";
import { Rich } from "@/i18n/rich";
import { summaryMismatches } from "@/lib/summary";
import { formatDate, formatNumber, formatTime } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { councilMessages } from "@/i18n/messages/council";
import { pickText } from "@/i18n/pick";
import { getLocale } from "@/i18n/server";
import { councilName, councilShort, liveCouncil, saidNo, type CouncilConfig } from "@/lib/councils";
import { excerpt, pageMetadata } from "@/lib/metadata";
import { shownKind } from "@/lib/main-committees";
import { decidedGap, decidedOn, decidedSomething, declarationsPart, emptyMeeting, lineOutcome, papersUnread, type DecidedGap } from "@/lib/meeting-record";
import { meetingTitle, onTheAgenda } from "@/lib/page-titles";
import { meetingUrl } from "@/lib/official-urls";
import { issuesForMeeting } from "@/data/issues";
import { SHOW_ISSUES } from "@/lib/features";
import { issueMessages } from "@/i18n/messages/issues";
import { FollowLinks } from "@/components/follow-links";
import { TakePart } from "@/components/take-part";
import { engageMessages } from "@/i18n/messages/engage";
import { partyColour, partyName } from "@/lib/parties";
import { inTwo, opening, tidyMinute, tidyTitle } from "@/lib/agenda";
import { councilFrom, idFrom, isId } from "@/lib/route";
import { MeetingStandingNote } from "@/components/meeting-standing";
import { SharePicture } from "@/components/share-picture";
import { shareMessages } from "@/i18n/messages/share";
import { meetingLines } from "@/lib/meeting-picture";

type Params = Promise<{ council: string; id: string }>;

// Sent whole, with no part of it left to come later (AGENTS.md, Conventions). tests/whole-pages.test.ts holds this line.
export const instant = false;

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
  // Decisions the council has published come before what the reports proposed, and that before the agenda.
  const decided = meetingLines(locale, m);
  const recorded = decided?.from === "recorded" ? councilMessages[locale].meeting.decidedOn.replace("{items}", decided.lines.map((l) => l.text).join("; ")) : null;
  const business = m.cancelled || shownKind(c.id, m.kind, m.committeeEn) === "papers" ? null : onTheAgenda(locale, m.items.map((i) => i.title));
  return pageMetadata({
    locale,
    path: `/${c.id}/meetings/${m.id}`,
    title: meetingTitle(locale, councilShort(locale, c), name, m.date),
    description: excerpt(recorded || overview || business || `${name}, ${councilName(locale, c)}, ${formatDate(locale, m.date)}`),
    shareImage: true,
    noindex: emptyMeeting(m),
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
      <Meeting locale={locale} params={params} />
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
  // A notice, a list, the constitution or one person's decision: filed among the meetings, though no committee meets for it.
  const outside = shownKind(c.id, m.kind, m.committeeEn) === "papers";
  // No summary of what was decided, or not yet, but the decisions themselves.
  const decided = !m.cancelled && m.items.some(decidedOn) && (!m.summary || m.summary.mode === "preview");
  // A council can publish a morning meeting's decisions the same day.
  const ahead = m.status === "upcoming" && !decided;
  const unread = papersUnread(m, held);
  // Held, and its papers readable: the page says what was decided and who came, or that we don't know.
  const record = !m.cancelled && !ahead && !unread && !outside;
  // Whether its papers can still reach us. They can't once the council has said no to our reading them.
  const more = !saidNo(c.id);
  const gap = decidedGap(m, held, more);
  const declarations = declarationsPart(m);
  const written = m.summary && m.summary.mode !== "preview" ? m.summary.items.map((i) => i.decidedEn) : [];
  const anyDecided = decidedSomething(written, m.items.filter((i) => i.decision).map((i) => i.title));
  // What can be done about a decision, once there is one. Nothing can be attended before it.
  const actOn = !outside || (!ahead && anyDecided);
  return (
    <>
      <PageHeader
        kicker={<time dateTime={m.date}>{formatDate(locale, m.date, "weekday")}</time>}
        title={<span lang={name.lang}>{name.text}</span>}
        lede={outside ? t.meeting.outside.lede : undefined}
      >
        <dl className="grid measure-60 grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-small">
          {m.startTime && !outside ? (
            <>
              <dt className="text-ink-2">{t.meeting.time}</dt>
              <dd className="num">{formatTime(locale, m.startTime)}</dd>
            </>
          ) : null}
          {m.location && !outside ? (
            <>
              <dt className="text-ink-2">{t.meeting.location}</dt>
              <dd>{m.location}</dd>
            </>
          ) : null}
          <dt className="text-ink-2">{common[locale].words.source}</dt>
          <dd>{official ? <a href={official}>{outside ? t.meeting.outside.officialPage : t.meeting.officialPage}</a> : null}</dd>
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
        {m.removed ? <p className="mt-4 measure-62 font-semibold">{t.meeting.removedNote}</p> : <MeetingStandingNote locale={locale} row={m} movedTo={m.movedTo} />}
      </PageHeader>

      {decided ? (
        <Section id="decided" title={t.meeting.decidedTitle} className="border-t border-rule">
          <Recorded locale={locale} m={m} gap={outside ? null : gap} links={links} />
          <Picture locale={locale} c={c} m={m} name={name.text} />
        </Section>
      ) : record && !m.summary ? (
        <Section id="decided" title={t.meeting.decidedTitle} className="border-t border-rule">
          <p className="measure-62 text-ink-2">
            <Rich text={t.meeting.gaps[gap]} links={links} />
          </p>
        </Section>
      ) : null}
      {m.summary ? (
        <Section id="summary" title={summaryTitle(locale, m, { ahead, anyDecided, outside })} className="border-t border-rule">
          {/* Many previews say that no decisions are recorded, so with some just above, what it was written from comes first. */}
          {decided ? <p className="mb-4 measure-62 text-small text-ink-2">{t.meeting.previewBeside}</p> : null}
          <Summary locale={locale} m={m} outside={outside} />
          {decided ? null : m.summary.mode === "preview" ? (
            <p className="mt-4 measure-62 text-meta text-ink-2">
              {outside ? (
                t.meeting.outside.previewNote
              ) : (
                <>
                  {t.meeting.previewNote} {gap === "awaited" ? t.meeting.previewNext : ahead && !more ? null : <Rich text={t.meeting.gaps[gap]} links={links} />}
                </>
              )}
            </p>
          ) : (
            <Picture locale={locale} c={c} m={m} name={name.text} />
          )}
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
        <Section id="agenda" title={outside ? t.meeting.outside.contents : t.meeting.agendaTitle} className="border-t border-rule">
          {m.items.length ? (
            <Agenda locale={locale} m={m} listed={decided} issues={SHOW_ISSUES ? new Map((await issuesForMeeting(c.id, m.id)).map((x) => [x.agendaItemId, x])) : new Map()} />
          ) : (
            <p className="measure-62 text-ink-2">
              <Rich text={outside ? t.meeting.outside.none : ahead && more ? t.meeting.agendaAhead : t.meeting.agendaNone} links={links} />
            </p>
          )}
          {ahead && more && !outside && !m.cancelled && !m.summary && held.minutes ? <p className="mt-4 measure-62 text-small text-ink-2">{t.meeting.summaryAhead}</p> : null}
        </Section>
      ) : null}

      {m.cancelled || !actOn ? null : (
        <Section id="take-part" title={engageMessages[locale].title} className="border-t border-rule">
          <TakePart locale={locale} m={m} official={official} outside={outside} />
        </Section>
      )}

      {declarations && (!outside || declarations === "list") ? (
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

      {m.attendance.length && (!outside || m.attendance.some((a) => a.status === "present")) ? (
        <Section id="attendance" title={t.meeting.attendanceTitle} className="border-t border-rule">
          <Attendance locale={locale} c={c} m={m} />
          <p className="mt-3 measure-62 text-small text-ink-2">{t.meeting.attendanceScope}</p>
        </Section>
      ) : record ? (
        <Section id="attendance" title={t.meeting.attendanceTitle} className="border-t border-rule">
          <p className="text-ink-2">{t.meeting.attendanceNone}</p>
        </Section>
      ) : null}

      {outside || !more ? null : (
        <Section id="follow" title={engageMessages[locale].followTitle} className="border-t border-rule">
          <FollowLinks locale={locale} ics={`/feeds/${c.id}-committee-${m.committeeId}.ics`} />
        </Section>
      )}
    </>
  );
}

/**
 * What the AI summary is of: what was decided, or what was discussed where nothing was. Before the minutes it is what
 * the reports propose, in the past once the meeting has been held.
 */
function summaryTitle(locale: Locale, m: MeetingDetail, is: { ahead: boolean; anyDecided: boolean; outside: boolean }): string {
  const t = councilMessages[locale].meeting;
  if (m.summary?.mode === "preview") return is.ahead ? t.previewTitle : t.previewTitlePast;
  if (is.anyDecided) return t.summaryTitle;
  return is.outside ? t.outside.summaryTitle : t.discussedTitle;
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

/** The council's own words. They are published in English only by most councils, and a very long text keeps its later part folded away. */
function Words({ locale, text }: { locale: Locale; text: string }) {
  const lang = locale === "cy" ? "en" : undefined;
  const [start, rest] = inTwo(tidyMinute(text));
  return (
    <>
      <p className="mt-1 whitespace-pre-line text-small" lang={lang}>
        <PrintedText text={start} />
      </p>
      {rest ? (
        <details className="mt-2 text-small">
          <summary className="cursor-pointer text-ink-2">{councilMessages[locale].meeting.restOfDecision}</summary>
          <p className="mt-2 whitespace-pre-line" lang={lang}>
            <PrintedText text={rest} />
          </p>
        </details>
      ) : null}
    </>
  );
}

/**
 * Decisions with no summary of them, as the council wrote them: in its minutes, or published on their own before those.
 * `gap` is why there is no summary, or null for one person's decision, which has no minutes to wait for.
 */
function Recorded({ locale, m, gap, links }: { locale: Locale; m: MeetingDetail; gap: DecidedGap | null; links: { official: string } }) {
  const t = councilMessages[locale].meeting;
  return (
    <>
      <p className="measure-62 text-small text-ink-2">
        {gap === null ? (
          t.publishedNote
        ) : gap === "unsummarised" ? (
          t.recordedNote
        ) : (
          <>
            {t.publishedNote} <Rich text={t.afterDecisions[gap]} links={links} />
          </>
        )}
      </p>
      <ol className="rows mt-4 measure-72">
        {m.items
          .filter(decidedOn)
          .map((i) => (
            <li key={i.id} id={`decision-${i.id}`} className="py-4">
              <h3 className="font-sans text-body font-semibold" lang={locale === "cy" ? "en" : undefined}>
                <a href={`#item-${i.id}`} className="link-quiet">
                  {tidyTitle(i.title)}
                </a>
              </h3>
              <Words locale={locale} text={i.decision!} />
            </li>
          ))}
      </ol>
    </>
  );
}

/** The council's decision where the summary has no words of its own for it: how it starts, and the rest under the agenda. */
function BriefDecision({ locale, id, text }: { locale: Locale; id: number; text: string }) {
  const t = councilMessages[locale].meeting;
  const words = tidyMinute(text);
  const start = opening(words);
  return (
    <>
      <span className="whitespace-pre-line" lang={locale === "cy" ? "en" : undefined}>
        {start}
      </span>
      <span className="mt-1 block text-small text-ink-2">
        {t.ownWords} {start === words ? null : <a href={`#item-${id}`}>{t.decisionBelow}</a>}
      </span>
    </>
  );
}

function Summary({ locale, m, outside }: { locale: Locale; m: MeetingDetail; outside: boolean }) {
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
          const item = m.items.find((i) => i.id === it.agendaItemId);
          // The grounding check can remove a whole headline; the agenda title stands in, so no heading is left empty.
          const written = pickText(locale, it.headlineEn, it.headlineCy);
          const headline = written.text || !item ? written : { text: tidyTitle(item.title), lang: locale === "cy" ? ("en" as const) : undefined };
          const decided = pickText(locale, it.decidedEn, it.decidedCy);
          const proposed = pickText(locale, it.proposedEn, it.proposedCy);
          const why = pickText(locale, it.whyEn, it.whyCy);
          const sources = it.sources.map((id) => docs.get(id)).filter((d) => d !== undefined);
          const outcome = lineOutcome(decided.text, item);
          // With no word of what was decided, what the reports asked for.
          const asked = (preview || outcome === "notFound" || outcome === "noMinute") && proposed.text;
          // With no decision and nothing asked for, the rest is what was said. A written answer has no decision to look for.
          const said = !preview && outcome === "notFound" && !asked;
          const plain = said && outside && why.text;
          return (
            <li key={it.agendaItemId} className="py-5">
              <h3 className="text-h4" lang={headline.lang}>
                {headline.text}
              </h3>
              {plain ? (
                <p className="mt-2" lang={why.lang}>
                  {why.text}
                </p>
              ) : (
                <dl className="mt-2 space-y-2">
                  {preview ? null : (
                    <div>
                      <dt className="text-small font-semibold">{t.decided}</dt>
                      {outcome === "written" ? (
                        <dd lang={decided.lang}>{decided.text}</dd>
                      ) : outcome === "recorded" ? (
                        <dd>
                          <BriefDecision locale={locale} id={it.agendaItemId} text={item!.decision!} />
                        </dd>
                      ) : (
                        <dd className="text-ink-2">{outcome === "noMinute" ? t.noMinute : t.noDecision}</dd>
                      )}
                    </div>
                  )}
                  {asked ? (
                    <div>
                      <dt className="text-small font-semibold">{t.proposed}</dt>
                      <dd lang={proposed.lang}>{proposed.text}</dd>
                    </div>
                  ) : null}
                  {why.text ? (
                    <div>
                      <dt className="text-small font-semibold">{said ? t.discussed : t.why}</dt>
                      <dd lang={why.lang}>{why.text}</dd>
                    </div>
                  ) : null}
                </dl>
              )}
              <p className="mt-2 text-meta text-ink-2">
                {t.basedOn}{" "}
                <a href={`#item-${it.agendaItemId}`}>{preview || !item?.minutes ? t.agendaOnly : t.minutesOnly}</a>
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

/** `listed`: the decisions stand in full above, so the longer ones are only begun here. */
function Agenda({ locale, m, listed, issues }: { locale: Locale; m: MeetingDetail; listed: boolean; issues: Map<number, { issueId: number; steps: number }> }) {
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
                <Words locale={locale} text={listed && decidedOn(i) ? opening(i.decision) : i.decision} />
                {listed && decidedOn(i) && opening(i.decision) !== i.decision ? (
                  <p className="mt-1 text-small">
                    <a href={`#decision-${i.id}`}>{t.decisionAbove}</a>
                  </p>
                ) : null}
              </div>
            ) : null}
            {i.minutes ? (
              <details className="mt-2 text-small">
                <summary className="cursor-pointer text-ink-2">{t.minuteLabel}</summary>
                <p className="mt-2 whitespace-pre-line" lang={locale === "cy" ? "en" : undefined}>
                  <PrintedText text={i.minutes} />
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
