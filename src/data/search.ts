import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { CommitteeKind } from "@/db/schema";
import { ukToday } from "@/i18n/format";
import { isRoutineItem, tidyTitle } from "@/lib/agenda";
import { LIVE_COUNCILS, saidNo } from "@/lib/councils";
import { SPELLS, spellFor, type Spell } from "@/lib/lately";
import { leadMeeting, mainMeeting } from "@/lib/main-committees";
import { notAMeeting } from "@/lib/not-meetings";
import { searchText } from "@/lib/params";
import { cutLine } from "@/lib/search-cut";
import { asked, leavesOut, typedQuery, typedWords } from "@/lib/search-words";
import { ONLY_NOTES_SQL, SAYS_NONE_SQL } from "@/lib/summary";
import { timelineMonths } from "@/lib/timeline";
import { pickForWeek } from "@/lib/week";
import type { SQL } from "drizzle-orm";
import { getDb, offsetFor, one, PAGE_SIZE, rows, sql } from "./db";

/**
 * Search, topics and feeds across every council, from `search_items` (one row
 * per agenda item, rebuilt by the pipeline's `index` job).
 */

export interface ItemRow {
  councilId: string;
  agendaItemId: number;
  meetingId: number;
  date: string;
  committeeEn: string;
  committeeCy: string | null;
  committeeKind: CommitteeKind;
  title: string;
  headlineEn: string | null;
  headlineCy: string | null;
  decidedEn: string | null;
  decidedCy: string | null;
  decision: string | null;
  topics: string[];
  /** The words around a match in the item's text, with matches between [[ and ]] and "…" where it is cut. Search only. */
  snippet?: string | null;
  /** Whether they come from the AI summary rather than the council's own record. */
  snippetByAi?: boolean | null;
}

const ITEM_COLUMNS = sql`
  i.council_id as "councilId", i.agenda_item_id as "agendaItemId", i.meeting_id as "meetingId", i.date::text as date,
  c.name_en as "committeeEn", c.name_cy as "committeeCy", i.committee_kind as "committeeKind", i.title,
  i.headline_en as "headlineEn", i.headline_cy as "headlineCy", i.decided_en as "decidedEn", i.decided_cy as "decidedCy",
  i.decision, i.topics
`;
const ITEM_JOINS = sql`join committees c on c.council_id = i.council_id and c.id = i.committee_id`;

export interface ItemFilter {
  council?: string;
  topic?: string;
  committee?: number;
  /** Only items with a recorded decision or a summarised decision. */
  decidedOnly?: boolean;
  /** Only items with a plain-language headline and decision in both languages' source (English), so no raw minutes. */
  plainOnly?: boolean;
  /** Without the routine items every meeting has (apologies, declarations, minutes). */
  noRoutine?: boolean;
}

/**
 * The commonest routine items (see isRoutineItem in lib/agenda.ts), as a
 * Postgres regular expression on the title, so lists that page and count in
 * the database can leave them out.
 */
export const ROUTINE_TITLE_SQL =
  "^\\s*(item\\s+)?(\\d{1,3}[a-z]?(\\.\\d+)?[.):]?\\s*[-–:]?\\s*)?(apolog|ymddiheur|attendance and apologies|accept declarations|to receive (any )?declarations?|any (other )?items? (of business )?(that|which) the chair|declarations? of|disclosures? of|datgan|minutes?\\y|cofnod|urgent (items|business|matters)|any other business|exclusion of|gwahardd|date of (the )?next|matters arising|welcome|croeso|to (approve|confirm|receive|sign)\\y.*\\y(minutes|record)\\y)";

/** An item with a plain headline and a decision in plain words. "No decision was recorded. Members asked for…" isn't one. */
const PLAIN_DECISION = sql`coalesce(i.headline_en, '') <> '' and coalesce(i.decided_en, '') <> '' and i.decided_en !~* ${SAYS_NONE_SQL}`;

