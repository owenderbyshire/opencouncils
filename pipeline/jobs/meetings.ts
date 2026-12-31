/**
 * meetings: every meeting of every active committee in a window (by default
 *           the past 165 days and the next 200), from GetMeetings. The nightly
 *           run asks for the calendar of a committee that has no meeting in
 *           that window, as half of them don't, one night in three.
 * meeting-details: each meeting's agenda, documents, minutes, attendance and
 *           recorded decisions, from GetMeeting. A meeting is fetched again
 *           until its minutes are published and for a while after, and is
 *           skipped when its record hasn't changed. The nightly run asks for
 *           those without minutes each night for ninety days, then once a
 *           week until a year after they met (pipeline/lib/late-minutes.ts).
 *
 *   pnpm pipeline meetings [--council cardiff] [--from 2022-05-01 --to 2026-10-31] [--dry [--most 3]]
 *   pnpm pipeline meeting-details [--council cardiff] [--from ...] [--to ...] [--meeting 12345,12346] [--skip-reports] [--force]
 *
 * --force reads every meeting in the window again, with settled and unchanged ones.
 *
 * --skip-reports keeps everything in the meeting's record, the links to its
 * papers included, and downloads no report: the history run reads past
 * meetings this way (pipeline/jobs/history.ts). --stop-at <time in
 * milliseconds> asks for no more meetings after that moment and ends as
 * StoppedForTime, so a caller with a clock can keep to it.
 *
 * For a backfill, run `meetings` with a wide window first, then
 * `meeting-details` with the same window.
 *
 * meetings --dry reads the calendars, says in what words councils give a meeting's time and status, and stores nothing.
 * --most limits it to that many committees a council. It leaves out the councils read only by agreement.
 */
import { and, eq, gte, inArray, lt, lte, notInArray, or, sql } from "drizzle-orm";
import { readByAgreement } from "../../data/curated/agreed-reads";
import {
  agendaItems,
  attendance,
  committees,
  councillors,
  decisions,
  documents,
  meetings,
} from "../../src/db/schema";
import { isPolicyCommittee } from "../../src/lib/main-committees";
import { goesAhead, REMOVED_STATUS, standingOf, typeOfMeeting } from "../../src/lib/meeting-status";
import { webServiceUrl } from "../../src/lib/official-urls";
import { councilsFor } from "../lib/councils";
import { decisionOf } from "../lib/decided";
import { historyReadBefore } from "../lib/history-marks";
import { fetchBytes, fetchText } from "../lib/http";
import { PartialFailure, type Job, type JobContext } from "../lib/job";
import { eachCouncil } from "../lib/each-council";
import { LATE_DAYS, lateMinutes, NIGHTLY_DAYS } from "../lib/late-minutes";
import { pdfText, withoutTrailingBlanks } from "../lib/pdf";
import { recordRead } from "../lib/reads";
import { itsTurn, saysWhatToRead } from "../lib/turns";
import { addDays, argNumber, argString, dateWindows, mapLimit, sha1, today } from "../lib/util";
import {
  attendanceStatus,
  isCalendar,
  isDeletedMeeting,
  isoToUk,
  parseMeeting,
  parseMeetings,
  SUMMARISED_KINDS,
} from "../sources/moderngov";

/** Thrown by meeting-details when --stop-at passed before every meeting was asked for: what was read is kept. */
export class StoppedForTime extends PartialFailure {
  constructor(message: string) {
    super(message);
    this.name = "StoppedForTime";
  }
}

/**
 * How far back and ahead the nightly read of the calendar looks. A council is asked for a year at a time, so these two and
 * today make one request for each committee, as a shorter window would. Until the end of 2026 it was 28 days back and 56
 * ahead: a meeting further off kept the date and status it had when first read, and one held before start times were kept
 * never got one.
 */
export const DAYS_BACK = 165;
export const DAYS_AHEAD = 200;

