import "server-only";
import { REMOVED_STATUS } from "@/lib/meeting-status";
import { cacheLife, cacheTag } from "next/cache";
import { ukToday } from "@/i18n/format";
import { asOfToday, type CouncilBriefContent } from "@/lib/council-brief";
import { LIVE_COUNCILS, liveCouncil } from "@/lib/councils";
import { CALENDAR_DAYS, changedMoment, cursorOf, cutPage, parseCursor } from "@/lib/meetings-export";
import { meetingUrl } from "@/lib/official-urls";
import { isCalendarDate } from "@/lib/params";
import { GUIDE_COUNCILS } from "@/lib/planning-guide";
import type { TopicBriefContent } from "@/lib/topic-brief";
import { readableContent } from "@/lib/readable-digits";
import { councilOverview } from "@/lib/reorg-claims";
import { sourceName } from "@/lib/source-name";
import { SITE } from "@/lib/site";
import { roleRows } from "./cabinets";
import { forwardPlanCoverage, FRESH_DAYS, RECENT_DAYS } from "./forward-plans";
import { offsetFor, one, rows, sql } from "./db";

/**
 * The open data API's queries (src/app/api/v1). Plain rows with stable field
 * names; every row links back to its page on OpenCouncil and, where there is
 * one, the council's own page.
 */

export const API_PAGE = 100;

type Row = Record<string, string | number | boolean | null | string[]>;
export interface ApiList {
  total: number;
  page: number;
  pageSize: number;
  rows: Row[];
  /** What the list has and is missing, where it isn't whole. */
  coverage?: object;
}

// A date Postgres can't read ("2026-02-31", "0000-01-01") would fail the whole query, so it falls back too.
const dateOr = (s: string | null | undefined, fallback: string) => (s && isCalendarDate(s) ? s : fallback);

export async function apiMeetings(council: string, from: string | null, to: string | null, page: number, size = API_PAGE): Promise<ApiList> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("meetings");
  const f = dateOr(from, "2000-01-01");
  const t = dateOr(to, "2100-01-01");
  const where = sql`m.council_id = ${council} and m.date between ${f}::date and ${t}::date and m.status is distinct from ${REMOVED_STATUS}`;
  const [list, n] = await Promise.all([
    rows<Row>(sql`
      select m.id, m.date::text as date, m.start_time as "startTime", c.id as "committeeId", c.name_en as "committee", c.name_cy as "committeeCy",
        c.kind as "committeeKind", m.location, m.cancelled, m.agenda_published as "agendaPublished", m.minutes_published as "minutesPublished",
        m.source_url as "sourceUrl", m.recording_url as "recordingUrl"
      from meetings m join committees c on c.council_id = m.council_id and c.id = m.committee_id
      where ${where} order by m.date desc, m.id limit ${size} offset ${offsetFor(page, size)}`),
    one<{ n: number }>(sql`select count(*)::int as n from meetings m where ${where}`),
  ]);
  return { total: n?.n ?? 0, page, pageSize: size, rows: list };
}

export async function apiMeeting(council: string, id: number): Promise<Row | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("meetings", `meeting:${council}:${id}`);
  const m = await one<Row>(sql`
    select m.id, m.date::text as date, m.start_time as "startTime", c.id as "committeeId", c.name_en as "committee", c.kind as "committeeKind",
      m.location, m.cancelled, m.source_url as "sourceUrl", m.recording_url as "recordingUrl",
      coalesce((select json_agg(json_build_object(
        'id', a.id, 'number', a.number, 'title', a.title, 'minute', a.minutes,
        'decision', (select d.text from decisions d where d.council_id = a.council_id and d.agenda_item_id = a.id),
        'documents', coalesce((select json_agg(json_build_object('title', x.title, 'url', x.url) order by x.id)
          from documents x where x.council_id = a.council_id and x.agenda_item_id = a.id), '[]'::json)
      ) order by a.seq) from agenda_items a where a.council_id = m.council_id and a.meeting_id = m.id), '[]'::json) as items,
      (select s.content from summaries s where s.council_id = m.council_id and s.meeting_id = m.id order by s.created_at desc limit 1) as summary,
      coalesce((select json_agg(json_build_object('councillorId', a.councillor_id, 'status', a.status, 'role', a.role))
        from attendance a where a.council_id = m.council_id and a.meeting_id = m.id), '[]'::json) as attendance
    from meetings m join committees c on c.council_id = m.council_id and c.id = m.committee_id
    where m.council_id = ${council} and m.id = ${id} and m.status is distinct from ${REMOVED_STATUS}`);
  return m;
}