/** `topicIndex` is false where the items are already found by their words and dates, and the topic is only checked. */
function filterSql(f: ItemFilter, topicIndex = true) {
  return sql`
    ${f.council ? sql`and i.council_id = ${f.council}` : sql``}
    ${!f.topic ? sql`` : topicIndex ? sql`and i.topics @> array[${f.topic}]::text[]` : sql`and ${f.topic} = any(i.topics)`}
    ${f.committee ? sql`and i.committee_id = ${f.committee}` : sql``}
    ${f.decidedOnly ? sql`and (i.decision is not null or coalesce(i.decided_en, '') <> '')` : sql``}
    ${f.plainOnly ? sql`and ${PLAIN_DECISION}` : sql``}
    ${f.noRoutine ? sql`and i.title !~* ${ROUTINE_TITLE_SQL}` : sql``}
  `;
}

/** Websearch syntax ("quoted phrases", -exclude, or) in English and, word for word, Welsh. */
function matchSql(q: string) {
  return sql`(i.tsv @@ websearch_to_tsquery('english', ${q}) or i.tsv @@ websearch_to_tsquery('simple', ${q}))`;
}

/*
 * How a search is read. Putting every match in order by how well it fits means reading each one in full: for "housing"
 * that was 80,700 agenda items and more than a minute, and for "parking permits" 7,712 and 13 seconds (the live site,
 * 24 December 2026). So the matches come in groups, newest first in each, and the reading stops once the page is full:
 *
 *   1. the title, or its plain headline, has the words as typed, or their plural or singular
 *   2. the title has other forms of them ("parking" also finds "park")
 *   3. the rest: the words are in the decision or the minutes. Where there are several, items that use them together lead.
 *
 * Groups 1 and 2 have indexes of their own, so a title match is found however old it is.
 */

/** A search's matches are counted up to here, and no list across every council goes further. */
export const SEARCH_CAP = 2000;
/** How far back each step looks, in days before today, while there are not yet enough. The last step looks at the rest. */
const STEPS_BACK = [30, 120, 480];
/** How many of the newest items in group 3 are read to see whether they use the words together. */
const READ_FOR_TOGETHER = 500;

// Written as the two title indexes in the schema are, so that Postgres uses them.
const TITLE_STEMS = sql`to_tsvector('english', i.title || ' ' || coalesce(i.headline_en, ''))`;
const TITLE_WORDS = sql`to_tsvector('simple', i.title || ' ' || coalesce(i.headline_en, ''))`;

interface Key {
  councilId: string;
  agendaItemId: number;
}

/**
 * Runs a query that finds its items in the word indexes. Left to itself Postgres goes through the table or the dates
 * instead when it expects many matches, reading each item in full to see if it matches, because it doesn't count what that
 * costs. The extra memory is for long lists of matches: short of it, Postgres reads the items in full as well.
 */
function indexed<T>(query: SQL): Promise<T[]> {
  return getDb().transaction(
    async (tx) => {
      await tx.execute(sql`select set_config('enable_seqscan', 'off', true), set_config('enable_indexscan', 'off', true), set_config('work_mem', '32MB', true), set_config('jit', 'off', true)`);
      return Array.from((await tx.execute(query)) as unknown as T[]);
    },
    { accessMode: "read only" },
  );
}

/**
 * Part of a list of items, newest first, each day's by council and meeting: `take` of them after the first `skip`, and
 * how many there are, counted no further than it had to read. With `together`, those among the newest that use its words
 * side by side lead, and `led` says whether any do.
 */
