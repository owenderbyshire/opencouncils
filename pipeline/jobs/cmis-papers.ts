/**
 * Agendas, papers, who came, decisions and minutes for the councils on CMIS whose page for each meeting we read: Norwich
 * and Warwick. The `cmis` job lists their meetings. The other six councils on CMIS have a robots file that closes every
 * page, so nothing more is asked of their sites until they agree.
 *
 * Neither council puts the minutes on the meeting's own page. They are a paper of the later meeting that agrees them, so
 * each of those papers is read once (pipeline/lib/minutes-paper.ts), and its minutes go to the meeting they are of.
 *
 *   pnpm pipeline cmis-papers [--council norwich] [--from 2022-05-01] [--limit 150] [--force]
 *   pnpm pipeline cmis-papers --dry [--council norwich] [--limit 40]   # reads the latest meetings, says in counts what it found and stores nothing
 */
import { and, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import { CMIS_COUNCILS } from "../../data/curated/councils";
import { agendaItems, attendance, councillors, decisions, documents, meetings } from "../../src/db/schema";
import { decisionOf } from "../lib/decided";
import { noReportsKey } from "../lib/history-marks";
import { fetchBytes, fetchText } from "../lib/http";
import { PartialFailure, type Job, type JobContext } from "../lib/job";
import { lateMinutes, NIGHTLY_DAYS } from "../lib/late-minutes";
import { dayIn, likeness, minutesHead, readDecisionPaper, readMinutesPaper, resolvedPart, type MinutesHead, type PublishedDecision } from "../lib/minutes-paper";
import { pdfText } from "../lib/pdf";
import { addDays, argNumber, argString, mapLimit, sha1, today } from "../lib/util";
import { agendaAmong, agendaItems as itemsOnAgenda, itemsFromPapers, paperKey, parseCmisAttendance, parseCmisMeetingPage, placePapers, type CmisAttendee, type CmisItem, type CmisPaper } from "../sources/cmis-papers";
import { SUMMARISED_KINDS } from "../sources/moderngov";
import { matchValeMinutes } from "../sources/vale";

const READS: ReadonlySet<string> = new Set(["norwich", "warwick"]);
/** Raise it when the readers learn something new: every meeting and every set of minutes is then read again, some each night. */
const READER = "c1";
const MAX_DOC_CHARS = 60_000;
const MAX_DOCS_PER_MEETING = 25;
/** For each council, in one night. */
const MINUTES_A_NIGHT = 150;
const REPORTS_A_NIGHT = 400;
/** A meeting's page is read each night until this many days after it. */
const NEAR_DAYS = 60;
/** When this many pages can't be read before one that can, the site is down or has turned us away: nothing more is asked of it that night. */
const GIVE_UP_AFTER = 10;

/** The minutes of an earlier meeting among a meeting's papers, by title, for Postgres and for JavaScript alike. "Minute Number 65 - Appendix A" isn't one. */
const MINUTES = "(^|[^a-z])minutes([^a-z]|$)";
/** Minutes of what was said in private, which are never read, even where a link to them was left in by mistake. */
const PRIVATE = "(^|[^a-z])(exempt|confidential|private|restricted)([^a-z]|$)";
/** Warwick gives its Council the few of the Cabinet's minutes that it has to decide on. Those are never taken for the whole. */
const PART_ONLY = "(^|[^a-z])(excerpt|extract)s?([^a-z]|$)";
export const areMinutes = (title: string) => new RegExp(MINUTES, "i").test(title) && !new RegExp(`${PRIVATE}|${PART_ONLY}`, "i").test(title);
/** What was decided, published before the minutes: Norwich's "Public Cabinet Decision Notice", Warwick's "Summary of Decisions". */
const DECISION_PAPER = /\bdecisions? notice\b|^summary of decisions\b/i;

/** Every item and paper has an id out of its meeting's own thousand. The meeting's minutes, as a paper, have the first. */
const BLOCK = 1000;

/** What is held keeps the id it has, and so its page, its minute and its text. What is new takes the next one free. */
export function giveIds(meeting: number, keys: string[], held: ReadonlyMap<string, number>): number[] {
  const used = new Set(held.values());
  let next = meeting * BLOCK + 1;
  return keys.map((k) => {
    const has = held.get(k);
    if (has !== undefined) return has;
    while (used.has(next)) next++;
    used.add(next);
    return next;
  });
}

/** Each item by its title. A second one under the same title is told apart by its place. */
export const itemKeys = (titles: string[]): string[] => {
  const seen = new Map<string, number>();
  return titles.map((t) => {
    const key = t.toLowerCase();
    seen.set(key, (seen.get(key) ?? 0) + 1);
    return seen.get(key) === 1 ? key : `${key} (${seen.get(key)})`;
  });
};

export type SameDay = {
  id: number;
  committeeId: number;
  committee: string;
  startTime: string | null;
};

/**
 * The meeting that a set of minutes is of, among those held on the day at its head: the one whose committee is named
 * there. "Council" is in every heading, as part of the council's own name, so the committee whose papers these are comes
 * first, and then the longest name. Two meetings of one committee on a day are told apart by the time.
 */
export function meetingOf(head: MinutesHead, sameDay: SameDay[], committeeId: number): number | null {
  const named = sameDay.filter((m) => likeness(m.committee, [head.words]) >= 0.8);
  const choice = named.length ? named : sameDay.filter((m) => m.committeeId === committeeId);
  const best = choice.find((m) => m.committeeId === committeeId) ?? [...choice].sort((a, b) => b.committee.length - a.committee.length)[0];
  if (!best) return null;
  const twice = choice.filter((m) => m.committeeId === best.committeeId);
  if (twice.length === 1) return best.id;
  const then = twice.filter((m) => m.startTime === head.time);
  return then.length === 1 ? then[0].id : null;
}

interface AgendaItem {
  title: string;
  text: string | null;
  papers: string[];
}

/** Puts each minute, or each decision, with the item its title is most like. The key is the item's place on the agenda. */
export function placeOnAgenda(items: AgendaItem[], list: PublishedDecision[]): { byItem: Map<number, string>; unplaced: number } {
  const { minutes, before, unplaced } = matchValeMinutes(
    items.map((i, n) => ({ key: String(n), number: String(n), title: i.title, text: i.text, documents: i.papers.map((title) => ({ title, url: "" })) })),
    list.map((m) => ({ number: "", ...m })),
  );
  const byItem = new Map<number, string>();
  for (const n of items.keys()) {
    const words = [before.get(String(n)), minutes.get(String(n))].filter(Boolean).join("\n\n");
    if (words) byItem.set(n, words);
  }
  return { byItem, unplaced: unplaced.length };
}

type Minuted = {
  title: string;
  minutes: string | null;
};

/** What was decided on an item: from its minute, or else as the council told it before the minutes were out. */
export function cmisDecision(item: Minuted, told: string | null): string | null {
  const set = item.minutes ? resolvedPart(item.minutes) : null;
  return decisionOf({ title: item.title, minutes: set ? null : item.minutes, decision: set ?? told });
}

/** A decision held that isn't from the minute held, so the council told it before the minutes were out. */
export const toldBefore = (item: Minuted, held: string | undefined): string | null => (held && held !== cmisDecision(item, null) ? held : null);

/** A PDF's words: none where it has none to read, as a scan or another kind of file, and null where it couldn't be fetched. */
async function readPdf(url: string): Promise<string | null> {
  const b = await fetchBytes(url);
  if (!b.ok) return null;
  if (!(b.bytes[0] === 0x25 && b.bytes[1] === 0x50 && b.bytes[2] === 0x44 && b.bytes[3] === 0x46)) return "";
  return pdfText(b.bytes).then(
    (text) => text.replace(/[ \t]+\n/g, "\n"),
    () => "",
  );
}

interface Reading {
  items: CmisItem[];
  /** Papers for the whole meeting. */
  papers: CmisPaper[];
  attended: CmisAttendee[];
  /** What the council says was decided, in a paper of its own. Null where there is none. */
  told: PublishedDecision[] | null;
  /** Changes when anything read from the page does. */
  mark: string;
}

/**
 * Everything on a meeting's own page. When any part of it can't be read, all of it waits for another night: part of a
 * list is never taken for the whole. `before` is the mark of the last reading.
 */
async function readMeeting(url: string, before: string | null): Promise<Reading | "unchanged" | "unread"> {
  const r = await fetchText(url, { fresh: true });
  const page = r.ok ? parseCmisMeetingPage(r.text, r.url) : null;
  if (!page) return "unread";
  const attended = new Map(page.attendance.map((a) => [a.id, a]));
  for (const m of page.more) {
    const next = await fetchText(m.url, { fresh: true });
    if (!next.ok) return "unread";
    for (const a of parseCmisAttendance(next.text, next.url).attendance) if (a.status === m.status && !attended.has(a.id)) attended.set(a.id, a);
  }
  // An address says how to show a document too, so only what names the document counts.
  const mark = `${READER}-${sha1(JSON.stringify([page.items, page.papers, [...attended.values()]], (k, v) => (k === "url" ? undefined : v)))}`;
  if (mark === before) return "unchanged";

  let items = page.items;
  const agenda = items.length ? null : agendaAmong(page.papers);
  if (agenda) {
    const text = await readPdf(agenda.url);
    if (text === null) return "unread";
    items = itemsOnAgenda(text);
  }
  const placed = placePapers(items.length ? items : itemsFromPapers(page.papers), page.papers);
  const paper = placed.papers.find((p) => DECISION_PAPER.test(p.title));
  const told = paper ? await readPdf(paper.url) : null;
  if (paper && told === null) return "unread";
  return { ...placed, attended: [...attended.values()], told: told === null ? null : readDecisionPaper(told, placed.items.map((i) => i.title)), mark };
}

const onAgenda = (items: CmisItem[]): AgendaItem[] => items.map((i) => ({ title: i.title, text: i.text, papers: i.papers.map((p) => p.title) }));

type Row = {
  id: number;
  url: string;
  date: string;
  mark: string | null;
  /** We hold its agenda. */
  held: boolean;
};

/** What came of reading a set of minutes. It is read again when the page of the meeting it is of has changed. */
interface MinutesRead {
  /** The meeting it is of, or 0 where that isn't one we list. */
  of: number;
  /** The mark of that meeting's page at the time, null where it hadn't been read yet. */
  mark: string | null;
  /** The day of the meeting it was a paper for, where its minutes are the ones held. */
  held?: string;
}

interface State {
  reader: string;
  /** By the paper's id. */
  minutes: Record<string, MinutesRead>;
  /** Reports with no words to read. */
  wordless: number[];
}

const stateKey = (council: string) => `cmis-papers:${council}`;

async function store(ctx: JobContext, council: string, row: Row, read: Reading, known: ReadonlySet<number>): Promise<void> {
  const ofMeeting = and(eq(agendaItems.councilId, council), eq(agendaItems.meetingId, row.id));
  const heldItems = await ctx.db.select({ id: agendaItems.id, title: agendaItems.title, minutes: agendaItems.minutes }).from(agendaItems).where(ofMeeting).orderBy(agendaItems.seq);
  const heldPapers = await ctx.db.select({ id: documents.id, url: documents.url }).from(documents).where(and(eq(documents.councilId, council), eq(documents.meetingId, row.id), ne(documents.id, row.id * BLOCK)));
  const heldDecisions = new Map((await ctx.db.select({ item: decisions.agendaItemId, text: decisions.text }).from(decisions).where(and(eq(decisions.councilId, council), eq(decisions.meetingId, row.id)))).map((d) => [d.item, d.text]));
  const before = new Map(heldItems.map((i) => [i.id, i]));

  const keys = itemKeys(heldItems.map((i) => i.title));
  const ids = giveIds(row.id, itemKeys(read.items.map((i) => i.title)), new Map(heldItems.map((i, n) => [keys[n], i.id])));
  const itemRows = read.items.map((i, n) => ({ councilId: council, id: ids[n], meetingId: row.id, seq: n + 1, number: i.number, title: i.title, agendaText: i.text }));

  const papers = [...read.items.flatMap((i, n) => i.papers.map((p) => ({ ...p, agendaItemId: ids[n] as number | null }))), ...read.papers.map((p) => ({ ...p, agendaItemId: null }))].filter((p, n, all) => all.findIndex((x) => x.key === p.key) === n);
  const paperIds = giveIds(row.id, papers.map((p) => p.key), new Map(heldPapers.map((p) => [paperKey(p.url), p.id])));
  const paperRows = papers.map((p, n) => ({ councilId: council, id: paperIds[n], meetingId: row.id, agendaItemId: p.agendaItemId, title: p.title, url: p.url }));

  const told = read.told && placeOnAgenda(onAgenda(read.items), read.told);
  if (told?.unplaced) ctx.count("decisionsUnplaced", told.unplaced);
  const decided = itemRows.flatMap((i, n) => {
    const was = before.get(i.id);
    const text = cmisDecision({ title: i.title, minutes: was?.minutes ?? null }, told ? (told.byItem.get(n) ?? null) : was ? toldBefore(was, heldDecisions.get(i.id)) : null);
    return text ? [{ councilId: council, meetingId: row.id, agendaItemId: i.id, text }] : [];
  });
  const came = read.attended.filter((a) => known.has(a.id));

  await ctx.db.transaction(async (tx) => {
    // The minutes are another paper's, so they stay with the items they were put with.
    await tx.delete(agendaItems).where(and(ofMeeting, ids.length ? notInArray(agendaItems.id, ids) : undefined));
    if (itemRows.length)
      await tx
        .insert(agendaItems)
        .values(itemRows)
        .onConflictDoUpdate({ target: [agendaItems.councilId, agendaItems.id], set: { seq: sql`excluded.seq`, number: sql`excluded.number`, title: sql`excluded.title`, agendaText: sql`excluded.agenda_text` } });
    await tx.delete(documents).where(and(eq(documents.councilId, council), eq(documents.meetingId, row.id), notInArray(documents.id, [row.id * BLOCK, ...paperIds])));
    if (paperRows.length)
      await tx
        .insert(documents)
        .values(paperRows)
        .onConflictDoUpdate({ target: [documents.councilId, documents.id], set: { agendaItemId: sql`excluded.agenda_item_id`, title: sql`excluded.title`, url: sql`excluded.url` } });
    if (came.length) {
      await tx.delete(attendance).where(and(eq(attendance.councilId, council), eq(attendance.meetingId, row.id)));
      await tx.insert(attendance).values(came.map((a) => ({ councilId: council, meetingId: row.id, councillorId: a.id, status: a.status })));
    }
    await tx.delete(decisions).where(and(eq(decisions.councilId, council), eq(decisions.meetingId, row.id)));
    if (decided.length) await tx.insert(decisions).values(decided);
    await tx
      .update(meetings)
      .set({ agendaPublished: itemRows.length > 0 || read.papers.some((p) => /\bagenda\b/i.test(p.title)), ...(told ? { decisionsPublished: told.byItem.size > 0 } : {}), detailHash: read.mark, detailFetchedAt: new Date() })
      .where(and(eq(meetings.councilId, council), eq(meetings.id, row.id)));
  });
  ctx.count("items", itemRows.length);
  ctx.count("papers", paperRows.length);
  ctx.count("attendance", came.length);
  ctx.count("decisions", decided.length);
  ctx.touched.add(`meeting:${council}:${row.id}`);
}

/** 1. Each meeting's own page: the past two months' and the next month's every night, then those not read yet, newest first. */
async function readPages(ctx: JobContext, council: string, from: string, limit: number): Promise<string | null> {
  const now = today();
  const near = sql`m.date between ${addDays(now, -NEAR_DAYS)}::date and ${addDays(now, 30)}::date`;
  const todo = await ctx.db.execute<Row>(sql`
    select m.id, m.source_url as url, m.date::text as date, m.detail_hash as mark, exists (select 1 from agenda_items a where a.council_id = m.council_id and a.meeting_id = m.id) as held from meetings m
    where m.council_id = ${council} and m.source_url is not null and not m.cancelled and m.date between ${from}::date and ${addDays(now, 30)}::date
      and (${near} or m.detail_fetched_at is null or m.detail_hash is null or m.detail_hash not like ${`${READER}-%`} or ${ctx.args.force === true})
    order by ${near} desc, m.date desc, m.id desc limit ${limit}`);
  const known = new Set((await ctx.db.select({ id: councillors.id }).from(councillors).where(eq(councillors.councilId, council))).map((c) => c.id));
  let unread = 0;
  let answered = false;
  await mapLimit([...todo], 2, async (row) => {
    if (!answered && unread >= GIVE_UP_AFTER) return;
    const read = await readMeeting(row.url, ctx.args.force === true ? null : row.mark);
    if (read === "unread") {
      unread++;
      return;
    }
    answered = true;
    if (read === "unchanged") {
      // Not stamped again: `detail_fetched_at` is when what we hold last changed, and the emails and the open data go by it.
      ctx.count("unchanged");
      return;
    }
    // An agenda that has gone from the page doesn't empty the one held.
    if (!read.items.length && row.held) {
      ctx.count("keptAsHeld");
      return;
    }
    await store(ctx, council, row, read, known);
    ctx.count("meetings");
  });
  if (unread) ctx.count("pagesUnread", unread);
  ctx.log(`${council}: ${todo.length} meetings to check, ${unread} of them could not be read`);
  return unread * 4 > todo.length && (unread > 5 || unread === todo.length) ? `${council}: ${unread} of ${todo.length} meetings could not be read` : null;
}

/**
 * Whether one paper's minutes of a meeting take the place of another's. The fuller set stands, whichever came first. Of two
 * as full, the paper of the later meeting is the correction.
 */
export const replaces = (found: { items: number; date: string }, held: { items: number; date: string }): boolean =>
  found.items === held.items ? found.date >= held.date : found.items > held.items;

type MinutesOf = {
  id: number;
  url: string;
  title: string;
  date: string;
  committeeId: number;
};

/** The meetings held on a day. */
const onDay = (ctx: JobContext, council: string, day: string) =>
  ctx.db.execute<SameDay>(sql`
    select m.id, m.committee_id as "committeeId", c.name_en as committee, m.start_time as "startTime"
    from meetings m join committees c on c.council_id = m.council_id and c.id = m.committee_id
    where m.council_id = ${council} and m.date = ${day}::date and not m.cancelled`);

/**
 * 2. The minutes among those papers, each read once and put with the meeting they are of. `late` is the emails' list, for a
 * council whose papers were read the night before too.
 */
async function readMinutes(ctx: JobContext, council: string, state: State, late: Awaited<ReturnType<typeof lateMinutes>>): Promise<void> {
  const papers = await ctx.db.execute<MinutesOf>(sql`
    select d.id, d.url, d.title, m.date::text as date, m.committee_id as "committeeId"
    from documents d join meetings m on m.council_id = d.council_id and m.id = d.meeting_id
    where d.council_id = ${council} and d.id % ${BLOCK} <> 0 and d.title ~* ${MINUTES} and d.title !~* ${`${PRIVATE}|${PART_ONLY}`} order by m.date desc, d.id`);
  const marks = new Map((await ctx.db.select({ id: meetings.id, mark: meetings.detailHash }).from(meetings).where(eq(meetings.councilId, council))).map((m) => [m.id, m.mark]));
  const due = [...papers].filter(({ id }) => ((was) => !was || (was.of > 0 && was.mark !== marks.get(was.of)))(state.minutes[id]));

  for (const p of due.slice(0, MINUTES_A_NIGHT)) {
    const text = await readPdf(p.url);
    if (text === null) {
      ctx.count("minutesUnread");
      continue;
    }
    const head = minutesHead(text);
    if (new RegExp(PART_ONLY, "i").test(head.words)) {
      state.minutes[p.id] = { of: 0, mark: null };
      ctx.count("partsOfMinutes");
      continue;
    }
    const day = head.date ?? dayIn(p.title);
    const id = day ? meetingOf(head, [...(await onDay(ctx, council, day))], p.committeeId) : null;
    const mark = id === null ? null : (marks.get(id) ?? null);
    state.minutes[p.id] = { of: id ?? 0, mark };
    if (id === null) {
      ctx.count("minutesOfNoMeeting");
      continue;
    }
    if (mark === null) {
      // The meeting's own page comes first, on one of the next few nights.
      ctx.count("minutesWaiting");
      continue;
    }
    const items = await ctx.db.execute<Minuted & { id: number; text: string | null; papers: string[] }>(sql`
      select a.id, a.title, a.agenda_text as text, a.minutes, coalesce((select json_agg(d.title) from documents d where d.council_id = a.council_id and d.agenda_item_id = a.id), '[]'::json) as papers
      from agenda_items a where a.council_id = ${council} and a.meeting_id = ${id} order by a.seq`);
    const list = readMinutesPaper(text, items.map((i) => i.title));
    const { byItem, unplaced } = placeOnAgenda([...items], list);
    if (unplaced) ctx.count("minutesUnplaced", unplaced);
    // Half of them or more without an item: these are another meeting's, or the council has changed how it sets them out.
    if (unplaced * 2 >= list.length) {
      ctx.count("minutesThatFitNoAgenda");
      continue;
    }
    const other = Object.entries(state.minutes).find(([paper, m]) => m.of === id && m.held && paper !== String(p.id))?.[1];
    if (other && !replaces({ items: byItem.size, date: p.date }, { items: items.filter((i) => i.minutes).length, date: other.held! })) {
      ctx.count("minutesHeldAlready");
      continue;
    }
    const ofMeeting = and(eq(decisions.councilId, council), eq(decisions.meetingId, id));
    const held = new Map((await ctx.db.select({ item: decisions.agendaItemId, text: decisions.text }).from(decisions).where(ofMeeting)).map((d) => [d.item, d.text]));
    const decided = items.flatMap((i, n) => {
      const decision = cmisDecision({ title: i.title, minutes: byItem.get(n) ?? null }, toldBefore(i, held.get(i.id)));
      return decision ? [{ councilId: council, meetingId: id, agendaItemId: i.id, text: decision }] : [];
    });
    await ctx.db.transaction(async (tx) => {
      for (const [n, i] of items.entries()) await tx.update(agendaItems).set({ minutes: byItem.get(n) ?? null }).where(and(eq(agendaItems.councilId, council), eq(agendaItems.id, i.id)));
      await tx.delete(decisions).where(ofMeeting);
      if (decided.length) await tx.insert(decisions).values(decided);
      const minutes = { councilId: council, id: id * BLOCK, meetingId: id, agendaItemId: null, title: "Minutes", url: p.url };
      await tx.insert(documents).values(minutes).onConflictDoUpdate({ target: [documents.councilId, documents.id], set: { url: p.url } });
      await tx.update(meetings).set({ minutesPublished: true, detailFetchedAt: new Date() }).where(and(eq(meetings.councilId, council), eq(meetings.id, id)));
    });
    for (const m of Object.values(state.minutes)) if (m.of === id) delete m.held;
    state.minutes[p.id].held = p.date;
    ctx.count("minuted");
    if (day && !items.some((i) => i.minutes)) {
      if (day < addDays(today(), -NIGHTLY_DAYS)) ctx.count("lateMinutes");
      // Among the papers of a meeting whose page is no longer read each night, they had been out for some time.
      await late?.changed(council, { id, date: day }, p.date >= addDays(today(), -NEAR_DAYS));
    }
    ctx.count("decisions", decided.length);
    ctx.touched.add(`meeting:${council}:${id}`);
  }
}

/** 3. The words of the reports, for the meetings that get a summary or a preview. Each item's own report comes before its appendices. */
async function readReports(ctx: JobContext, council: string, state: State, reportsFrom: string): Promise<void> {
  const now = today();
  const todo = await ctx.db.execute<{ id: number; url: string; meeting: number }>(sql`
    select id, url, meeting from (
      select d.id, d.url, d.text, m.date, m.id as meeting, row_number() over (partition by m.id order by d.title ~* '^appendi', a.seq, d.id) as place
      from documents d
      join agenda_items a on a.council_id = d.council_id and a.id = d.agenda_item_id
      join meetings m on m.council_id = d.council_id and m.id = d.meeting_id
      join committees c on c.council_id = m.council_id and c.id = m.committee_id
      where d.council_id = ${council} and not m.cancelled and c.kind in ${[...SUMMARISED_KINDS]} and d.title !~* ${MINUTES}
        and m.date between ${reportsFrom}::date and ${addDays(now, 30)}::date and (m.minutes_published or m.date >= ${addDays(now, -60)}::date)
    ) x where place <= ${MAX_DOCS_PER_MEETING} and text is null order by date desc, meeting, place`);
  const grew = new Set<number>();
  await mapLimit([...todo].filter((d) => !state.wordless.includes(d.id)).slice(0, REPORTS_A_NIGHT), 2, async (d) => {
    const text = (await readPdf(d.url))?.trim();
    if (text === undefined) {
      ctx.count("reportsUnread");
      return;
    }
    if (!text) {
      state.wordless.push(d.id);
      return;
    }
    await ctx.db
      .update(documents)
      .set({ text: text.slice(0, MAX_DOC_CHARS), pages: (text.match(/\f/g)?.length ?? 0) + 1 })
      .where(and(eq(documents.councilId, council), eq(documents.id, d.id)));
    grew.add(d.meeting);
    ctx.count("reportsRead");
  });
  // A report can be read nights after its meeting's page, and only now can a summary or an alert use its words.
  if (grew.size) await ctx.db.update(meetings).set({ detailFetchedAt: new Date() }).where(and(eq(meetings.councilId, council), inArray(meetings.id, [...grew])));
}

/** Reads the latest meetings and says what it found. Counts only, never a title or a name: the log is public. */
async function look(ctx: JobContext, council: string, limit: number): Promise<void> {
  const rows = await ctx.db.execute<Row & { seats: number | null }>(sql`
    select m.id, m.source_url as url, m.date::text as date, null as mark, false as held,
      case when c.kind = 'council' then (select count(*)::int from councillors p where p.council_id = m.council_id and p.current) end as seats
    from meetings m join committees c on c.council_id = m.council_id and c.id = m.committee_id
    where m.council_id = ${council} and m.source_url is not null and not m.cancelled and m.date <= ${addDays(today(), 14)}::date order by m.date desc, m.id desc limit ${limit}`);
  const read = new Map<number, Reading>();
  const dates = new Map(rows.map((r) => [r.id, r.date]));
  let unread = 0;
  await mapLimit([...rows], 2, async (row) => {
    const r = await readMeeting(row.url, null);
    if (typeof r === "string") unread++;
    else read.set(row.id, r);
  });
  const all = [...read.values()];
  const items = all.flatMap((r) => r.items);
  const with_ = <T,>(list: T[], f: (r: T) => boolean) => list.filter(f).length;
  ctx.log(`${council}: ${rows.length} pages, ${unread} not read, ${with_(all, (r) => r.items.length > 0)} with items, ${with_(all, (r) => !r.items.length && r.papers.length > 0)} with papers and no items, ${with_(all, (r) => !r.items.length && !r.papers.length)} with neither`);
  ctx.log(`${council}: ${items.length} items, ${items.filter((i) => i.papers.length).length} of them with a paper, ${items.filter((i) => i.title.length > 200).length} with a title over 200 letters; ${items.flatMap((i) => i.papers).length} papers under items and ${all.flatMap((r) => r.papers).length} for the whole meeting`);
  const status = (r: Reading, s: CmisAttendee["status"]) => r.attended.filter((a) => a.status === s).length;
  const past = [...read].filter(([id]) => dates.get(id)! < today()).map(([, r]) => r);
  ctx.log(`${council}: of ${past.length} meetings held, ${with_(past, (r) => status(r, "present") > 0)} say who came, ${with_(past, (r) => status(r, "apologies") > 0)} who sent apologies, ${with_(past, (r) => status(r, "absent") > 0)} who was absent, ${with_(past, (r) => status(r, "in_attendance") > 0)} who else came`);
  const full = rows.filter((r) => r.seats && read.get(r.id)?.attended.length).map((r) => ({ id: r.id, missing: Number(r.seats) - (["present", "apologies", "absent"] as const).reduce((n, s) => n + status(read.get(r.id)!, s), 0) }));
  ctx.log(`${council}: at ${full.length} meetings of the full council, those present, away and sending apologies add up to every seat at ${with_(full, (m) => m.missing === 0)}`);
  for (const m of full.filter((m) => m.missing !== 0)) ctx.log(`${council}: meeting ${m.id} is ${m.missing} short of the council's seats`);
  const again = rows.find((r) => read.get(r.id)?.items.length);
  const second = again ? await readMeeting(again.url, null) : "unread";
  if (typeof second !== "string") ctx.log(`${council}: a page read twice gives ${second.mark === read.get(again!.id)!.mark ? "the same" : "a DIFFERENT"} mark`);
  const told = all.filter((r) => r.told).map((r) => ({ n: r.told!.length, unplaced: placeOnAgenda(onAgenda(r.items), r.told!).unplaced }));
  ctx.log(`${council}: ${told.length} papers of decisions, with ${told.map((t) => `${t.n} decisions (${t.unplaced} fit no item)`).join(", ")}`);

  const committeeOf = new Map((await ctx.db.execute<{ id: number; c: number }>(sql`select id, committee_id as c from meetings where council_id = ${council}`)).map((m) => [m.id, m.c]));
  const papers = [...read].flatMap(([id, r]) => [...r.items.flatMap((i) => i.papers), ...r.papers].filter((p) => areMinutes(p.title)).map((p) => ({ ...p, committeeId: committeeOf.get(id)! })));
  const n = { parts: 0, undated: 0, noMeeting: 0, elsewhere: 0 };
  const fits: string[] = [];
  await mapLimit(papers, 2, async (p) => {
    const text = await readPdf(p.url);
    const head = minutesHead(text ?? "");
    const day = head.date ?? dayIn(p.title);
    const id = day ? meetingOf(head, [...(await onDay(ctx, council, day))], p.committeeId) : null;
    if (new RegExp(PART_ONLY, "i").test(head.words)) n.parts++;
    else if (!day) n.undated++;
    else if (id === null) n.noMeeting++;
    else if (!read.has(id)) n.elsewhere++;
    else {
      const agenda = onAgenda(read.get(id)!.items);
      const list = readMinutesPaper(text!, agenda.map((i) => i.title));
      const { byItem, unplaced } = placeOnAgenda(agenda, list);
      const decided = agenda.filter((i, k) => cmisDecision({ title: i.title, minutes: byItem.get(k) ?? null }, null)).length;
      fits.push(`${id}: ${list.length} minutes, ${unplaced} unplaced, ${byItem.size} of ${agenda.length} items, ${decided} decided`);
    }
  });
  ctx.log(`${council}: ${papers.length} sets of minutes among the papers; ${n.parts} of them a part only, ${n.undated} with no date, ${n.noMeeting} of no meeting we list, ${n.elsewhere} of a meeting not read here`);
  for (const f of fits) ctx.log(`${council}: ${f}`);
}

export const cmisPapersJob: Job = {
  name: "cmis-papers",
  description: "Agendas, papers, attendance, decisions and minutes of the councils on CMIS that we may read",
  async run(ctx) {
    const only = argString(ctx.args, "council");
    const list = CMIS_COUNCILS.filter((c) => READS.has(c.id) && (!only || c.id === only)).map((c) => c.id);
    if (!list.length) throw new Error("cmis-papers reads only the councils in READS: Norwich and Warwick");
    const reportsFrom = addDays(today(), -365);
    const problems: string[] = [];
    const late = ctx.args.dry === true ? null : await lateMinutes(ctx);
    await mapLimit(list, 2, async (council) => {
      if (ctx.args.dry === true) return look(ctx, council, argNumber(ctx.args, "limit") ?? 40);
      const held = await ctx.getState<State>(stateKey(council));
      const state: State = held?.reader === READER && ctx.args.force !== true ? held : { reader: READER, minutes: {}, wordless: [] };
      const trouble = await readPages(ctx, council, argString(ctx.args, "from") ?? "2022-05-01", argNumber(ctx.args, "limit") ?? 150);
      if (trouble) {
        problems.push(trouble);
        return;
      }
      await readMinutes(ctx, council, state, state === held ? late : null);
      // Past meetings are read without their reports, and get no summary (Owen, 13 December 2026).
      await ctx.setState(noReportsKey(council), reportsFrom);
      await readReports(ctx, council, state, reportsFrom);
      await ctx.setState(stateKey(council), state);
    });
    if (ctx.stats.meetings || ctx.stats.minuted) ctx.touched.add("meetings").add("councillors");
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