export interface ApiMeetingsExport {
  total: number;
  pageSize: number;
  /** The cursor to ask for the next page with (`after=`), or null on the last page. */
  after: string | null;
  rows: Row[];
}

/**
 * Every meeting held, in full, for a copy job to read from start to end (Edau UK's): the same record as
 * /councils/{id}/meetings/{meeting} gives, a page at a time, with the council's id, this site's page and the council's
 * own page for the meeting. In council and id order, cut by a cursor (src/lib/meetings-export.ts).
 *
 * With `changedSince`, only what has been written since that moment, so a nightly copy stays small: a meeting whose
 * agenda, minutes, decisions or attendance were read anew (the pipeline stamps a meeting only when its record
 * differs), one with a new summary, and every meeting dated from a week before that day on, since a calendar entry
 * (time, place, cancelled) carries no stamp. A meeting taken away is not in it: a copy job still reads the whole list
 * from time to time.
 *
 * Not kept in the cache on purpose: a page can hold two megabytes of minutes and is read once a night by one
 * reader, so a stored copy of each page would cost more than the query. The route's own cache header still lets the
 * CDN answer a repeat within a quarter of an hour.
 */
export async function apiMeetingsExport(council: string | null, from: string | null, to: string | null, after: string | null, size: number, changedSince: string | null = null): Promise<ApiMeetingsExport> {
  return meetingsExport("public", council ? [council] : LIVE_COUNCILS.map((c) => c.id), from, to, after, size, changedSince, (m) => {
    const site = liveCouncil(m.council);
    return { sourceUrl: site ? meetingUrl(site, m.id) : null, page: `${SITE.url}/${m.council}/meetings/${m.id}` };
  });
}

/** The list for one part of the database: the councils' tables, or the strategic authorities', which have the same shape (src/data/authorities.ts). */
export async function meetingsExport(
  part: "public" | "authorities",
  live: string[],
  from: string | null,
  to: string | null,
  after: string | null,
  size: number,
  changedSince: string | null,
  linksOf: (m: { council: string; id: number }) => { sourceUrl: string | null; page: string },
): Promise<ApiMeetingsExport> {
  const at = (table: string) => sql.raw(`${part}.${table}`);
  const f = dateOr(from, "2000-01-01");
  const t = dateOr(to, "2100-01-01");
  const cursor = parseCursor(after);
  const since = changedMoment(changedSince);
  const where = sql`m.council_id in ${live} and m.date between ${f}::date and ${t}::date and m.status is distinct from ${REMOVED_STATUS} ${
    since
      ? sql`and (m.detail_fetched_at >= ${since}::timestamptz
          or m.date >= (${since}::timestamptz at time zone 'Europe/London')::date - ${CALENDAR_DAYS}::int
          or exists (select 1 from ${at("summaries")} s where s.council_id = m.council_id and s.meeting_id = m.id and s.created_at >= ${since}::timestamptz))`
      : sql``
  }`;
  const [found, n] = await Promise.all([
    rows<Row & { council: string; id: number }>(sql`
      select m.council_id as council, m.id, m.date::text as date, m.start_time as "startTime", c.id as "committeeId", c.name_en as "committee", c.kind as "committeeKind",
        m.location, m.cancelled, m.agenda_published as "agendaPublished", m.minutes_published as "minutesPublished",
        m.source_url as "sourceUrl", m.recording_url as "recordingUrl",
        coalesce((select json_agg(json_build_object(
          'id', a.id, 'number', a.number, 'title', a.title, 'minute', a.minutes,
          'decision', (select d.text from ${at("decisions")} d where d.council_id = a.council_id and d.agenda_item_id = a.id),
          'documents', coalesce((select json_agg(json_build_object('title', x.title, 'url', x.url) order by x.id)
            from ${at("documents")} x where x.council_id = a.council_id and x.agenda_item_id = a.id), '[]'::json)
        ) order by a.seq) from ${at("agenda_items")} a where a.council_id = m.council_id and a.meeting_id = m.id), '[]'::json) as items,
        (select s.content from ${at("summaries")} s where s.council_id = m.council_id and s.meeting_id = m.id order by s.created_at desc limit 1) as summary,
        coalesce((select json_agg(json_build_object('councillorId', a.councillor_id, 'status', a.status, 'role', a.role))
          from ${at("attendance")} a where a.council_id = m.council_id and a.meeting_id = m.id), '[]'::json) as attendance
      from ${at("meetings")} m join ${at("committees")} c on c.council_id = m.council_id and c.id = m.committee_id
      where ${where} ${cursor ? sql`and (m.council_id, m.id) > (${cursor.council}, ${cursor.id})` : sql``}
      order by m.council_id, m.id limit ${size}`),
    one<{ n: number }>(sql`
      select count(*)::int as n from ${at("meetings")} m join ${at("committees")} c on c.council_id = m.council_id and c.id = m.committee_id where ${where}`),
  ]);
  const page = cutPage(found, size);
  const out = page.rows.map((m) => {
    const links = linksOf(m);
    // The council's own page for the meeting: the one it was read from, or its ModernGov page.
    return { ...m, sourceUrl: m.sourceUrl ?? links.sourceUrl, page: links.page };
  });
  const last = out[out.length - 1];
  return { total: n?.n ?? 0, pageSize: size, after: page.more && last ? cursorOf(last) : null, rows: out };
}