/** The councils read only by agreement (data/curated/agreed-reads.ts) are asked for no more than when it was made. */
const DAYS_BACK_AGREED = 28;
const DAYS_AHEAD_AGREED = 56;

/** ModernGov answers a longer stretch of its calendar slowly. */
export const CALENDAR_DAYS = 366;

/** A meeting that the calendar has stopped listing is asked for by its own number, which costs a request, so only a recent one or one to come. */
const DELETED_DAYS_BACK = 28;

export const meetingsJob: Job = {
  name: "meetings",
  watches: [
    {
      tags: ["meetings"],
      sources: [{ table: "meetings" }],
    },
  ],
  description: "Meetings of every active committee, from each council's ModernGov calendar",
  async run(ctx) {
    const asked = argString(ctx.args, "from");
    const dry = ctx.args.dry === true;
    const most = argNumber(ctx.args, "most");
    const seen = { "times read": new Map<string, number>(), "times not read": new Map<string, number>(), standing: new Map<string, number>() };
    let failures = 0;
    let requests = 0;
    await eachCouncil(ctx, councilsFor(ctx), async (council) => {
      const agreed = readByAgreement(council);
      if (dry && agreed) return;
      const listed = (
        await ctx.db
          .select({ id: committees.id })
          .from(committees)
          .where(and(eq(committees.councilId, council.id), eq(committees.active, true)))
      ).slice(0, dry ? most : undefined);
      const active = dry || saysWhatToRead(ctx.args) ? listed : await notQuiet(ctx, council.id, listed);
      ctx.count("quietCommittees", listed.length - active.length);
      const from = asked ?? addDays(today(), -(agreed ? DAYS_BACK_AGREED : DAYS_BACK));
      const to = argString(ctx.args, "to") ?? addDays(today(), agreed ? DAYS_AHEAD_AGREED : DAYS_AHEAD);
      const deletedSince = asked ?? addDays(today(), -DELETED_DAYS_BACK);
      const windows = dateWindows(from, to, CALENDAR_DAYS);
      let answered = 0;
      await mapLimit(
        active.flatMap((c) => windows.map((w) => ({ c, w }))),
        2,
        async ({ c, w }) => {
          requests++;
          const r = await fetchText(
            webServiceUrl(council.moderngovBase, "GetMeetings", {
              lCommitteeId: c.id,
              sFromDate: isoToUk(w[0]),
              sToDate: isoToUk(w[1]),
            }),
            { accept: "text/xml" },
          );
          if (!r.ok) {
            failures++;
            return;
          }
          if (isCalendar(r.text)) answered++;
          const listed = parseMeetings(r.text);
          if (dry) {
            for (const m of listed) {
              tally(seen[m.time ? "times read" : "times not read"], timeForm(m.timeWords));
              tally(seen.standing, [standingOf(m.status, m.date).kind, typeOfMeeting(m.status, "")].filter(Boolean).join(", "));
              ctx.count(m.time ? "withTime" : "withNoTime");
            }
            return;
          }
          for (const m of listed) {
            const cancelled = !goesAhead(m.status, m.date);
            await ctx.db
              .insert(meetings)
              .values({
                councilId: council.id,
                id: m.meetingId,
                committeeId: c.id,
                date: m.date,
                startTime: m.time,
                status: m.status || null,
                cancelled,
              })
              .onConflictDoUpdate({
                target: [meetings.councilId, meetings.id],
                set: { committeeId: c.id, date: m.date, startTime: m.time, status: m.status || null, cancelled },
                // Most meetings are as they were: only one that has changed is written.
                setWhere: sql`(${meetings.committeeId}, ${meetings.date}, ${meetings.startTime}, ${meetings.status}, ${meetings.cancelled}) is distinct from (excluded.committee_id, excluded.date, excluded.start_time, excluded.status, excluded.cancelled)`,
              });
            ctx.count(cancelled ? "cancelled" : "meetings");
          }
          await removeDeleted(ctx, council, c.id, [w[0] > deletedSince ? w[0] : deletedSince, w[1]], listed.map((m) => m.meetingId));
        },
      );
      // A meeting is stamped only when it changes, and a list of councillors only when it can be taken in. This says that the site answered.
      if (!dry && active.length) await recordRead(ctx, council.id, "calendar", answered ? "ok" : "failed", answered);
    });
    if (dry)
      for (const [name, tallied] of Object.entries(seen)) ctx.log(`${name}: ${[...tallied].sort((a, b) => b[1] - a[1]).map(([kind, n]) => `${kind} ${n}`).join("; ")}`);
    if (failures > requests / 4) throw new PartialFailure(`${failures} of ${requests} calendars could not be fetched`);
  },
};