async function newest(
  where: SQL,
  { until, skip, take, together }: { until: SQL; skip: number; take: number; together?: string },
): Promise<{ n: number; led: boolean; keys: Key[] }> {
  const most = Math.max(skip + take, together ? READ_FOR_TOGETHER : 0);
  const bounds = [until, ...STEPS_BACK.map((days) => sql`${ukToday()}::date - ${days}::int`)];
  const found = (k: number) => sql.join(bounds.slice(0, k).map((_, j) => sql`(select count(*) from ${sql.raw(`s${j}`)})`), sql` + `);
  const steps = bounds.map(
    (to, k) => sql`${sql.raw(`s${k}`)} as materialized (
      select i.council_id, i.meeting_id, i.agenda_item_id, i.date ${together ? sql`, i.tsv` : sql``} from search_items i
      where ${k ? sql`${found(k)} < ${most}::int and` : sql``} ${where} and i.date <= ${to} ${k + 1 < bounds.length ? sql`and i.date > ${bounds[k + 1]}` : sql``}
    )`,
  );
  const list = await indexed<{ n: number; led: boolean | null; councilId: string | null; agendaItemId: number }>(sql`
    with ${sql.join(steps, sql`, `)},
    s as (${sql.join(bounds.map((_, k) => sql`select * from ${sql.raw(`s${k}`)}`), sql` union all `)}),
    placed as (select s.*, row_number() over (order by s.date desc, s.council_id, s.meeting_id, s.agenda_item_id) as place from s),
    read as (
      select p.*, ${together ? sql`p.place <= ${READ_FOR_TOGETHER}::int and p.tsv @@ phraseto_tsquery('english', ${together})` : sql`false`} as leads
      from placed p where p.place <= ${most}::int
    ),
    page as (select r.*, row_number() over (order by r.leads desc, r.place) as n from read r)
    select t.n, t.led, page.council_id as "councilId", page.agenda_item_id as "agendaItemId"
    from (select (select count(*)::int from s) as n, (select bool_or(leads) from read) as led) t
      left join page on page.n > ${skip}::int and page.n <= ${skip + take}::int
    order by page.n
  `);
  return {
    n: list[0]?.n ?? 0,
    led: list[0]?.led ?? false,
    keys: list.flatMap((r) => (r.councilId === null ? [] : [{ councilId: r.councilId, agendaItemId: r.agendaItemId }])),
  };
}

/** The items a search lists on one page, in order, and whether the list opens with its best matches or is newest first throughout. */
async function searchPage(q: string, filter: SQL, until: SQL, page: number): Promise<{ keys: Key[]; best: boolean }> {
  const words = typedWords(q);
  const typed = typedQuery(words);
  const inTitle = sql`${TITLE_STEMS} @@ websearch_to_tsquery('english', ${q})`;
  const asTyped = typed ? sql`${TITLE_WORDS} @@ to_tsquery('simple', ${typed})` : null;
  // A title can match while the minutes hold a word the search leaves out.
  const whole = leavesOut(q) ? sql`and ${matchSql(q)}` : sql``;
  const groups: Array<{ where: SQL; title: boolean; together?: string }> = [
    ...(asTyped ? [{ where: sql`${asTyped} and ${inTitle} ${whole}`, title: true }] : []),
    { where: sql`${inTitle} ${asTyped ? sql`and not ${asTyped}` : sql``} ${whole}`, title: true },
    { where: sql`${matchSql(q)} and not ${inTitle}`, title: false, together: words.length > 1 ? words.join(" ") : undefined },
  ];
  const from = offsetFor(page);
  const size = Math.min(PAGE_SIZE, SEARCH_CAP - from);
  const keys: Key[] = [];
  let before = 0; // how many the groups already read hold
  let best = false;
  for (const g of groups) {
    if (keys.length >= size) break;
    const read = await newest(sql`${g.where} ${filter}`, { until, skip: Math.max(0, from - before), take: size - keys.length, together: g.together });
    keys.push(...read.keys);
    before += read.n;
    if (read.led || (g.title && read.n)) best = true;
  }
  return { keys, best };
}