/**
 * What is held for each council shown here: how many meetings, from when, how many carry an agenda or minutes, and
 * how many councillors. A council with nothing held has noughts and no dates, so a reader can tell a gap from a
 * quiet month.
 */
export async function apiCoverage(): Promise<ApiList> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings", "councillors");
  const today = ukToday();
  const [held, people] = await Promise.all([
    rows<{ council: string; meetings: number; heldFrom: string | null; latest: string | null; withAgenda: number; withMinutes: number }>(sql`
      select m.council_id as council, count(*)::int as meetings, min(m.date)::text as "heldFrom",
        (max(m.date) filter (where m.date <= ${today}::date))::text as latest,
        (count(*) filter (where exists (select 1 from agenda_items a where a.council_id = m.council_id and a.meeting_id = m.id)))::int as "withAgenda",
        (count(*) filter (where m.minutes_published))::int as "withMinutes"
      from meetings m group by m.council_id`),
    rows<{ council: string; councillors: number }>(sql`
      select council_id as council, (count(*) filter (where current))::int as councillors from councillors group by council_id`),
  ]);
  const heldBy = new Map(held.map((h) => [h.council, h]));
  const peopleBy = new Map(people.map((p) => [p.council, p.councillors]));
  const list = LIVE_COUNCILS.map((c) => {
    const h = heldBy.get(c.id);
    return {
      council: c.id,
      name: c.nameEn,
      nation: c.nation,
      gss: c.gss,
      system: c.system,
      meetings: h?.meetings ?? 0,
      heldFrom: h?.heldFrom ?? null,
      latest: h?.latest ?? null,
      withAgenda: h?.withAgenda ?? 0,
      withMinutes: h?.withMinutes ?? 0,
      councillors: peopleBy.get(c.id) ?? 0,
      page: `${SITE.url}/${c.id}`,
    };
  });
  return { total: list.length, page: 1, pageSize: list.length, rows: list };
}

export async function apiCouncillors(council: string): Promise<ApiList> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("councillors");
  const list = await rows<Row>(sql`
    select p.id, p.name, p.party_label as party, p.party_id as "partyId", p.ward_slug as "wardSlug", w.name_en as ward, w.name_cy as "wardCy",
      p.current, case when p.current then p.email end as email, p.term_start::text as "termStart"
    from councillors p left join wards w on w.council_id = p.council_id and w.slug = p.ward_slug
    where p.council_id = ${council} order by p.current desc, p.name`);
  return { total: list.length, page: 1, pageSize: list.length, rows: list };
}

