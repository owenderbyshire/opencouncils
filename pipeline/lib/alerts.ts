/**
 * What is new for a reader of our emails: agenda items that mention a word they watch for, items on a subject they
 * follow, and meetings of their councils. The same-day alerts and the weekly email both use it.
 *
 * News goes by when a meeting's record last changed, not by when it met, because minutes come out weeks later, and now
 * and then months later (pipeline/lib/late-minutes.ts). An item can be news three times: on an agenda, when its minutes
 * are published, and when they record a decision.
 */
import { sql, type SQL } from "drizzle-orm";
import { isInitials } from "../../src/lib/email/choices";
import { mainMeeting } from "../../src/lib/main-committees";
import { decidedSomething, isListedDecision } from "../../src/lib/meeting-record";
import { notAMeeting } from "../../src/lib/not-meetings";
import { typedForms } from "../../src/lib/search-words";
import type { JobContext } from "./job";
import { LATE_KEY, NIGHTLY_DAYS } from "./late-minutes";

/** Between the words of a phrase: any spaces, or a hyphen or dash, so "by election" finds "by-election" and the other way about. */
const GAP = "[\\s\\u2010-\\u2015-]+";

/**
 * A watched word or phrase as a regular expression that Postgres and JavaScript read alike. The last word may be plural
 * or singular, and an apostrophe may be straight, curly or missing. Initials may only take an "s" ("HMOs").
 */