/** How many items match, council by council in no order of size, or null where there are more than SEARCH_CAP. */
async function countByCouncil(where: SQL): Promise<Array<{ councilId: string; n: number }> | null> {
  const list = await indexed<{ councilId: string; n: number }>(sql`
    select m.council_id as "councilId", count(*)::int as n
    from (select i.council_id from search_items i where ${where} limit ${SEARCH_CAP + 1}) m
    group by 1 order by 1
  `);
  return list.reduce((sum, c) => sum + c.n, 0) > SEARCH_CAP ? null : list;
}

/** The items named, in the order given. `words` picks a part of an item's text to show, and says whose it is. */
async function itemsFor(keys: Key[], words: SQL = sql`select null::text as snippet, null::boolean as "snippetByAi"`): Promise<ItemRow[]> {
  if (!keys.length) return [];
  return rows<ItemRow>(sql`
    select ${ITEM_COLUMNS}, w.snippet, w."snippetByAi"
    from unnest(string_to_array(${keys.map((k) => k.councilId).join(",")}, ','), string_to_array(${keys.map((k) => k.agendaItemId).join(",")}, ',')::int[])
      with ordinality as k(council_id, agenda_item_id, n)
    join search_items i on i.council_id = k.council_id and i.agenda_item_id = k.agenda_item_id ${ITEM_JOINS}
    left join lateral (${words}) w on true
    order by k.n
  `);
}

/** Those items, each with the part of its text that has the words: the summary's decision, the recorded one or the minute. */
function itemsWithWords(q: string, keys: Key[]): Promise<ItemRow[]> {
  const typed = typedQuery(typedWords(q));
  const options = 'StartSel=[[, StopSel=]], MaxWords=32, MinWords=14, ShortWord=2, MaxFragments=1, FragmentDelimiter=" … "';
  const stems = sql`ts_headline('english', x.t, websearch_to_tsquery('english', ${q}), ${options})`;
  const cut = typed ? sql`case when to_tsvector('simple', x.t) @@ to_tsquery('simple', ${typed}) then ts_headline('simple', x.t, to_tsquery('simple', ${typed}), ${options}) else ${stems} end` : stems;
  return itemsFor(
    keys,
    sql`
      select ${cutLine(sql`x.t`, cut)} as snippet, x.n = 1 as "snippetByAi"
      from (
        select p.n, p.t from (values (1, i.decided_en), (2, i.decision), (3, i.body)) as p(n, t)
        where coalesce(p.t, '') <> ''
        order by to_tsvector('english', p.t) @@ websearch_to_tsquery('english', ${q}) desc, p.n
        limit 1
      ) x`,
  );
}

export interface SearchResults {
  rows: ItemRow[];
  /** How many match, counted up to SEARCH_CAP. */
  total: number;
  /** Whether more than that match. */
  more: boolean;
  /** Whether the list opens with its best matches: the words in the title, or side by side in the text. If not, it is newest first throughout. */
  best: boolean;
  /** How many match at each council, in no order of size, whichever council is chosen. Null where there are too many to count. */
  byCouncil: Array<{ councilId: string; n: number }> | null;
}

export async function search(typed: string, f: ItemFilter & { page: number }): Promise<SearchResults> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  // The page cleans the query as well; cleaning it here too means no caller
  // can send Postgres a NUL byte, which it refuses. Nothing left is no query.
  const q = asked(searchText(typed));
  if (!q) return { rows: [], total: 0, more: false, best: false, byCouncil: [] };
  const until = sql`${ukToday()}::date + 60`;
  const all = (filter: ItemFilter) => countByCouncil(sql`${matchSql(q)} ${filterSql(filter)} and i.date <= ${until}`);
  const [here, everywhere, page] = await Promise.all([
    all(f),
    f.council ? all({ ...f, council: undefined }) : undefined,
    offsetFor(f.page) < SEARCH_CAP ? searchPage(q, filterSql(f, false), until, f.page) : { keys: [], best: false },
  ]);
  return {
    rows: await itemsWithWords(q, page.keys),
    total: here ? here.reduce((sum, c) => sum + c.n, 0) : SEARCH_CAP,
    more: !here,
    best: page.best,
    byCouncil: everywhere === undefined ? here : everywhere,
  };
}