export async function apiCommittees(council: string): Promise<ApiList> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("committees");
  const list = await rows<Row>(sql`
    select id, name_en as name, name_cy as "nameCy", kind, active, source_url as "sourceUrl"
    from committees where council_id = ${council} order by name_en`);
  return { total: list.length, page: 1, pageSize: list.length, rows: list };
}

export async function apiDecisions(council: string | null, topic: string | null, from: string | null, page: number, size = API_PAGE): Promise<ApiList> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("meetings");
  const where = sql`(i.decision is not null or coalesce(i.decided_en, '') <> '')
    and i.date >= ${dateOr(from, "2000-01-01")}::date
    ${council ? sql`and i.council_id = ${council}` : sql``}
    ${topic ? sql`and ${topic} = any(i.topics)` : sql``}`;
  const [list, n] = await Promise.all([
    rows<Row>(sql`
      select i.council_id as council, i.meeting_id as "meetingId", i.agenda_item_id as "agendaItemId", i.date::text as date,
        i.committee_kind as "committeeKind", i.title, i.decision as "recordedDecision", i.decided_en as "summaryEn", i.decided_cy as "summaryCy", i.topics
      from search_items i where ${where}
      order by i.date desc, i.meeting_id, i.agenda_item_id limit ${size} offset ${offsetFor(page, size)}`),
    one<{ n: number }>(sql`select count(*)::int as n from search_items i where ${where}`),
  ]);
  return { total: n?.n ?? 0, page, pageSize: size, rows: list };
}

const PLANNING_NOTE =
  `Only applications from the councils whose own registers OpenCouncils reads, listed here. The planning guide (${SITE.url}/planning) also shows applications gathered by UK PlanIt (https://www.planit.org.uk), which are not in this list.`;

/**
 * Planning applications that we read from a council's own register. The planning guide shows others too, gathered by UK
 * PlanIt or passed on by opencouncil.wales, which reads most of its own from PlanIt. PlanIt doesn't give out its whole
 * collection, so it isn't ours to hand on: this list says so, and leaves them out. It goes by council, because most of
 * what came from PlanIt doesn't say so in its own row. These councils are the ones that neither job for the others reads
 * (planning-planit and planning-wales).
 */
const OWN_REGISTER = sql`p.planit_link is null and p.authority in (${sql.join(GUIDE_COUNCILS.map((id) => sql`${id}`), sql`, `)})`;

export async function apiPlanning(authority: string | null, from: string | null, page: number, size = API_PAGE): Promise<ApiList> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("planning");
  const where = sql`${OWN_REGISTER} and coalesce(p.start_date, '2000-01-01') >= ${dateOr(from, "2000-01-01")}::date ${authority ? sql`and p.authority = ${authority}` : sql``}`;
  const [list, n, held] = await Promise.all([
    rows<Row>(sql`
      select p.id, p.authority, p.reference, p.address, p.postcode, p.description,
        -- A certificate stays under "Other" in this list, as it was before we told them apart, for those who read the field.
        case p.app_type when 'Certificate' then 'Other' else p.app_type end as "type", p.app_state as "state",
        p.start_date::text as received, p.decided_date::text as decided, p.decision, p.ward, p.lat::float8 as lat, p.lng::float8 as lng,
        p.url as "councilUrl", p.meeting_id as "committeeMeetingId"
      from planning_applications p where ${where}
      order by p.start_date desc nulls last, p.id limit ${size} offset ${offsetFor(page, size)}`),
    one<{ n: number }>(sql`select count(*)::int as n from planning_applications p where ${where}`),
    rows<{ authority: string; applications: number }>(sql`
      select p.authority, count(*)::int as applications from planning_applications p where ${OWN_REGISTER} group by p.authority order by p.authority`),
  ]);
  return { total: n?.n ?? 0, page, pageSize: size, coverage: { note: PLANNING_NOTE, held }, rows: list };
}

