/**
 * The Vale of Glamorgan Council's committees, meetings, agendas and minutes,
 * read from its own pages (pipeline/sources/vale.ts), since it doesn't use
 * ModernGov. Records go into the same tables as every other council's, with
 * IDs made from each page's address, and link back to the council's pages.
 *
 *   pnpm pipeline vale [--from 2022-05-01] [--limit 150] [--minutes 40] [--force]
 *   pnpm pipeline vale --dry [--from 2022-05-01]   # reads every meeting, says how it differs from what is held and stores nothing
 *
 * Its site gets about 140 requests an hour (pipeline/lib/http.ts), so reading every meeting again, or a dry run of them all, takes hours.
 */
import { and, eq, notInArray, sql } from "drizzle-orm";
import { councilConfig } from "../../data/curated/councils";
import { agendaItems, attendance, committeeMembers, committees, councillors, decisions, documents, meetings, wards } from "../../src/db/schema";
import { slugify } from "../lib/text";
import { noReportsKey } from "../lib/history-marks";
import { fetchBytes, fetchText, waitUntil } from "../lib/http";
import { PartialFailure, type Job, type JobContext } from "../lib/job";
import { lateMinutes, NIGHTLY_DAYS } from "../lib/late-minutes";
import { pdfText, withoutTrailingBlanks } from "../lib/pdf";
import { recordRead } from "../lib/reads";
import { addDays, argNumber, argString, mapLimit, sha1, today } from "../lib/util";
import { committeeKind, partyIdFor, SUMMARISED_KINDS } from "../sources/moderngov";
import {
  areValeMinutesOf,
  joinLines,
  matchValeMinutes,
  matchValeName,
  parseValeCommittee,
  parseValeCouncillors,
  parseValeProfile,
  valeCommitteeKey,
  parseValeIndex,
  parseValeMeeting,
  splitValeMinutes,
  VALE_AGENDAS,
  VALE_BASE,
  valeAttendance,
  valeCommitteeName,
  valeDecisions,
  type ValeAttendee,
  type ValeCouncillor,
  type ValeMeeting,
  type ValeMeetingLink,
} from "../sources/vale";

const COUNCILLORS = `${VALE_BASE}/en/our_council/Council-Structure/councillors`;

const COUNCIL = "vale-of-glamorgan";
const INDEX = `${VALE_AGENDAS}/minutes,_agendas_and_reports.aspx`;
/** Raise it when pipeline/sources/vale.ts learns to read something new: every meeting held is then read again, some each night, or by hand with --minutes 300. */
const READER = "v2";
/** Before the mark of an older meeting that was saved without its minutes' text or all its reports, so that it is looked at the next night too, and no more than that. */
const REPORTS_MISSING = "reports-missing-";
const DECISION_NOTICE = "Decision notice";
const MAX_DOC_CHARS = 60_000;
const MAX_DOCS_PER_MEETING = 25;
/**
 * Minutes that the council's site gets in one run. A normal night's eighty or so pages, one at a time and twenty-five seconds apart
 * (pipeline/lib/http.ts), take about thirty-five. With no limit here the whole night's run came to its own on 30 December 2026, before the
 * summaries and the emails.
 */
const MINUTES = 40;
/** For how long after it a meeting's page is read again every night: councils correct their papers. */
const NIGHTLY = 45;
/** The last councillor whose own page was read: the next night goes on from there. */
const LAST_COUNCILLOR = "vale-last-councillor";

/** A stable positive 31-bit ID from a page's address. */
export function valeId(url: string): number {
  const n = Number.parseInt(sha1(url.toLowerCase()).slice(0, 8), 16) & 0x7fffffff;
  return n || 1;
}

/** A paper's ID, from its address. One kept in another meeting's folder is linked from both meetings, so here it has an ID of its own. */
export function valePaperId(url: string, meeting: { url: string; date: string }): number {
  const elsewhere = /\/\d{2}-\d{2}-\d{2}/.test(url) && !url.includes(meeting.date.slice(2));
  return valeId(elsewhere ? `${meeting.url}#${url}` : url);
}