/** The newest items a search finds, up to today: its feed. */
export async function newestMatches(typed: string, f: ItemFilter, limit: number): Promise<ItemRow[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const q = asked(searchText(typed));
  if (!q) return [];
  const { keys } = await newest(sql`${matchSql(q)} ${filterSql(f, false)}`, { until: sql`${ukToday()}::date`, skip: 0, take: limit });
  return itemsWithWords(q, keys);
}

export interface LatestItems {
  rows: ItemRow[];
  /** Whether the list goes on after these. */
  more: boolean;
  /** How many there are, where a council is chosen. Across every council, counting means reading most of the table. */
  total: number | null;
}

/** The latest business matching a filter, newest first: the latest page, topic pages and feeds. */
export async function latestItems(f: ItemFilter & { page?: number; limit?: number }): Promise<LatestItems> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const until = sql`${ukToday()}::date`;
  const limit = f.limit ?? PAGE_SIZE;
  const from = offsetFor(f.page ?? 1, limit);
  if (!f.council && from >= SEARCH_CAP) return { rows: [], more: false, total: null };
  // One more than the page holds says whether the list goes on.
  const take = f.council ? limit + 1 : Math.min(limit + 1, SEARCH_CAP - from);
  // A council or a topic has an index that finds its items. Everything there is comes in date order.
  const list = async () =>
    f.council || f.topic
      ? (await newest(sql`true ${filterSql(f)}`, { until, skip: from, take })).keys
      : rows<Key>(sql`
          select i.council_id as "councilId", i.agenda_item_id as "agendaItemId" from search_items i
          where i.date <= ${until} ${filterSql(f)}
          order by i.date desc, i.council_id, i.meeting_id, i.agenda_item_id
          limit ${take} offset ${from}
        `);
  const [keys, count] = await Promise.all([
    list(),
    f.council ? one<{ n: number }>(sql`select count(*)::int as n from search_items i where i.date <= ${until} ${filterSql(f)}`) : null,
  ]);
  return { rows: await itemsFor(keys.slice(0, limit)), more: keys.length > limit, total: count?.n ?? null };
}

/** Business explained in plain words and dated in the last `days` days, the routine items left out. */
const explainedWithin = (days: number, today: string) =>
  sql`i.date <= ${today} and i.date > ${today}::date - ${days}::int and ${PLAIN_DECISION} and i.title !~* ${ROUTINE_TITLE_SQL}`;

/** How far back "lately" goes on the home page and Latest business: a fortnight, or further when few councils have met. */
async function decisionSpell(): Promise<Spell> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const today = ukToday();
  const newest = await rows<{ date: string }>(sql`
    select max(i.date)::text as date from search_items i where ${explainedWithin(Math.max(...SPELLS), today)} group by i.council_id
  `);
  return spellFor(newest.map((r) => r.date), today);
}

/**
 * The home page's lead: what councils decided lately (`decisionSpell`), in plain
 * words. One item a council, so one long meeting or one busy council doesn't
 * fill the list. Full Council and Cabinet come before scrutiny and planning,
 * what they decided before what they only noted, and business on a subject
 * (housing, schools, the budget) before the running of the council itself.
 * Only items with a plain summary, never raw minutes.
 */
/**
 * Full Council and Cabinet (or the main committees of a council with no
 * Cabinet) first, then a decision one Cabinet member takes alone (councils
 * file those under the Cabinet too), then scrutiny and planning.
 */
const KIND_RANK = sql`case
  when not ${leadMeeting(sql`k`)} then 2
  when k.name_en ~* '\\y(member|portfolio holder|individual|delegated|officer)\\y' then 1
  else 0 end`;