export async function apiConsultations(): Promise<ApiList> {
  "use cache";
  cacheLife("hours");
  cacheTag("consultations");
  const today = ukToday();
  const list = await rows<Row>(sql`
    select url, url_cy as "urlCy", source, council_id as council, title_en as title, title_cy as "titleCy",
      opens::text as opens, closes::text as closes,
      -- Open means still taking responses today, whatever the last check of the source said.
      (open and (closes is null or closes >= ${today}::date)) as open, topics
    from consultations order by 9 desc, consultations.closes nulls last`);
  return { total: list.length, page: 1, pageSize: list.length, rows: list };
}

/**
 * Who holds what: each council's leader, deputy leaders and Cabinet members with their portfolios in the
 * council's own words, and the chairs of its scrutiny and planning committees. Public roles only: no contact details.
 */
export async function apiCabinets(council: string | null, topic: string | null): Promise<ApiList> {
  "use cache";
  cacheLife("hours");
  cacheTag("councillors", "committees", "meetings");
  const list = (await roleRows())
    .filter((r) => (!council || r.council === council) && (!topic || r.topics.includes(topic)))
    .map((r) => ({ ...r, page: `${SITE.url}/${r.council}/councillors/${r.councillorId}` }));
  return { total: list.length, page: 1, pageSize: list.length, rows: list };
}

/**
 * Decisions councils have said they plan to take, from each council's own published list of forthcoming decisions:
 * those on a council's list now (listed: true), and those that left it in the last 45 days (listed: false), each with
 * the meeting the council linked it to where there is one. Only councils whose list was read in full in the last week
 * are included. Titles and decision makers are the council's own words. Officers' names are not held.
 */
export async function apiPlannedDecisions(council: string | null, topic: string | null, from: string | null, executiveOnly: boolean, page: number, size = API_PAGE): Promise<ApiList> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const today = ukToday();
  // The same rows the site shows: councils whose list was read in full in the last week.
  const where = sql`exists (select 1 from source_reads r where r.council_id = p.council_id and r.source = 'forward-plan'
      and (r.read_at at time zone 'Europe/London')::date >= ${today}::date - ${FRESH_DAYS}::int)
    and (p.listed or p.last_seen >= now() - make_interval(days => ${RECENT_DAYS}::int))
    and coalesce(p.executive_due, p.due, (to_jsonb(p)->>'not_after')::date, 'infinity') >= ${dateOr(from, "2000-01-01")}::date
    ${council ? sql`and p.council_id = ${council}` : sql``}
    ${topic ? sql`and ${topic} = any(p.topics)` : sql``}
    ${executiveOnly ? sql`and p.executive` : sql``}`;
  try {
    const [list, n] = await Promise.all([
      rows<Row>(sql`
        select p.council_id as council, p.issue_id as "issueId", p.title, p.purpose, p.makers as "decisionMakers", p.executive as "cabinet",
          p.due::text as due, p.due_month_only as "dueMonthOnly", to_jsonb(p)->>'not_before' as "notBefore", to_jsonb(p)->>'not_after' as "notAfter", p.executive_due::text as "cabinetDue", p.is_key as "keyDecision",
          p.status, p.lead_member as "leadMember", p.lead_director as "leadDirector", p.restriction, p.notice_published::text as "noticePublished",
          p.topics, p.listed, (p.first_seen at time zone 'Europe/London')::date::text as "firstSeen", (p.last_seen at time zone 'Europe/London')::date::text as "lastSeen",
          p.url as "councilUrl", p.taken_meeting_id as "meetingId", p.taken_item_id as "agendaItemId"
        from planned_decisions p where ${where}
        order by coalesce(p.executive_due, p.due) nulls last, p.council_id, p.issue_id limit ${size} offset ${offsetFor(page, size)}`),
      one<{ n: number }>(sql`select count(*)::int as n from planned_decisions p where ${where}`),
    ]);
    return { total: n?.n ?? 0, page, pageSize: size, rows: list };
  } catch (e) {
    // A preview deployment reads the live database before its branch's new tables exist there.
    const code = (e as { code?: string; cause?: { code?: string } }).code ?? (e as { cause?: { code?: string } }).cause?.code;
    if (code === "42P01") return { total: 0, page, pageSize: size, rows: [] };
    throw e;
  }
}

