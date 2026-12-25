import Link from "next/link";
import { opening } from "@/lib/agenda";
import { committeeName } from "@/lib/committees";
import { shownKind } from "@/lib/main-committees";
import { firstSentences } from "@/lib/summary";
import type { MeetingRow } from "@/data/council";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatNumber, formatTime } from "@/i18n/format";
import { councilMessages } from "@/i18n/messages/council";
import { pickText } from "@/i18n/pick";
import { DateTile, KindIcon } from "./meeting-marks";
import { standingWords } from "./meeting-standing";

/**
 * One meeting in a list: its date, its committee, and how the summary's overview starts when there is one. The whole
 * overview is on the meeting's own page. The date stands beside the rest where the list is wide enough for both, and
 * above it where it isn't: in half the page's width, side by side left the words a strip thirty letters wide.
 */
export function MeetingItem({
  locale,
  row,
  showOverview = true,
  minutesHeld = true,
  councilLabel,
  heading: Heading = "h3",
}: {
  locale: Locale;
  row: MeetingRow;
  showOverview?: boolean;
  /** False where we can't read the council's minutes (papersOf), so there are none on the meeting's page. */
  minutesHeld?: boolean;
  /** Shown above the committee when the list mixes councils. */
  councilLabel?: string;
  /** "h2" where the rows sit straight under the page's title, so no level is skipped. */
  heading?: "h2" | "h3";
}) {
  const t = councilMessages[locale].meetings;
  const name = committeeName(locale, row.committeeEn, row.committeeCy);
  const kind = shownKind(row.councilId, row.kind, row.committeeEn);
  // A preview is written from the agenda before the meeting ("Cabinet is due to
  // consider…"). Once the meeting has happened it reads as current when it isn't,
  // so the list says where the meeting stands instead. Its page still has it.
  const stalePreview = row.summaryMode === "preview" && row.status !== "upcoming";
  const overview = stalePreview ? { text: "", lang: undefined } : pickText(locale, row.overviewEn, row.overviewCy);
  // What there is to read where there is no summary. A meeting whose minutes we wait for has no line of its own: the
  // page says once when summaries come. No minutes follow a notice, a list or one person's decision.
  const minuted = row.status === "minuted" && minutesHeld && kind !== "papers";
  const stands = !showOverview ? null : row.status === "decided" ? t.decisionsOut : minuted ? t.minutesOut : null;
  // Meetings coming up get a date tile, so the next few dates stand out.
  const tile = row.status === "upcoming" && !row.cancelled;
  const standing = standingWords(locale, row);
  return (
    <div className="@container">
      <article
        className={`grid gap-y-1 py-4 ${tile ? "grid-cols-[3.5rem_minmax(0,1fr)] gap-x-4 @2xl:grid-cols-[8.5rem_minmax(0,1fr)] @2xl:gap-x-6" : "gap-x-6 @2xl:grid-cols-[13.5rem_minmax(0,1fr)]"}`}
      >
        {tile ? (
          <div className="flex items-start gap-3 text-small text-ink-2">
            <DateTile locale={locale} date={row.date} />
            {row.startTime ? <span className="hidden pt-1 num @2xl:block">{formatTime(locale, row.startTime)}</span> : null}
          </div>
        ) : (
          <div className="text-small text-ink-2">
            <time dateTime={row.date}>{formatDate(locale, row.date, "weekday")}</time>
            {row.startTime ? (
              <>
                <span className="@2xl:hidden">, </span>
                <span className="num @2xl:block">{formatTime(locale, row.startTime)}</span>
              </>
            ) : null}
          </div>
        )}
        <div className="min-w-0">
          {councilLabel ? <p className="text-meta text-ink-2">{councilLabel}</p> : null}
          <Heading className="flex items-start gap-2 font-sans text-body font-semibold">
            <KindIcon kind={kind} className="mt-0.5" />
            <Link href={href(locale, `/${row.councilId}/meetings/${row.id}`)} lang={name.lang}>
              {name.text}
            </Link>
          </Heading>
          {tile && row.startTime ? <p className="text-small text-ink-2 num @2xl:hidden">{formatTime(locale, row.startTime)}</p> : null}
          {standing ? <p className="text-small text-ink-2">{standing}</p> : null}
          {row.cancelled ? null : showOverview && overview.text ? (
            <p className="mt-1 measure-70 text-small text-ink-2" lang={overview.lang}>
              {firstSentences(overview.text)}
            </p>
          ) : row.holds?.titles.length ? (
            <ul className="mt-1 measure-70 space-y-0.5 text-small text-ink-2">
              {row.holds.titles.map((title) => (
                <li key={title} lang={locale === "cy" ? "en" : undefined}>
                  {opening(title, 180)}
                </li>
              ))}
              {row.holds.more ? <li>{t.holdsMore.replace("{n}", formatNumber(locale, row.holds.more))}</li> : null}
            </ul>
          ) : stands ? (
            <p className="mt-1 measure-70 text-small text-ink-2">{stands}</p>
          ) : null}
        </div>
      </article>
    </div>
  );
}