export async function recentDecisionsAcross(limit = 8): Promise<ItemRow[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const recent = explainedWithin(await decisionSpell(), ukToday());
  return rows<ItemRow>(sql`
    with ranked as (
      select i.*,
        ${KIND_RANK} as kind_rank,
        i.decided_en ~* ${ONLY_NOTES_SQL} as only_notes,
        row_number() over (
          partition by i.council_id
          order by
            ${KIND_RANK},
            i.decided_en ~* ${ONLY_NOTES_SQL},
            case when i.topics <@ array['council-running']::text[] then 1 else 0 end,
            i.date desc, i.meeting_id desc, i.agenda_item_id
        ) as rn
      from search_items i join committees k on k.council_id = i.council_id and k.id = i.committee_id
      where ${recent} and ${mainMeeting(sql`k`)}
    )
    select ${ITEM_COLUMNS} from ranked i ${ITEM_JOINS}
    where i.rn = 1
    order by i.kind_rank, i.only_notes, i.date desc, i.council_id
    limit ${limit}
  `);
}

export interface WeekMeeting {
  councilId: string;
  meetingId: number;
  date: string;
  startTime: string | null;
  committeeEn: string;
  committeeCy: string | null;
  kind: CommitteeKind;
  /** The first items of business, routine ones left out. None where the agenda isn't out, or has nothing on a subject. */
  items: string[];
}

/**
 * Leaves out the councils that have said no to us. Their dates may have moved since we last read them, so they stand on
 * the council's own pages, which say so, and in no list with the others'.
 */
const STOPPED = LIVE_COUNCILS.filter((c) => saidNo(c.id)).map((c) => c.id);
const stillRead = STOPPED.length ? sql`and m.council_id not in (${sql.join(STOPPED.map((id) => sql`${id}`), sql`, `)})` : sql``;

/**
 * Full Council and Cabinet meetings in the next seven days (or those of the
 * main committees, where a council has no Cabinet), one a council while others
 * wait, each with its first items on a subject (housing, schools, the budget).
 * Prayers, announcements and public questions say nothing about a meeting,
 * so only items the index files under a topic are shown. Meetings with some
 * come first; the others fill the list in a quiet week, by name and time.
 */
export async function weekAheadAcross(limit = 10): Promise<WeekMeeting[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const today = ukToday();
  const list = await rows<Omit<WeekMeeting, "items"> & { agenda: string[] | null; n: number }>(sql`
    with per as (
      select i.council_id, i.meeting_id, count(*)::int as n, (array_agg(i.title order by i.agenda_item_id))[1:6] as agenda
      from search_items i join committees k on k.council_id = i.council_id and k.id = i.committee_id
      where i.date >= ${today} and i.date < ${today}::date + 7 and ${leadMeeting(sql`k`)}
        and cardinality(i.topics) > 0 and not (i.topics <@ array['council-running']::text[])
        and i.title !~* ${ROUTINE_TITLE_SQL}
      group by i.council_id, i.meeting_id
    )
    select m.council_id as "councilId", m.id as "meetingId", m.date::text as date,
      m.start_time as "startTime", c.name_en as "committeeEn", c.name_cy as "committeeCy", c.kind, p.agenda, coalesce(p.n, 0)::int as n
    from meetings m
      join committees c on c.council_id = m.council_id and c.id = m.committee_id and ${leadMeeting(sql`c`)} and not ${notAMeeting(sql`c`)}
      left join per p on p.council_id = m.council_id and p.meeting_id = m.id
    where not m.cancelled and m.date >= ${today} and m.date < ${today}::date + 7 ${stillRead}
    order by m.date, m.start_time nulls last, m.council_id, m.id
  `);
  return pickForWeek(
    list.map(({ agenda, ...m }) => ({ ...m, items: (agenda ?? []).filter((t) => !isRoutineItem(t)).map(tidyTitle) })),
    limit,
  );
}

export interface LatelyOverview {
  /** How many days back it goes. */
  days: Spell;
  /** Decisions with a plain summary in those days. */
  decisions: number;
  councils: number;
  /** The same decisions by topic, most first. A decision under two topics counts under both. */
  topics: Array<{ topic: string; n: number }>;
}