/** For each council, whether its list of forthcoming decisions can be read, and when it last was. */
export async function apiPlannedCoverage(): Promise<ApiList> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const list = (await forwardPlanCoverage()).map((c) => ({ council: c.councilId, shown: c.shown, reason: c.gap, read: c.readOn, listed: c.listed }));
  return { total: list.length, page: 1, pageSize: list.length, rows: list };
}

/**
 * The monthly overviews written by AI (pipeline/jobs/council-briefs.ts, topic-briefs.ts): the latest per council or
 * topic, as the site shows them. Stored text only: nothing is written when this is read. Each point has English and
 * Welsh text and the ids of the sources it rests on; every row says it is AI-written. Cost and model are not served.
 */
export const BRIEF_LABEL = {
  en: "Written by AI from council records and official web pages, checked against the sources each point cites.",
  cy: "Wedi'i ysgrifennu gan AI o gofnodion cynghorau a thudalennau gwe swyddogol, ac wedi'i wirio yn erbyn y ffynonellau y mae pob pwynt yn eu nodi.",
} as const;

export interface ApiBrief {
  kind: "council" | "topic";
  /** The council id or topic slug. */
  id: string;
  /** The month the overview covers, "2026-11". */
  month: string;
  writtenAt: string;
  aiWritten: true;
  label: typeof BRIEF_LABEL;
  languages: ("en" | "cy")[];
  page: string;
  content: unknown;
}

type BriefLike = { sources?: { kind: string; title: string; councilId?: string | null; meetingId?: number | null; url: string | null }[] };
const withLinks = (stored: BriefLike, councilId?: string): unknown => {
  const c = readableContent(stored);
  return {
    ...c,
    sources: (c.sources ?? []).map((s) => {
      const cid = councilId ?? s.councilId;
      return { ...s, title: s.kind === "web" ? sourceName(s) : s.title, page: s.meetingId && cid ? `${SITE.url}/${cid}/meetings/${s.meetingId}` : null };
    }),
  };
};
// Both languages are served where every point has Welsh text.
const langs = (c: Record<string, unknown>): ("en" | "cy")[] => {
  const pts = Object.values(c).flatMap((v) => (Array.isArray(v) ? v : v && typeof v === "object" && "en" in v ? [v] : []));
  const points = pts.filter((p): p is { en: string; cy?: string } => !!p && typeof p === "object" && "en" in p);
  return points.length && points.every((p) => p.cy && p.cy.trim()) ? ["en", "cy"] : ["en"];
};

export async function apiCouncilBriefs(council: string | null): Promise<ApiBrief[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("councils");
  const today = ukToday();
  const list = await rows<{ councilId: string; month: string; createdAt: string; content: CouncilBriefContent }>(sql`
    select distinct on (council_id) council_id as "councilId", month, created_at::text as "createdAt", content
    from council_briefs where (${council}::text is null or council_id = ${council}) order by council_id, month desc`);
  return list.map((b) => {
    const content = asOfToday(b.content, today, b.createdAt.slice(0, 10));
    return {
      kind: "council", id: b.councilId, month: b.month, writtenAt: b.createdAt, aiWritten: true, label: BRIEF_LABEL,
      languages: langs(content as unknown as Record<string, unknown>), page: `${SITE.url}/${b.councilId}`, content: withLinks(councilOverview(b.councilId, content, b.createdAt.slice(0, 10)), b.councilId),
    };
  });
}

export async function apiTopicBriefs(topic: string | null): Promise<ApiBrief[]> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("topics");
  const list = await rows<{ topic: string; month: string; createdAt: string; content: TopicBriefContent }>(sql`
    select distinct on (topic) topic, month, created_at::text as "createdAt", content
    from topic_briefs where (${topic}::text is null or topic = ${topic}) order by topic, month desc`);
  return list.map((b) => ({
    kind: "topic", id: b.topic, month: b.month, writtenAt: b.createdAt, aiWritten: true, label: BRIEF_LABEL,
    languages: langs(b.content as unknown as Record<string, unknown>), page: `${SITE.url}/topics/${b.topic}`, content: withLinks(b.content),
  }));
}