/**
 * The committees whose calendars are asked for tonight: those that have met lately or have a meeting to come, and a third
 * of the others. A council gives notice of a meeting at least three clear days before it (five in England), so a quiet
 * committee's next one is still found before it meets. A council with no meeting at all is new here or has been silent
 * for months, so it is asked about every committee.
 */
async function notQuiet<T extends { id: number }>(ctx: JobContext, councilId: string, listed: T[]): Promise<T[]> {
  const now = today();
  const meeting = await ctx.db
    .selectDistinct({ id: meetings.committeeId })
    .from(meetings)
    .where(and(eq(meetings.councilId, councilId), gte(meetings.date, addDays(now, -DAYS_BACK)), lte(meetings.date, addDays(now, DAYS_AHEAD))));
  const meets = new Set(meeting.map((m) => m.id));
  return meets.size ? listed.filter((c) => meets.has(c.id) || itsTurn(c.id, now)) : listed;
}

const tally = (counts: Map<string, number>, what: string) => counts.set(what, (counts.get(what) ?? 0) + 1);

/** How a time is written, its digits masked: "99.99 am". A log is public, so anything a council writes there in words is only counted. */
const timeForm = (words: string) => {
  const form = words.trim().replace(/\d/g, "9");
  return !form ? "none given" : /^[9.:\s-]+(?:[ap]\.?\s?m\.?)?$/i.test(form) ? form : "in words";
};

/** Marks a meeting the council has deleted. A meeting whose minutes we hold is left as it is: it happened, and its record stays. */
async function markRemoved(ctx: JobContext, councilId: string, id: number): Promise<void> {
  const marked = await ctx.db
    .update(meetings)
    .set({ status: REMOVED_STATUS, cancelled: true })
    .where(and(eq(meetings.councilId, councilId), eq(meetings.id, id), eq(meetings.minutesPublished, false), eq(meetings.decisionsPublished, false)))
    .returning({ id: meetings.id });
  if (marked.length) ctx.count("removedByCouncil");
}

/**
 * Meetings we hold that the calendar no longer lists. A gap in the calendar
 * proves nothing, so each is asked for by its own number and marked only when
 * the council's service says it is deleted.
 */
async function removeDeleted(ctx: JobContext, council: { id: string; moderngovBase: string }, committeeId: number, [from, to]: [string, string], listed: number[]): Promise<void> {
  const held = await ctx.db
    .select({ id: meetings.id })
    .from(meetings)
    .where(
      and(
        eq(meetings.councilId, council.id),
        eq(meetings.committeeId, committeeId),
        eq(meetings.cancelled, false),
        eq(meetings.minutesPublished, false),
        gte(meetings.date, from),
        lte(meetings.date, to),
        listed.length ? notInArray(meetings.id, listed) : undefined,
      ),
    )
    .orderBy(meetings.date);
  for (const { id } of held) {
    const r = await fetchText(webServiceUrl(council.moderngovBase, "GetMeeting", { lMeetingId: id }), { accept: "text/xml" });
    if (r.ok && isDeletedMeeting(r.text, id)) await markRemoved(ctx, council.id, id);
    else ctx.count("notInCalendar");
  }
}