/** The home page's overview: how much councils decided lately, and on what. */
export async function latelyOverview(): Promise<LatelyOverview> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const days = await decisionSpell();
  const recent = explainedWithin(days, ukToday());
  const [total, topics] = await Promise.all([
    rows<{ decisions: number; councils: number }>(sql`
      select count(*)::int as decisions, count(distinct i.council_id)::int as councils from search_items i where ${recent}
    `),
    rows<{ topic: string; n: number }>(sql`
      select t as topic, count(*)::int as n from search_items i, unnest(i.topics) t where ${recent} group by t order by n desc, t
    `),
  ]);
  return { days, decisions: total[0]?.decisions ?? 0, councils: total[0]?.councils ?? 0, topics };
}

/** How many main meetings (full Council, and the Cabinet or main committees) are due on each of the next seven days. */
export async function weekDayCounts(): Promise<Array<{ date: string; n: number }>> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const today = ukToday();
  return rows<{ date: string; n: number }>(sql`
    select d::date::text as date, count(m.id)::int as n
    from generate_series(${today}::date, ${today}::date + 6, interval '1 day') d
    left join (
      select m.id, m.council_id, m.date from meetings m
      join committees c on c.council_id = m.council_id and c.id = m.committee_id and ${leadMeeting(sql`c`)} and not ${notAMeeting(sql`c`)}
      where not m.cancelled and m.date >= ${today} and m.date < ${today}::date + 7 ${stillRead}
    ) m on m.date = d::date
    group by d order by d
  `);
}

export interface TopicStat {
  topic: string;
  items: number;
  councils: number;
  latest: string | null;
}

/** For each topic, how much business it covered in the last 12 months and across how many councils. */
export async function topicStats(council?: string): Promise<TopicStat[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  return rows<TopicStat>(sql`
    select t as topic, count(*)::int as items, count(distinct i.council_id)::int as councils, max(i.date)::text as latest
    from search_items i, unnest(i.topics) t
    where i.date > current_date - 365 and i.date <= current_date ${council ? sql`and i.council_id = ${council}` : sql``}
    group by t
  `);
}

export interface UpcomingRow {
  councilId: string;
  meetingId: number;
  date: string;
  startTime: string | null;
  committeeEn: string;
  committeeCy: string | null;
  kind: CommitteeKind;
  location: string | null;
  agenda: string[];
}

/** Meetings across every council in the next `days` days, with their first few agenda items. */
export async function upcomingAcrossWales(days = 7, council?: string, committee?: number): Promise<UpcomingRow[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const today = ukToday();
  return rows<UpcomingRow>(sql`
    select m.council_id as "councilId", m.id as "meetingId", m.date::text as date, m.start_time as "startTime",
      c.name_en as "committeeEn", c.name_cy as "committeeCy", c.kind, m.location,
      coalesce((select array_agg(a.title order by a.seq) from (
        select title, seq from agenda_items a where a.council_id = m.council_id and a.meeting_id = m.id
          and a.title !~* '^(apologies|declarations? of interest|minutes|approval of)' order by seq limit 4) a), '{}') as agenda
    from meetings m join committees c on c.council_id = m.council_id and c.id = m.committee_id
    where m.date >= ${today} and m.date < ${today}::date + ${days}::int and not m.cancelled and not ${notAMeeting(sql`c`)}
      ${council ? sql`and m.council_id = ${council}` : sql``}
      ${committee ? sql`and m.committee_id = ${committee}` : sql``}
    order by m.date, m.start_time nulls last, m.council_id, c.name_en
    limit 400
  `);
}

/** The meetings people follow: full Council, Cabinet, scrutiny and planning. */
export const MAIN_KINDS = ["council", "cabinet", "scrutiny", "planning"] as const;
export type MainKind = (typeof MAIN_KINDS)[number];