function pattern(phrase: string): string {
  if (isInitials(phrase)) return `${phrase}s?`;
  const words = phrase.split(/[\s\u2010-\u2015-]+/).filter(Boolean);
  const plain = (w: string) => w.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&").replace(/['\u2019]/g, "['\\u2019]?");
  const last = typedForms(words.pop() ?? "").map(plain);
  return [...words.map(plain), last.length > 1 ? `(?:${last.join("|")})` : last[0]].join(GAP);
}

/** The phrase as whole words, for Postgres. */
export const pgPattern = (phrase: string): string => `(^|[^[:alnum:]_])${pattern(phrase)}([^[:alnum:]_]|$)`;

/** The same match in JavaScript, for picking out the words around it. */
export const jsPattern = (phrase: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}_])${pattern(phrase)}(?![\\p{L}\\p{N}_])`, isInitials(phrase) ? "u" : "iu");

/** Whether a column holds the phrase. Initials count in capitals only: "SEND" is not "send". */
const holds = (column: string, phrase: string): SQL => sql`${sql.raw(column)} ${sql.raw(isInitials(phrase) ? "~" : "~*")} ${pgPattern(phrase)}`;

/** Two readers who typed the same word with different capitals share one search, unless the capitals matter. */
export const wordKey = (word: string): string => (isInitials(word) ? word : word.toLowerCase());

/** About 200 characters around the first match, on word boundaries. */
export function snippet(text: string | null | undefined, re: RegExp, width = 100): string | null {
  if (!text) return null;
  const flat = text.replace(/\s+/g, " ");
  const m = re.exec(flat);
  if (!m) return null;
  let a = Math.max(0, m.index - width);
  let b = Math.min(flat.length, m.index + m[0].length + width);
  if (a > 0) a = flat.indexOf(" ", a) + 1 || a;
  if (b < flat.length) b = flat.lastIndexOf(" ", b) > m.index ? flat.lastIndexOf(" ", b) : b;
  return `${a > 0 ? "…" : ""}${flat.slice(a, b).trim()}${b < flat.length ? "…" : ""}`;
}

const within = (column: string, councils: readonly string[]) =>
  councils.length ? sql`and ${sql.raw(column)} in (${sql.join(councils.map((c) => sql`${c}`), sql`, `)})` : sql``;

/** When each council's records were first read, with three days for that to end. What was there by then isn't news. */
const firstRead = (councils: readonly string[]): SQL =>
  sql`(select council_id, min(detail_fetched_at) + interval '3 days' as until from meetings where true ${within("council_id", councils)} group by council_id)`;

/** The older meetings whose record changed at last (pipeline/lib/late-minutes.ts). */
const LATE = sql`(
  select split_part(late, ':', 1), split_part(late, ':', 2)::int from pipeline_state s, jsonb_object_keys(s.value->'found') late where s.key = ${LATE_KEY}
)`;

/** Whether a meeting `m`, at a council first read at `f`, can be news on `today`. One still to come always can. */
const canBeNews = (today: string): SQL => sql`(m.date >= ${today}::date or m.detail_fetched_at > f.until)
  and (m.date >= ${today}::date - ${NIGHTLY_DAYS}::int or (m.council_id, m.id) in ${LATE})`;

export type Stage = "agenda" | "minutes" | "decided";

export type Item = {
  councilId: string;
  meetingId: number;
  itemId: number;
  date: string;
  /** When the meeting's record last changed, in milliseconds. */
  changed: number;
  stage: Stage;
};

/** The agenda items `named` picks out, at meetings whose record has changed since `since`, by date. */
async function items(ctx: JobContext, named: SQL, councils: readonly string[], since: number, today: string): Promise<Item[]> {
  const found = await ctx.db.execute<Item>(sql`
    with recent as materialized (
      select m.council_id, m.id, m.date, m.detail_fetched_at as changed
      from meetings m join ${firstRead(councils)} f on f.council_id = m.council_id
      where not m.cancelled and ${canBeNews(today)}
        and m.detail_fetched_at >= ${new Date(since).toISOString()}::timestamptz ${within("m.council_id", councils)}
    ), items as materialized (
      select a.council_id, a.id, a.meeting_id, r.date, r.changed, a.title, a.agenda_text, a.minutes
      from recent r join agenda_items a on a.council_id = r.council_id and a.meeting_id = r.id where not a.is_restricted
    ), named as (${named})
    select i.council_id as "councilId", i.meeting_id as "meetingId", i.id as "itemId", i.date::text as date,
      extract(epoch from i.changed)::float8 * 1000 as changed,
      case when exists (select 1 from decisions d where d.council_id = i.council_id and d.agenda_item_id = i.id) then 'decided'
        when i.minutes is not null then 'minutes' else 'agenda' end as stage
    from named n join items i on i.council_id = n.council_id and i.id = n.id
    order by i.date, i.council_id, i.id`);
  return [...found];
}

/** Items that mention a word or phrase in their title, agenda text or minutes, or in one of their papers. No councils means every council. */
export const itemsMentioning = (ctx: JobContext, phrase: string, councils: readonly string[], since: number, today: string) =>
  items(
    ctx,
    // "offset 0" makes Postgres pick out the recent papers before it reads any. Left alone it reads every paper held first.
    sql`select council_id, id from items where ${holds("title", phrase)} or ${holds("agenda_text", phrase)} or ${holds("minutes", phrase)}
      union
      select council_id, id from (
        select d.council_id, d.agenda_item_id as id, d.title, d.text
        from recent r join documents d on d.council_id = r.council_id and d.meeting_id = r.id where d.agenda_item_id is not null offset 0
      ) papers where ${holds("title", phrase)} or ${holds("text", phrase)}`,
    councils,
    since,
    today,
  );

/** Items on one of the site's subjects (data/curated/topics.ts), from every council. */
export const itemsOnTopic = (ctx: JobContext, slug: string, since: number, today: string) =>
  items(
    ctx,
    sql`select s.council_id, s.agenda_item_id as id from recent r join search_items s on s.council_id = r.council_id and s.meeting_id = r.id where ${slug} = any(s.topics)`,
    [],
    since,
    today,
  );

/** Whether an item is news to someone last told at `since`: a meeting already held whose minutes aren't out is not, unless it met since then. */
export const isNews = (i: Item, since: number, sinceDay: string): boolean => i.changed >= since && (i.stage !== "agenda" || i.date >= sinceDay);

/** The items in the order to keep them when there is room for only some: the next still to come and the latest past, turn about. */
export function nearestFirst(found: readonly Item[], today: string): Item[] {
  const byDate = [...found].sort((a, b) => a.date.localeCompare(b.date));
  const next = byDate.filter((i) => i.date >= today);
  const past = byDate.filter((i) => i.date < today).reverse();
  return next.length > past.length ? next.flatMap((i, n) => (past[n] ? [i, past[n]] : [i])) : past.flatMap((i, n) => (next[n] ? [next[n], i] : [i]));
}

export type ItemDetail = {
  title: string;
  committeeEn: string;
  committeeCy: string | null;
  headlineEn: string | null;
  headlineCy: string | null;
  decidedEn: string | null;
  decidedCy: string | null;
  /** The recorded decision, in the council's words. */
  decision: string | null;
  /** The words around the one watched for, where neither the title nor the lines above hold it. */
  found: string | null;
  /** The paper `found` comes from, when it isn't in the agenda or the minutes. */
  paper: string | null;
};

export const idOf = (i: { councilId: string; itemId: number }) => `${i.councilId}:${i.itemId}`;

/** What an email shows of each item. With a word, also where it was found. */
export async function detailsOf(ctx: JobContext, wanted: readonly Item[], phrase: string | null): Promise<Map<string, ItemDetail>> {
  if (!wanted.length) return new Map();
  type Row = Omit<ItemDetail, "found"> & { councilId: string; itemId: number; agendaText: string | null; minutes: string | null; paperText: string | null };
  const list = await ctx.db.execute<Row>(sql`
    select a.council_id as "councilId", a.id as "itemId", a.title, a.agenda_text as "agendaText", a.minutes,
      c.name_en as "committeeEn", c.name_cy as "committeeCy", s.headline_en as "headlineEn", s.headline_cy as "headlineCy",
      s.decided_en as "decidedEn", s.decided_cy as "decidedCy", d.text as decision, p.title as paper, p.text as "paperText"
    from agenda_items a
    join meetings m on m.council_id = a.council_id and m.id = a.meeting_id
    join committees c on c.council_id = m.council_id and c.id = m.committee_id
    left join search_items s on s.council_id = a.council_id and s.agenda_item_id = a.id
    left join decisions d on d.council_id = a.council_id and d.agenda_item_id = a.id
    left join lateral (${
      phrase
        ? sql`select x.title, x.text from documents x
            where x.council_id = a.council_id and x.meeting_id = a.meeting_id and x.agenda_item_id = a.id and (${holds("x.title", phrase)} or ${holds("x.text", phrase)})
            order by x.id limit 1`
        : sql`select null::text as title, null::text as text`
    }) p on true
    where (a.council_id, a.id) in (${sql.join(wanted.map((i) => sql`(${i.councilId}, ${i.itemId}::int)`), sql`, `)})`);
  const re = phrase ? jsPattern(phrase) : null;
  return new Map(
    [...list].map(({ councilId, itemId, agendaText, minutes, paper, paperText, ...d }) => {
      const shown = [d.title, d.headlineEn, d.decidedEn].some((t) => re && t && re.test(t));
      const own = re && !shown ? (snippet(minutes, re) ?? snippet(agendaText, re)) : null;
      const inPaper = re && !shown && !own ? (snippet(paperText, re) ?? (paper && re.test(paper) ? "" : null)) : null;
      return [idOf({ councilId, itemId }), { ...d, found: own ?? (inPaper || null), paper: inPaper === null ? null : paper }];
    }),
  );
}

const MAIN = mainMeeting(sql`c`);

export type DecidedMeeting = {
  meetingId: number;
  date: string;
  changed: number;
  committeeEn: string;
  committeeCy: string | null;
  /** The AI summary's opening, once there is one. */
  overviewEn: string | null;
  overviewCy: string | null;
  /** The items decided, by their agenda titles. What a meeting settles about itself, such as its chair, is left out. */
  titles: string[];
};

/**
 * A council's meetings whose decisions have come out since `since`, or whose summary has been written since then. The main
 * ones first (full Council, Cabinet, scrutiny, planning and, where there is no Cabinet, the committees that decide in its
 * place), as on the council's own page, then the newest. One that decided nothing is left out, by the same rule as there.
 */
export async function decidedMeetings(ctx: JobContext, council: string, since: number, today: string): Promise<DecidedMeeting[]> {
  const from = new Date(since).toISOString();
  const list = await ctx.db.execute<DecidedMeeting & { written: Array<string | null> | null }>(sql`
    select m.id as "meetingId", m.date::text as date, extract(epoch from greatest(m.detail_fetched_at, s.created_at))::float8 * 1000 as changed,
      c.name_en as "committeeEn", c.name_cy as "committeeCy", s.content->>'overviewEn' as "overviewEn", s.content->>'overviewCy' as "overviewCy",
      jsonb_path_query_array(s.content, '$.items[*].decidedEn') as written, d.titles
    from meetings m
    join ${firstRead([council])} f on f.council_id = m.council_id
    join committees c on c.council_id = m.council_id and c.id = m.committee_id
    left join lateral (
      select content, created_at from summaries
      where council_id = m.council_id and meeting_id = m.id and coalesce(content->>'mode', 'minutes') = 'minutes' order by created_at desc limit 1
    ) s on true
    join lateral (
      select coalesce(array_agg(a.title order by a.seq), '{}') as titles
      from decisions x join agenda_items a on a.council_id = x.council_id and a.id = x.agenda_item_id
      where x.council_id = m.council_id and x.meeting_id = m.id and not a.is_restricted
    ) d on true
    where m.council_id = ${council} and not m.cancelled and m.date <= ${today}::date and ${canBeNews(today)}
      and (m.detail_fetched_at >= ${from}::timestamptz or s.created_at >= ${from}::timestamptz)
    order by ${MAIN} desc, m.date desc, m.id desc`);
  return [...list].flatMap(({ written, titles, ...m }) => (decidedSomething(written ?? [], titles) ? [{ ...m, titles: titles.filter(isListedDecision) }] : []));
}

export type ComingMeeting = {
  meetingId: number;
  date: string;
  time: string | null;
  /** The council's own word for how the meeting stands (src/lib/meeting-status.ts). */
  status: string | null;
  committeeEn: string;
  committeeCy: string | null;
};

/** A council's meetings in the fortnight after `today`: the main ones first, then other committees, as on the council's own page. */
export async function comingMeetings(ctx: JobContext, council: string, today: string): Promise<ComingMeeting[]> {
  const list = await ctx.db.execute<ComingMeeting>(sql`
    select m.id as "meetingId", m.date::text as date, m.start_time as time, m.status, c.name_en as "committeeEn", c.name_cy as "committeeCy"
    from meetings m join committees c on c.council_id = m.council_id and c.id = m.committee_id
    where m.council_id = ${council} and not m.cancelled and not ${notAMeeting(sql`c`)}
      and m.date > ${today}::date and m.date <= ${today}::date + 14
    order by ${MAIN} desc, m.date, m.start_time nulls last, m.id`);
  return [...list];
}

/** Whether we read a council's agendas, or only the dates of its meetings. */
export async function agendasHeld(ctx: JobContext, council: string): Promise<boolean> {
  const [held] = await ctx.db.execute<{ held: boolean }>(sql`select exists (select 1 from agenda_items where council_id = ${council}) as held`);
  return held.held;
}

/** What the log of emails sent holds for a piece of news, so that nobody is shown it twice. */
export const itemKey = (i: Item) => `item:${i.councilId}:${i.itemId}:${i.stage}`;
export const meetingKey = (council: string, meetingId: number) => `summary:${council}:${meetingId}`;