/**
 * Asks the council's site for pages and papers for as long as there is time. What isn't asked for is left for its next turn.
 * When the site asks us to wait, the visit waits as long as it says and goes on, or ends there when that is longer than it has.
 */
class Visit {
  notAsked = 0;
  /** The site asked for a longer wait than the visit had left. */
  sentAway = false;
  constructor(private readonly end = Infinity) {}

  /** Whether its time is up, counting the page that isn't asked for because of it. */
  late(): boolean {
    if (!this.sentAway && Date.now() < this.end) return false;
    this.notAsked++;
    return true;
  }

  private async patiently<T extends { ok: true } | { ok: false; until?: Date }>(ask: () => Promise<T>): Promise<T | null> {
    while (!this.late()) {
      const r = await ask();
      if (r.ok || !r.until) return r;
      if (r.until.getTime() < this.end) await waitUntil(r.until);
      else this.sentAway = true;
    }
    return null;
  }

  page(url: string) {
    return this.patiently(() => fetchText(url, { fresh: true }));
  }

  async pdf(url: string): Promise<string | null> {
    const b = await this.patiently(() => fetchBytes(url));
    if (!b?.ok) return null;
    return withoutTrailingBlanks(await pdfText(b.bytes)).trim();
  }
}

type Person = ValeCouncillor & { id: number };

interface Committee {
  id: number;
  name: string;
  kind: ReturnType<typeof committeeKind>;
  url: string;
  meetings: ValeMeetingLink[];
}

/** Every committee with the meetings its page lists, and the IDs of all on the council's list, with those whose page didn't come. */
async function readCommittees(visit: Visit, from: string, problems: string[]): Promise<{ found: Committee[]; onItsList: Set<number> }> {
  const index = await visit.page(INDEX);
  if (!index) throw new PartialFailure("the site asked us to wait for longer than there was, so nothing was read");
  if (!index.ok) throw new Error(`Vale index unavailable: ${index.error}`);
  const links = parseValeIndex(index.text);
  if (links.length < 10) throw new Error(`Vale index lists only ${links.length} committees: the page may have changed`);
  const found: Committee[] = [];
  for (const link of links) {
    const r = await visit.page(link.url);
    if (!r?.ok) {
      if (r) problems.push(`committee page ${link.url}: ${r.error}`);
      continue;
    }
    const name = valeCommitteeName(r.text) ?? link.title ?? "Committee";
    found.push({
      id: valeId(link.url),
      name,
      kind: committeeKind(name, councilConfig(COUNCIL)),
      url: link.url,
      meetings: parseValeCommittee(r.text).filter((m) => m.date >= from),
    });
  }
  return { found, onItsList: new Set(links.map((l) => valeId(l.url))) };
}

interface Minutes {
  /** The minute for each item, by the item's key. */
  byItem: Map<string, string>;
  /** The votes taken before an item, to meet in private or to hear urgent business. They stand above its minute and are never its decision. */
  before: Map<string, string>;
  attended: Map<number, Pick<ValeAttendee, "status" | "role">>;
  /** How many minutes there are, and how many of them fit no item. */
  found: number;
  unplaced: number;
  /** The page links minutes, and they could not be read this time. */
  unread: boolean;
}

/** A meeting's minutes, each put with the item it belongs to, and who attended. */
async function readMinutes(ctx: JobContext, visit: Visit, page: string, m: ValeMeeting, people: Person[]): Promise<Minutes> {
  const none = { byItem: new Map(), before: new Map(), attended: new Map(), found: 0, unplaced: 0 };
  if (!m.minutes) return { ...none, unread: false };
  let text: string | null = null;
  try {
    text = await visit.pdf(m.minutes);
  } catch (err) {
    ctx.warn(`Vale minutes ${m.minutes}: ${(err as Error).message}`);
  }
  if (!text) {
    ctx.count("minutesFailures");
    return { ...none, unread: true };
  }
  const minutes = splitValeMinutes(text);
  if (!areValeMinutesOf(m, minutes.top, page)) {
    ctx.count("minutesOfAnotherMeeting");
    return { ...none, unread: false };
  }
  const placed = matchValeMinutes(m.items, minutes.list, m.privateFrom);
  const found = minutes.list.length;
  const unplaced = placed.unplaced.length;
  if (unplaced) ctx.count("minutesUnplaced", unplaced);
  // Half of them or more without an item means that the council has changed how it sets out its agendas or its minutes.
  if (unplaced * 2 >= found) ctx.warn(`Vale minutes ${m.minutes}: ${unplaced} of ${found} minutes fit no item on the agenda`);
  const attended: Minutes["attended"] = new Map();
  for (const a of people.length ? valeAttendance(minutes) : []) {
    const who = matchValeName(a.name, people);
    if (!who) ctx.count("attendanceUnmatched");
    else if (!attended.has(who.id)) attended.set(who.id, a);
  }
  return { byItem: placed.minutes, before: placed.before, attended, found, unplaced, unread: false };
}