/** A meeting whose minutes are out is asked for this many days after it, in case the council corrects them, and then no more. */
export const SETTLED_DAYS = 45;

/**
 * What a reply is remembered by, to tell whether the meeting has changed since it was read. A reply that holds
 * decisions published before the minutes is marked, because until the end of 2026 they weren't kept: each such meeting
 * is saved once more, and every other one is left as it is.
 */
export const replyHash = (xml: string) => sha1(/<decisionnonemptyhtmlbody>\s*[^\s<]/.test(xml) ? `decisions ${xml}` : xml);

/** Longest stretch of one document's text kept for summaries. */
const MAX_DOC_CHARS = 60_000;
/** Most documents read per meeting, largest reports first in agenda order. */
const MAX_DOCS_PER_MEETING = 25;

export const meetingDetailsJob: Job = {
  name: "meeting-details",
  description: "Agenda, documents, minutes, decisions and attendance for each meeting",
  async run(ctx) {
    const to = argString(ctx.args, "to") ?? today();
    const from = argString(ctx.args, "from") ?? addDays(to, -NIGHTLY_DAYS);
    const only = argString(ctx.args, "meeting")?.split(",").map(Number).filter(Number.isInteger);
    const skipReports = ctx.args["skip-reports"] === true;
    const force = ctx.args.force === true;
    const stopAt = argNumber(ctx.args, "stop-at");
    // Older meetings are looked at again by the ordinary nightly run alone. `lateMinutes` gives nothing to one that says
    // what to read.
    const late = await lateMinutes(ctx);
    let notReached = 0;
    let failures = 0;
    let total = 0;
    let sampleFailure = "";
    let sampleNotPdf = "";
    await eachCouncil(ctx, councilsFor(ctx), async (council) => {
      const known = new Set(
        (await ctx.db.select({ id: councillors.id }).from(councillors).where(eq(councillors.councilId, council.id))).map(
          (c) => c.id,
        ),
      );
      // A council read only by agreement is asked for no more than when it was made.
      const older = late && !readByAgreement(council) ? late.turn : null;
      // The history run read these without their reports, and they get no summary.
      const noReportsBefore = older === null ? null : await historyReadBefore(ctx, council.id);
      // Meetings in the window that haven't been settled: no minutes yet, or
      // minutes published within the last fortnight (councils correct them).
      const todo = await ctx.db
        .select({ id: meetings.id, date: meetings.date, kind: committees.kind, committee: committees.nameEn, hash: meetings.detailHash })
        .from(meetings)
        .innerJoin(committees, and(eq(committees.councilId, meetings.councilId), eq(committees.id, meetings.committeeId)))
        .where(
          and(
            eq(meetings.councilId, council.id),
            eq(meetings.cancelled, false),
            only
              ? inArray(meetings.id, only)
              : or(
                  and(
                    gte(meetings.date, from),
                    lte(meetings.date, addDays(to, 21)),
                    force ? undefined : sql`(${meetings.minutesPublished} = false or ${meetings.detailFetchedAt} is null or ${meetings.date} >= ${addDays(today(), -SETTLED_DAYS)})`,
                  ),
                  older === null
                    ? undefined
                    : and(lt(meetings.date, from), gte(meetings.date, addDays(to, -LATE_DAYS)), eq(meetings.minutesPublished, false), sql`${meetings.id} % 7 = ${older}`),
                ),
          ),
        );
      total += todo.length;
      ctx.log(`${council.id}: ${todo.length} meetings to check`);
      // Some councils' sites put report downloads behind a bot check (HTTP 403).
      // After a few refusals in a row, stop asking for this council's reports in this run.
      let refusals = 0;

      await mapLimit(todo, 2, async (row) => {
        // Out of time (--stop-at): no more meetings are asked for, and the run says how many were left.
        if (stopAt && Date.now() > stopAt) {
          notReached++;
          return;
        }
        const r = await fetchText(webServiceUrl(council.moderngovBase, "GetMeeting", { lMeetingId: row.id }), {
          accept: "text/xml",
        });
        if (!r.ok) {
          failures++;
          return;
        }
        const hash = replyHash(r.text);
        if (hash === row.hash && !force) {
          ctx.count("unchanged");
          return;
        }
        if (isDeletedMeeting(r.text, row.id)) {
          await markRemoved(ctx, council.id, row.id);
          return;
        }
        const m = parseMeeting(r.text);
        if (!m) {
          failures++;
          return;
        }
        const summarised = SUMMARISED_KINDS.has(row.kind) || isPolicyCommittee(council.id, row.kind, row.committee);
        const items = m.items.filter((i) => !i.isRestricted);

        // Text of agenda reports, for meetings that get a summary once their minutes are out.
        const docText = new Map<number, { text: string; pages: number }>();
        const withReports = !skipReports && !(noReportsBefore && row.date < from && row.date < noReportsBefore);
        if (summarised && withReports && (m.minutesPublished || m.decisionsPublished)) {
          const existing = new Set(
            (
              await ctx.db
                .select({ id: documents.id })
                .from(documents)
                .where(and(eq(documents.councilId, council.id), eq(documents.meetingId, row.id), sql`${documents.text} is not null`))
            ).map((d) => d.id),
          );
          const wanted = items.flatMap((i) => i.documents).filter((d) => !existing.has(d.id)).slice(0, MAX_DOCS_PER_MEETING);
          for (const d of wanted) {
            if (refusals >= 5) {
              ctx.count("documentsSkippedBlocked");
              continue;
            }
            const b = await fetchBytes(d.url);
            refusals = !b.ok && b.error.startsWith("HTTP 403") ? refusals + 1 : 0;
            if (!b.ok) {
              ctx.count("documentFailures");
              ctx.count(`docFail ${b.error.slice(0, 40)}`);
              if (!sampleFailure) sampleFailure = `${d.url} ${b.error}`;
              continue;
            }
            // Some councils answer a missing or restricted document with an HTML page.
            if (!(b.bytes[0] === 0x25 && b.bytes[1] === 0x50 && b.bytes[2] === 0x44 && b.bytes[3] === 0x46)) {
              ctx.count("documentsNotPdf");
              if (!sampleNotPdf) sampleNotPdf = `${d.url} ${Buffer.from(b.bytes.slice(0, 80)).toString("utf8").replace(/\s+/g, " ")}`;
              continue;
            }
            try {
              const text = withoutTrailingBlanks(await pdfText(b.bytes)).trim();
              docText.set(d.id, { text: text.slice(0, MAX_DOC_CHARS), pages: (text.match(/\f/g)?.length ?? 0) + 1 });
              ctx.count("documentsRead");
            } catch (err) {
              ctx.count("documentFailures");
              ctx.count("docFail pdftotext");
              if (!sampleFailure) sampleFailure = `${d.url} ${(err as Error).message.slice(0, 120)}`;
            }
          }
        }

        const attendees = m.attendees
          .filter((a) => known.has(a.councillorId))
          .map((a) => ({ ...a, status: attendanceStatus(a.attendance) }))
          // "Expected" means attendance hasn't been recorded yet.
          .filter((a) => a.status !== "expected");

        await ctx.db.transaction(async (tx) => {
          const keyMeeting = and(eq(agendaItems.councilId, council.id), eq(agendaItems.meetingId, row.id));
          await tx.delete(agendaItems).where(keyMeeting);
          if (items.length)
            await tx.insert(agendaItems).values(
              items.map((i) => ({
                councilId: council.id,
                id: i.id,
                meetingId: row.id,
                seq: i.seq,
                number: i.number || null,
                title: i.title,
                isDecision: i.isDecision,
                isRestricted: i.isRestricted,
                declarationCount: i.declarationCount,
                agendaText: i.agendaText,
                minutes: i.minutes,
              })),
            );

          // Documents: keep extracted text from earlier runs.
          const docRows = items.flatMap((i) =>
            i.documents.map((d) => ({
              councilId: council.id,
              id: d.id,
              meetingId: row.id,
              agendaItemId: i.id,
              title: d.title,
              url: d.url,
              published: d.published,
              isDecisionAttachment: d.isDecisionAttachment,
              text: docText.get(d.id)?.text ?? null,
              pages: docText.get(d.id)?.pages ?? null,
            })),
          );
          const docIds = docRows.map((d) => d.id);
          await tx
            .delete(documents)
            .where(
              and(
                eq(documents.councilId, council.id),
                eq(documents.meetingId, row.id),
                docIds.length ? notInArray(documents.id, docIds) : undefined,
              ),
            );
          for (const d of docRows) {
            await tx
              .insert(documents)
              .values(d)
              .onConflictDoUpdate({
                target: [documents.councilId, documents.id],
                set: {
                  meetingId: d.meetingId,
                  agendaItemId: d.agendaItemId,
                  title: d.title,
                  url: d.url,
                  published: d.published,
                  isDecisionAttachment: d.isDecisionAttachment,
                  text: sql`coalesce(${d.text}, ${documents.text})`,
                  pages: sql`coalesce(${d.pages}, ${documents.pages})`,
                },
              });
          }

          await tx.delete(attendance).where(and(eq(attendance.councilId, council.id), eq(attendance.meetingId, row.id)));
          if (attendees.length)
            await tx
              .insert(attendance)
              .values(
                attendees.map((a) => ({
                  councilId: council.id,
                  meetingId: row.id,
                  councillorId: a.councillorId,
                  status: a.status as Exclude<typeof a.status, "expected">,
                  statusRaw: a.attendance,
                  role: a.role || null,
                })),
              )
              .onConflictDoNothing();

          await tx.delete(decisions).where(and(eq(decisions.councilId, council.id), eq(decisions.meetingId, row.id)));
          const decided = items.flatMap((i) => {
            const text = decisionOf(i);
            return text ? [{ councilId: council.id, meetingId: row.id, agendaItemId: i.id, text }] : [];
          });
          if (decided.length) await tx.insert(decisions).values(decided);
          ctx.count("decisions", decided.length);
          ctx.count("decisionsBeforeMinutes", items.filter((i) => i.decision && !i.minutes && decided.some((d) => d.agendaItemId === i.id)).length);

          await tx
            .update(meetings)
            .set({
              location: m.location,
              startTime: m.time ?? undefined,
              agendaPublished: m.agendaPublished,
              minutesPublished: m.minutesPublished,
              decisionsPublished: m.decisionsPublished,
              detailHash: hash,
              detailFetchedAt: new Date(),
            })
            .where(and(eq(meetings.councilId, council.id), eq(meetings.id, row.id)));
        });
        ctx.count("meetings");
        if (late && row.date < from) ctx.count(m.minutesPublished ? "lateMinutes" : "olderChanged");
        // One read for the first time hasn't changed.
        if (row.hash) await late?.changed(council.id, row);
        ctx.count("attendance", attendees.length);
        for (const tag of ["meetings", "councillors", `meeting:${council.id}:${row.id}`]) ctx.touched.add(tag);
      });
    });
    await late?.done();
    if (sampleFailure) ctx.stats.sampleDocFailure = sampleFailure.slice(0, 300);
    if (sampleNotPdf) ctx.stats.sampleNotPdf = sampleNotPdf.slice(0, 300);
    if (failures > total / 4) throw new PartialFailure(`${failures} of ${total} meetings could not be read`);
    if (notReached) throw new StoppedForTime(`${notReached} of ${total} meetings not reached before the time was spent`);
  },
};