export interface AheadRow extends Omit<UpcomingRow, "agenda"> {
  /** The meeting's real business, in agenda order, without routine items. */
  items: string[];
  /** Whether we hold its agenda at all. */
  agendaHeld: boolean;
}

/**
 * Full Council, Cabinet, scrutiny and planning meetings in the next `days`
 * days, soonest first, with every item of business except the routine ones.
 * One page at a time: four weeks can hold more than 400 meetings.
 */
export async function mainMeetingsAhead(days: number, opts: { council?: string; kind?: MainKind; page: number }): Promise<{ rows: AheadRow[]; total: number }> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const today = ukToday();
  const kinds = opts.kind ? [opts.kind] : [...MAIN_KINDS];
  const meetings = await rows<Omit<UpcomingRow, "agenda">>(sql`
    select m.council_id as "councilId", m.id as "meetingId", m.date::text as date, m.start_time as "startTime",
      c.name_en as "committeeEn", c.name_cy as "committeeCy", c.kind, m.location
    from meetings m join committees c on c.council_id = m.council_id and c.id = m.committee_id
    where m.date >= ${today} and m.date < ${today}::date + ${days}::int and not m.cancelled and not ${notAMeeting(sql`c`)}
      and c.kind in (${sql.join(kinds.map((k) => sql`${k}`), sql`, `)})
      ${opts.council ? sql`and m.council_id = ${opts.council}` : stillRead}
    order by m.date, m.start_time nulls last, m.council_id, c.name_en, m.id
  `);
  const page = meetings.slice(offsetFor(opts.page), offsetFor(opts.page) + PAGE_SIZE);
  if (!page.length) return { rows: [], total: meetings.length };
  const agendas = await rows<{ councilId: string; meetingId: number; titles: string[] }>(sql`
    select a.council_id as "councilId", a.meeting_id as "meetingId", array_agg(a.title order by a.seq) as titles
    from agenda_items a
    where (a.council_id, a.meeting_id) in (${sql.join(page.map((m) => sql`(${m.councilId}, ${m.meetingId}::int)`), sql`, `)})
    group by a.council_id, a.meeting_id
  `);
  const titles = new Map(agendas.map((a) => [`${a.councilId}-${a.meetingId}`, a.titles]));
  return {
    rows: page.map((m) => {
      const agenda = titles.get(`${m.councilId}-${m.meetingId}`) ?? [];
      return { ...m, agendaHeld: agenda.length > 0, items: agenda.filter((t) => !isRoutineItem(t)).map(tidyTitle) };
    }),
    total: meetings.length,
  };
}

export const TIMELINE_KINDS = ["council", "cabinet", "scrutiny", "planning"] as const;
export type TimelineKind = (typeof TIMELINE_KINDS)[number];

/**
 * For one council and topic: in each of the last twelve months (this month
 * included), how many meetings of full Council, Cabinet, scrutiny and planning
 * committees had business on the topic. Months run oldest first.
 */
export async function topicTimeline(
  topic: string,
  council: string,
): Promise<{ months: string[]; rows: Array<{ kind: TimelineKind; counts: number[] }> }> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const today = ukToday();
  const months = timelineMonths(today);
  const found = await rows<{ kind: TimelineKind; month: string; n: number }>(sql`
    select i.committee_kind as kind, to_char(i.date, 'YYYY-MM') as month, count(distinct i.meeting_id)::int as n
    from search_items i
    where i.council_id = ${council} and i.topics @> array[${topic}]::text[]
      and i.committee_kind in (${sql.join(TIMELINE_KINDS.map((k) => sql`${k}`), sql`, `)})
      and i.date >= ${`${months[0]}-01`} and i.date <= ${today}
    group by 1, 2`);
  return {
    months,
    rows: TIMELINE_KINDS.map((kind) => ({
      kind,
      counts: months.map((m) => found.find((f) => f.kind === kind && f.month === m)?.n ?? 0),
    })),
  };
}