/** Reads every meeting and says, page by page, how it differs from what is held. Counts only: the log is public. */
async function compare(ctx: JobContext, from: string): Promise<void> {
  const problems: string[] = [];
  const visit = new Visit();
  const cr = await fetchText(COUNCILLORS, { fresh: true });
  const people = cr.ok ? parseValeCouncillors(cr.text).map((c) => ({ ...c, id: valeId(c.url) })) : [];
  const { found } = await readCommittees(visit, from, problems);
  const held = new Map(
    (
      await ctx.db.execute<{ id: number; items: number; minuted: number; decided: number; there: number }>(sql`
        select m.id,
          (select count(*)::int from agenda_items a where a.council_id = m.council_id and a.meeting_id = m.id) as items,
          (select count(a.minutes)::int from agenda_items a where a.council_id = m.council_id and a.meeting_id = m.id) as minuted,
          (select count(*)::int from decisions d where d.council_id = m.council_id and d.meeting_id = m.id) as decided,
          (select count(*)::int from attendance x where x.council_id = m.council_id and x.meeting_id = m.id) as there
        from meetings m where m.council_id = ${COUNCIL}`)
    ).map((r) => [Number(r.id), r]),
  );
  await mapLimit(found.flatMap((c) => c.meetings), 2, async (link) => {
    const page = link.url.split("/agendas/")[1];
    const r = await visit.page(link.url);
    if (!r?.ok) {
      ctx.count("pagesFailed");
      ctx.log(`${page}: ${r?.error}`);
      return;
    }
    const m = parseValeMeeting(r.text);
    const { byItem, before, attended, found: minutes, unplaced } = await readMinutes(ctx, visit, link.url, m, people);
    const was = held.get(valeId(link.url));
    const now = { items: m.items.length, minuted: new Set([...byItem.keys(), ...before.keys()]).size, decided: valeDecisions(m.items, byItem).length, there: attended.size };
    for (const k of ["items", "minuted", "decided", "there"] as const) {
      ctx.count(`${k}Held`, Number(was?.[k] ?? 0));
      ctx.count(`${k}Read`, now[k]);
    }
    if (was?.minuted) ctx.count("meetingsMinutedHeld");
    if (now.minuted) ctx.count("meetingsMinutedRead");
    const changes = (["items", "minuted", "decided", "there"] as const).map((k) => `${k} ${was?.[k] ?? "-"} to ${now[k]}`).join(", ");
    ctx.log(`${page}: ${changes}; ${m.minutes ? `${minutes} minutes, ${unplaced} unplaced` : "no minutes linked"}`);
  });
  if (problems.length) ctx.warn(problems.join("; "));
}

