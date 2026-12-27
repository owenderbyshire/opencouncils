import Link from "next/link";
import { committeeName } from "@/lib/committees";
import type { ItemRow } from "@/data/search";
import { href, type Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { walesMessages } from "@/i18n/messages/wales";
import { pickText } from "@/i18n/pick";
import { councilConfig, councilShort } from "@/lib/councils";
import { topicName } from "@/lib/topics";
import { opening, tidyMinute, tidyTitle } from "@/lib/agenda";
import { saysNone } from "@/lib/summary";

/** Search matches come back with [[ and ]] around matched words. */
function Snippet({ text }: { text: string }) {
  const parts = text.split(/(\[\[.*?\]\])/g);
  return (
    <>
      {parts.map((p, i) => (p.startsWith("[[") && p.endsWith("]]") ? <mark key={i}>{p.slice(2, -2)}</mark> : <span key={i}>{p}</span>))}
    </>
  );
}

/**
 * One piece of council business: where and when, its plain headline (or the
 * agenda title), and what was decided. Used by search, topics and the home page.
 *
 * The headline and "Decided" come from the AI summary, the title and the minute
 * from the council. Lists mix them, so a row that shows any of the AI's words
 * says so.
 */
export function ItemRowView({
  locale,
  row,
  showCouncil = true,
  showTopics = true,
  brief = false,
  aiNoted = false,
  heading: Heading = "h3",
}: {
  locale: Locale;
  row: ItemRow;
  showCouncil?: boolean;
  showTopics?: boolean;
  /** Cut the decision to three lines, for lists where the row is a way in and the meeting page holds the rest. */
  brief?: boolean;
  /** A line above the list already says that every row is an AI summary. */
  aiNoted?: boolean;
  /** "h2" where the rows sit straight under the page's title, so no level is skipped. */
  heading?: "h2" | "h3";
}) {
  const t = walesMessages[locale];
  const c = councilConfig(row.councilId);
  const committee = committeeName(locale, row.committeeEn, row.committeeCy);
  const headline = pickText(locale, row.headlineEn, row.headlineCy);
  const decided = pickText(locale, row.decidedEn, row.decidedCy);
  const byAi = headline.text || (row.snippet ? row.snippetByAi : decided.text);
  const link = href(locale, `/${row.councilId}/meetings/${row.meetingId}#item-${row.agendaItemId}`);
  return (
    <article className="py-4">
      <p className="text-meta text-ink-2">
        {showCouncil && c ? `${councilShort(locale, c)}, ` : ""}
        <span lang={committee.lang}>{committee.text}</span>, <time dateTime={row.date}>{formatDate(locale, row.date)}</time>
        {byAi && !aiNoted ? (
          <>
            . <span className="whitespace-nowrap">{t.item.byAi}</span>
          </>
        ) : null}
      </p>
      <Heading className="mt-0.5 font-sans text-body font-semibold">
        {headline.text ? (
          <Link href={link} lang={headline.lang}>
            {headline.text}
          </Link>
        ) : (
          <Link href={link} lang={locale === "cy" ? "en" : undefined}>
            {tidyTitle(row.title)}
          </Link>
        )}
      </Heading>
      {row.snippet ? (
        <p className="mt-1 measure-72 text-small text-ink-2">
          <Snippet text={row.snippet} />
        </p>
      ) : decided.text ? (
        <p className={`mt-1 measure-72 text-small${brief ? " line-clamp-3" : ""}`} lang={decided.lang}>
          {/* "Decided: No formal decision is recorded" says two things at once. */}
          {saysNone(row.decidedEn) ? null : <span className="font-semibold">{t.item.decided}: </span>}
          {brief ? opening(decided.text) : decided.text}
        </p>
      ) : row.decision ? (
        <p className="mt-1 line-clamp-3 measure-72 text-small text-ink-2" lang={locale === "cy" ? "en" : undefined}>
          {opening(tidyMinute(row.decision))}
        </p>
      ) : null}
      {showTopics && row.topics.length ? (
        <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-meta">
          <span className="visually-hidden">{t.item.topics}: </span>
          {row.topics.map((s) => (
            <Link key={s} href={href(locale, `/topics/${s}`)} className="text-ink-2">
              {topicName(locale, s)}
            </Link>
          ))}
        </p>
      ) : null}
    </article>
  );
}