export const valeJob: Job = {
  name: "vale",
  description: "The Vale of Glamorgan's committees, meetings, agendas and minutes, from its own pages",
  async run(ctx) {
    const from = argString(ctx.args, "from") ?? "2022-05-01";
    if (ctx.args.dry === true) return compare(ctx, from);
    const limit = argNumber(ctx.args, "limit") ?? 150;
    const now = today();
    const problems: string[] = [];
    const minutes = argNumber(ctx.args, "minutes") ?? MINUTES;
    const visit = new Visit(Date.now() + minutes * 60_000);

    // 0. Councillors and wards, from the councillors page.
    let people: Person[] = [];
    const cr = await visit.page(COUNCILLORS);
    const listed = cr?.ok ? parseValeCouncillors(cr.text) : [];
    if (listed.length >= 40) {
      people = listed.map((c) => ({ ...c, id: valeId(c.url) }));
      const seats = new Map<string, { name: string; seats: number }>();
      for (const c of people) {
        if (!c.ward) continue;
        const slug = slugify(c.ward);
        seats.set(slug, { name: c.ward, seats: (seats.get(slug)?.seats ?? 0) + 1 });
      }
      for (const [slug, w] of seats)
        await ctx.db
          .insert(wards)
          .values({ councilId: COUNCIL, slug, nameEn: w.name, seats: w.seats })
          .onConflictDoUpdate({ target: [wards.councilId, wards.slug], set: { nameEn: w.name, seats: w.seats } });
      for (const c of people) {
        const row = {
          councilId: COUNCIL,
          id: c.id,
          name: c.name,
          honorific: null,
          wardSlug: c.ward ? slugify(c.ward) : null,
          partyLabel: c.party,
          partyId: partyIdFor(c.party),
          groupLabel: null,
          photoUrl: c.photoUrl,
          sourceUrl: c.url,
          keyPosts: [],
          termStart: null,
          current: true,
          updatedAt: new Date(),
        };
        await ctx.db.insert(councillors).values(row).onConflictDoUpdate({ target: [councillors.councilId, councillors.id], set: row });
      }
      await ctx.db
        .update(councillors)
        .set({ current: false })
        .where(and(eq(councillors.councilId, COUNCIL), notInArray(councillors.id, people.map((c) => c.id))));
      ctx.count("councillors", people.length);
      ctx.touched.add("councillors");
    } else if (cr) problems.push(`councillors page: ${cr.ok ? `only ${listed.length} councillors found` : cr.error}`);

    // 1. Committees.
    const { found, onItsList } = await readCommittees(visit, from, problems);
    await recordRead(ctx, COUNCIL, "calendar", found.length ? "ok" : "failed", found.length);
    for (const c of found) {
      const row = { councilId: COUNCIL, id: c.id, nameEn: c.name, nameCy: null, category: null, kind: c.kind, active: true, sourceUrl: c.url };
      await ctx.db.insert(committees).values(row).onConflictDoUpdate({ target: [committees.councilId, committees.id], set: row });
      ctx.count("committees");
    }

    // 2. Meetings, from each committee's list.
    const kindOf = new Map<number, Committee["kind"]>();
    for (const c of found) {
      for (const m of c.meetings) {
        const id = valeId(m.url);
        kindOf.set(id, c.kind);
        await ctx.db
          .insert(meetings)
          .values({ councilId: COUNCIL, id, committeeId: c.id, date: m.date, startTime: m.time, sourceUrl: m.url, recordingUrl: m.recording })
          .onConflictDoUpdate({
            target: [meetings.councilId, meetings.id],
            set: { committeeId: c.id, date: m.date, sourceUrl: m.url, recordingUrl: m.recording },
          });
        ctx.count("meetings");
      }
    }
    const decisionNotices = new Map(found.flatMap((c) => c.meetings.filter((m) => m.decisionNotice).map((m) => [valeId(m.url), m.decisionNotice!])));

    // 3. Each meeting's page and minutes: new meetings, then recent ones and those still waiting for minutes, then the
    // rest that an earlier READER read, newest first.
    const recentFrom = addDays(now, -NIGHTLY);
    const recent = sql`date between ${recentFrom}::date and ${addDays(now, 30)}::date`;
    // One still without minutes is then looked at every week, and after six months every thirty days, by its number, so not all on one night.
    const itsTurn = (days: number) => sql`id % ${sql.raw(String(days))} = (${now}::date - date '2026-01-01') % ${sql.raw(String(days))}`;
    const waiting = sql`(not minutes_published and case when date >= ${addDays(now, -180)}::date then ${itsTurn(7)} else ${itsTurn(30)} end)`;
    const todo = await ctx.db.execute<{ id: number; url: string; date: string; hash: string | null; minutes: boolean; agenda: boolean; kind: Committee["kind"] | null; notice: string | null }>(sql`
      select id, source_url as url, date::text as date, detail_hash as hash, minutes_published as minutes, agenda_published as agenda,
        (select c.kind from committees c where c.council_id = meetings.council_id and c.id = meetings.committee_id) as kind,
        (select d.url from documents d where d.council_id = meetings.council_id and d.meeting_id = meetings.id and d.title = ${DECISION_NOTICE} limit 1) as notice
      from meetings
      where council_id = ${COUNCIL} and source_url is not null and date >= ${from}
        and (detail_fetched_at is null or ${recent} or ${waiting} or detail_hash is null or detail_hash not like ${`${READER}-%`}
          or ${ctx.args.force === true})
      order by detail_fetched_at is null desc, ${recent} desc, ${waiting} desc, date desc
      limit ${limit}`);
    ctx.log(`${todo.length} Vale meetings to check`);
    // Past meetings are read without their reports, and get no summary (Owen, 13 December 2026).
    const reportsFrom = addDays(now, -365);
    await ctx.setState(noReportsKey(COUNCIL), reportsFrom);

    const failed: string[] = [];
    const late = await lateMinutes(ctx);
    await mapLimit([...todo], 2, async (row) => {
      const r = await visit.page(row.url);
      if (!r) return;
      if (!r.ok) {
        // A page the council lists and doesn't have, or one that its site refuses us and that we never read. What is held is kept, and it is
        // looked for again while it waits for minutes.
        const refused = r.status === 403 && !row.hash;
        if (r.status === 404 || r.status === 410 || refused) {
          await ctx.db
            .update(meetings)
            .set({ detailHash: `${READER}-${refused ? "refused" : "missing"}`, detailFetchedAt: new Date() })
            .where(and(eq(meetings.councilId, COUNCIL), eq(meetings.id, row.id)));
          ctx.count(refused ? "pagesRefused" : "pagesMissing");
        } else failed.push(`${row.url.split("/agendas/")[1]} (${r.error})`);
        return;
      }
      const m = parseValeMeeting(r.text);
      // When its committee's own page didn't come tonight, what we hold of it stands.
      const kind = kindOf.get(row.id) ?? row.kind ?? "other";
      const { byItem, before, attended, unread } = await readMinutes(ctx, visit, row.url, m, people);
      // A page or minutes that can't be read today never empties what was read before: it is tried again tomorrow.
      if ((unread && row.minutes) || (!m.items.length && row.agenda)) {
        ctx.count("keptAsHeld");
        return;
      }
      const notice = kindOf.has(row.id) ? decisionNotices.get(row.id) : (row.notice ?? undefined);
      // The page itself is never the same twice, so what was read from it, with its minutes, tells whether anything has changed.
      const hash = `${READER}-${sha1(JSON.stringify([m, [...byItem], [...before], [...attended], notice ?? null]))}`;

      // Report text, for meetings that get a summary or a preview.
      const docText = new Map<number, { text: string; pages: number }>();
      let short = unread;
      const inPreviewWindow = row.date >= recentFrom && row.date <= addDays(now, 30);
      if (SUMMARISED_KINDS.has(kind) && row.date >= reportsFrom && (byItem.size || inPreviewWindow)) {
        const existing = new Set(
          (
            await ctx.db
              .select({ id: documents.id })
              .from(documents)
              .where(and(eq(documents.councilId, COUNCIL), eq(documents.meetingId, row.id), sql`${documents.text} is not null`))
          ).map((d) => d.id),
        );
        const wanted = m.items.flatMap((i) => i.documents).filter((d) => !existing.has(valePaperId(d.url, row))).slice(0, MAX_DOCS_PER_MEETING);
        for (const d of wanted) {
          if (visit.late()) continue;
          try {
            const text = await visit.pdf(d.url);
            if (!text) {
              ctx.count("documentFailures");
              continue;
            }
            docText.set(valePaperId(d.url, row), { text: text.slice(0, MAX_DOC_CHARS), pages: (text.match(/\f/g)?.length ?? 0) + 1 });
            ctx.count("documentsRead");
          } catch {
            ctx.count("documentFailures");
          }
        }
        short ||= wanted.some((d) => !docText.has(valePaperId(d.url, row)));
      }

      // A recent meeting is looked at again tomorrow. One this old isn't, once its minutes are in, so it gets one more night for what it lacks.
      const tried = row.hash?.startsWith(REPORTS_MISSING) ?? false;
      const mark = short && !tried && row.date <= recentFrom ? `${REPORTS_MISSING}${hash}` : hash;

      // Not stamped again: `detail_fetched_at` is when what we hold last changed, and the emails and the open data go by it.
      if (hash === row.hash?.replace(REPORTS_MISSING, "") && !docText.size && ctx.args.force !== true) {
        // Its committee's list gives its day anew each night, but its own page has the last word.
        const put = { ...(m.date && m.date !== row.date ? { date: m.date } : {}), ...(mark !== row.hash ? { detailHash: mark } : {}) };
        if (Object.keys(put).length) await ctx.db.update(meetings).set(put).where(and(eq(meetings.councilId, COUNCIL), eq(meetings.id, row.id)));
        ctx.count("unchanged");
        return;
      }

      const itemId = (key: string) => valeId(`${row.url}#${key}`);
      await ctx.db.transaction(async (tx) => {
        await tx.delete(agendaItems).where(and(eq(agendaItems.councilId, COUNCIL), eq(agendaItems.meetingId, row.id)));
        if (m.items.length)
          await tx.insert(agendaItems).values(
            m.items.map((it, seq) => ({
              councilId: COUNCIL,
              id: itemId(it.key),
              meetingId: row.id,
              seq: seq + 1,
              number: it.number,
              title: it.title,
              agendaText: it.text,
              minutes: joinLines([before.get(it.key), byItem.get(it.key)].filter(Boolean).join("\n\n")) || null,
            })),
          );

        const docRows = [
          ...m.items.flatMap((it) =>
            it.documents.map((d) => ({ id: valePaperId(d.url, row), agendaItemId: itemId(it.key) as number | null, title: d.title || "Report", url: d.url })),
          ),
          ...m.papers.map((d) => ({ id: valePaperId(d.url, row), agendaItemId: null, title: d.title || "Report", url: d.url })),
          ...(m.minutes ? [{ id: valeId(m.minutes), agendaItemId: null, title: "Minutes", url: m.minutes }] : []),
          ...(notice ? [{ id: valeId(notice), agendaItemId: null, title: DECISION_NOTICE, url: notice }] : []),
        ].filter((d, i, all) => all.findIndex((x) => x.id === d.id) === i);
        const ids = docRows.map((d) => d.id);
        await tx
          .delete(documents)
          .where(and(eq(documents.councilId, COUNCIL), eq(documents.meetingId, row.id), ids.length ? notInArray(documents.id, ids) : undefined));
        for (const d of docRows) {
          const text = docText.get(d.id);
          await tx
            .insert(documents)
            .values({ councilId: COUNCIL, meetingId: row.id, ...d, text: text?.text ?? null, pages: text?.pages ?? null })
            .onConflictDoUpdate({
              target: [documents.councilId, documents.id],
              set: {
                meetingId: row.id,
                agendaItemId: d.agendaItemId,
                title: d.title,
                url: d.url,
                text: sql`coalesce(${text?.text ?? null}, ${documents.text})`,
                pages: sql`coalesce(${text?.pages ?? null}, ${documents.pages})`,
              },
            });
        }

        // Attendance only from minutes; the Vale doesn't record absences, so a councillor not listed isn't marked absent.
        if (attended.size) {
          await tx.delete(attendance).where(and(eq(attendance.councilId, COUNCIL), eq(attendance.meetingId, row.id)));
          await tx
            .insert(attendance)
            .values([...attended].map(([councillorId, { status, role }]) => ({ councilId: COUNCIL, meetingId: row.id, councillorId, status, statusRaw: status, role })))
            .onConflictDoNothing();
          ctx.count("attendance", attended.size);
        }

        await tx.delete(decisions).where(and(eq(decisions.councilId, COUNCIL), eq(decisions.meetingId, row.id)));
        const decided = valeDecisions(m.items, byItem).map((d) => ({ councilId: COUNCIL, meetingId: row.id, agendaItemId: itemId(d.key), text: joinLines(d.text) }));
        if (decided.length) await tx.insert(decisions).values(decided);
        ctx.count("decisions", decided.length);

        await tx
          .update(meetings)
          .set({
            date: m.date ?? row.date,
            startTime: m.time ?? undefined,
            location: m.venue,
            agendaPublished: m.items.length > 0,
            minutesPublished: byItem.size > 0,
            detailHash: mark,
            detailFetchedAt: new Date(),
          })
          .where(and(eq(meetings.councilId, COUNCIL), eq(meetings.id, row.id)));
      });
      ctx.count("meetingsRead");
      if (byItem.size) ctx.count("minuted");
      if (byItem.size && !row.minutes && row.date < addDays(now, -NIGHTLY_DAYS)) ctx.count("lateMinutes");
      // What an earlier READER missed, or the site refused until now, may have been there for months, so it isn't news for the emails.
      const was = row.hash?.replace(REPORTS_MISSING, "");
      if (hash !== was && was?.startsWith(`${READER}-`) && was !== `${READER}-refused`) await late?.changed(COUNCIL, row, true);
      ctx.touched.add(`meeting:${COUNCIL}:${row.id}`);
    });

    // 4. Councillors' own pages: contact details, committees and the council's own attendance record, a seventh of them each night, going on
    // from the last one read. Last, as they matter less than a new agenda when there isn't time for both.
    if (people.length) {
      // A committee on the council's list whose own page didn't come tonight keeps its members.
      const held = await ctx.db.select({ id: committees.id }).from(committees).where(eq(committees.councilId, COUNCIL));
      const committeeIds = new Set(held.map((c) => c.id).filter((id) => onItsList.has(id)));
      const last = (await ctx.getState<number>(LAST_COUNCILLOR)) ?? 0;
      const inOrder = [...people].sort((a, b) => Number(a.id <= last) - Number(b.id <= last) || a.id - b.id);
      let read = 0;
      const unread: string[] = [];
      for (const c of ctx.args.force === true ? inOrder : inOrder.slice(0, Math.ceil(people.length / 7))) {
        const r = await visit.page(c.url);
        // Its turn comes tomorrow.
        if (!r) continue;
        await ctx.setState(LAST_COUNCILLOR, c.id);
        if (!r.ok) {
          unread.push(r.error);
          continue;
        }
        const p = parseValeProfile(r.text);
        // Committees they have left this year are marked "(Until 13 July)" in their roles.
        const ended = new Set(p.roles.filter((x) => x.until).map((x) => valeCommitteeKey(x.name)));
        const rows = (p.attendance?.rows ?? []).map((x) => {
          const id = x.url ? valeId(x.url) : null;
          return { name: x.name, committeeId: id !== null && committeeIds.has(id) ? id : null, held: x.held, attended: x.attended, apologies: x.apologies };
        });
        await ctx.db
          .update(councillors)
          .set({ email: p.email, phone: p.phone, officialAttendance: p.attendance ? { period: p.attendance.period, rows } : null })
          .where(and(eq(councillors.councilId, COUNCIL), eq(councillors.id, c.id)));
        const member = [...new Set(rows.filter((x) => x.committeeId !== null && !ended.has(valeCommitteeKey(x.name))).map((x) => x.committeeId!))];
        await ctx.db.delete(committeeMembers).where(and(eq(committeeMembers.councilId, COUNCIL), eq(committeeMembers.councillorId, c.id)));
        if (member.length)
          await ctx.db
            .insert(committeeMembers)
            .values(member.map((committeeId) => ({ councilId: COUNCIL, committeeId, councillorId: c.id, role: "member", roleRaw: null })))
            .onConflictDoNothing();
        ctx.count("committee memberships", member.length);
        read++;
      }
      ctx.count("councillor pages", read);
      if (unread.length > read / 4) problems.push(`only ${read} of ${read + unread.length} councillor pages read (${unread[0]})`);
    }

    ctx.touched.add("committees");
    ctx.touched.add("meetings");
    if (failed.length) problems.push(`${failed.length} meeting pages could not be fetched: ${failed.slice(0, 3).join(", ")}`);
    if (visit.notAsked)
      problems.push(`${visit.sentAway ? `the site asked us to wait for longer than was left of its ${minutes} minutes` : `its ${minutes} minutes were up`}, so ${visit.notAsked} pages wait for their next turn`);
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
