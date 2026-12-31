import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { AttendanceStatus, CommitteeKind } from "@/db/schema";
import type { MeetingSummaryContent } from "@/lib/summary";
import { ukToday } from "@/i18n/format";
import { DIED, officeInName, personName } from "@/lib/cabinet";
import { saidNo } from "@/lib/councils";
import { addDays } from "@/lib/forward-plan";
import { LATE_AFTER_DAYS, lastReadOf } from "@/lib/last-read";
import { leadMeeting, mainMeeting, policyCommittee, shownKind, shownKinds, type ShownKind } from "@/lib/main-committees";
import { AWAITED_DAYS, decidedSomething } from "@/lib/meeting-record";
import { REMOVED_STATUS, standingOf } from "@/lib/meeting-status";
import { mentionsIn, nameParts, namePattern, surnameSearch, type MentionKind } from "@/lib/mentions";
import { isTestEntry, notAMeeting, testEntry, whatItHolds, type Holds } from "@/lib/not-meetings";
import { HOLDS_SEAT, IS_ELECTED_MAYOR } from "@/lib/seats-query";
import { isWard } from "@/lib/whole-area";
import { WHOLE_RUN } from "@/lib/whole-run";
import { offsetFor, one, PAGE_SIZE, rows, sql } from "./db";
import { electedTo, neighbourWard } from "./neighbours";

/**
 * Attendance rates count meetings a councillor was expected at as a full
 * member: attending as someone else's substitute doesn't raise the rate, and
 * observers, co-opted and advisory roles are left out.
 */
const MEMBER_ROLE = sql`coalesce(a.role, '') !~* '(observer|co-?opted|advis|in attendance)'`;

/**
 * A council's meetings, committees, councillors and wards. Every function
 * takes the council's ID ("cardiff"); IDs below it are the council's own
 * ModernGov IDs.
 */

/* -------------------------------------------------------------------------- */
/* Meetings                                                                    */
/* -------------------------------------------------------------------------- */

export interface MeetingRow {
  councilId: string;
  id: number;
  date: string;
  startTime: string | null;
  cancelled: boolean;
  /** The council has deleted it from its own calendar. */
  removed: boolean;
  /** The council's own word for its status, and any note after it: "Confirmed; Budget Meeting" (src/lib/meeting-status.ts). */
  councilStatus: string | null;
  minutesPublished: boolean;
  committeeId: number;
  committeeEn: string;
  committeeCy: string | null;
  kind: CommitteeKind;
  overviewEn: string | null;
  overviewCy: string | null;
  /** "preview" when the summary was written from the agenda before the minutes were out. */
  summaryMode: "minutes" | "preview" | null;
  /**
   * Where a meeting without a summary stands: "upcoming"; "awaiting" (held in
   * the last four months, minutes not out: a summary follows when they are);
   * "decided" (minutes not out, and we hold the decisions the council has
   * published on their own); "minuted" (minutes out, no summary); "none" (held
   * longer ago than that, and we hold no minutes, so none is promised).
   */
  status: "upcoming" | "awaiting" | "decided" | "minuted" | "none";
  /** What it holds, for what a council files among its meetings that isn't one (src/lib/not-meetings.ts). */
  holds?: Holds;
}

/** The meetings most readers follow: full Council, Cabinet, scrutiny and planning. Licensing panels and the like come after them. */
const MAIN = mainMeeting(sql`c`);

/** Columns for a meeting row; `today` is the UK date, for whether a meeting has happened. */
const meetingColumns = (today: string) => sql`
  ${MEETING_COLUMNS},
  case when m.date >= ${today}::date then 'upcoming'
    when m.minutes_published then 'minuted'
    when exists (select 1 from decisions d where d.council_id = m.council_id and d.meeting_id = m.id) then 'decided'
    when m.date > ${today}::date - ${AWAITED_DAYS}::int then 'awaiting'
    else 'none' end as status
`;

const MEETING_COLUMNS = sql`
  m.council_id as "councilId", m.id, m.date::text as date, m.start_time as "startTime", m.cancelled, (m.status is not distinct from ${REMOVED_STATUS}) as removed,
  m.status as "councilStatus",
  m.minutes_published as "minutesPublished", c.id as "committeeId", c.name_en as "committeeEn",
  c.name_cy as "committeeCy", c.kind,
  s.content->>'overviewEn' as "overviewEn", s.content->>'overviewCy' as "overviewCy",
  case when s.content is null then null else coalesce(s.content->>'mode', 'minutes') end as "summaryMode"
`;

const MEETING_JOINS = sql`
  join committees c on c.council_id = m.council_id and c.id = m.committee_id
  left join lateral (
    select content from summaries x where x.council_id = m.council_id and x.meeting_id = m.id
    order by x.created_at desc limit 1
  ) s on true
`;

export async function upcomingMeetings(councilId: string, limit = 8): Promise<MeetingRow[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const today = ukToday();
  return rows<MeetingRow>(sql`
    select ${meetingColumns(today)} from meetings m ${MEETING_JOINS}
    where m.council_id = ${councilId} and m.date >= ${today} and m.cancelled = false and not ${notAMeeting(sql`c`)}
    order by m.date, m.start_time nulls last, m.id
    limit ${limit}
  `);
}

/** The latest summarised meetings, for one council or (with null) all of them. */
export async function recentlySummarised(councilId: string | null, limit = 6): Promise<MeetingRow[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const today = ukToday();
  return rows<MeetingRow>(sql`
    select ${meetingColumns(today)} from meetings m ${MEETING_JOINS}
    where s.content is not null and coalesce(s.content->>'mode', 'minutes') = 'minutes' ${councilId ? sql`and m.council_id = ${councilId}` : sql``}
    order by m.date desc, m.id desc
    limit ${limit}
  `);
}

/**
 * A council's overview lists its main meetings first: summarised meetings of
 * full Council, Cabinet, scrutiny and planning from the last four months, and
 * other committees only to fill the list. Newest first, and only those that
 * decided something: about one in twenty minuted meetings had no decision.
 */
export async function recentlyDecided(councilId: string, limit = 8): Promise<MeetingRow[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const today = ukToday();
  const list = await rows<MeetingRow & { written: Array<string | null> | null; recorded: string[] }>(sql`
    select ${meetingColumns(today)}, jsonb_path_query_array(s.content, '$.items[*].decidedEn') as written,
      array(
        select a.title from decisions d join agenda_items a on a.council_id = d.council_id and a.id = d.agenda_item_id
        where d.council_id = m.council_id and d.meeting_id = m.id
      ) as recorded
    from meetings m ${MEETING_JOINS}
    where m.council_id = ${councilId} and s.content is not null and coalesce(s.content->>'mode', 'minutes') = 'minutes'
    order by (${MAIN} and m.date > ${today}::date - 120) desc, m.date desc, m.id desc
    limit ${limit * 3}
  `);
  const kept: MeetingRow[] = [];
  for (const { written, recorded, ...m } of list) if (kept.length < limit && decidedSomething(written ?? [], recorded)) kept.push(m);
  return kept.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
}

/** The next meetings of full Council, Cabinet, scrutiny and planning in the coming eight weeks, then other committees to fill the list. Soonest first. */
export async function comingUp(councilId: string, limit = 6): Promise<MeetingRow[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const today = ukToday();
  const list = await rows<MeetingRow>(sql`
    select ${meetingColumns(today)} from meetings m ${MEETING_JOINS}
    where m.council_id = ${councilId} and m.date >= ${today} and m.cancelled = false and not ${notAMeeting(sql`c`)}
    order by (${MAIN} and m.date < ${today}::date + 56) desc, m.date, m.start_time nulls last, m.id
    limit ${limit}
  `);
  return list.sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? "99").localeCompare(b.startTime ?? "99") || a.id - b.id);
}

export type MeetingWhen = "upcoming" | "past";

/**
 * A council's meetings, a page at a time. What it files among them that isn't one (its constitution, notices, decisions
 * made by one person) is left out unless it is asked for: as the kind "papers", or by its own committee.
 */
export async function listMeetings(
  councilId: string,
  opts: { kind?: ShownKind; when: MeetingWhen; page: number; committeeId?: number; hideCancelled?: boolean },
): Promise<{ rows: MeetingRow[]; total: number }> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const today = ukToday();
  const where = sql`
    m.council_id = ${councilId}
    ${opts.kind === "papers" ? sql`and ${notAMeeting(sql`c`)} and not ${testEntry(sql`c`)}` : opts.committeeId ? sql`` : sql`and not ${notAMeeting(sql`c`)}`}
    ${opts.kind === "policy" ? sql`and ${policyCommittee(sql`c`)}` : opts.kind && opts.kind !== "papers" ? sql`and c.kind = ${opts.kind} and not ${policyCommittee(sql`c`)}` : sql``}
    ${opts.committeeId ? sql`and m.committee_id = ${opts.committeeId}` : sql``}
    and m.status is distinct from ${REMOVED_STATUS}
    ${opts.hideCancelled ? sql`and not m.cancelled` : sql``}
    ${opts.when === "upcoming" ? sql`and m.date >= ${today}` : sql`and m.date < ${today}`}
  `;
  const order = opts.when === "upcoming" ? sql`m.date asc, m.start_time asc nulls last` : sql`m.date desc, m.start_time desc nulls last`;
  const [list, count] = await Promise.all([
    rows<MeetingRow & { titles: string[] | null }>(sql`
      select ${meetingColumns(today)},
        case when ${notAMeeting(sql`c`)} then array(
          select a.title from agenda_items a where a.council_id = m.council_id and a.meeting_id = m.id order by a.seq
        ) end as titles
      from meetings m ${MEETING_JOINS}
      where ${where} order by ${order}, m.id limit ${PAGE_SIZE} offset ${offsetFor(opts.page)}
    `),
    one<{ n: number }>(sql`
      select count(*)::int as n from meetings m join committees c on c.council_id = m.council_id and c.id = m.committee_id
      where ${where}
    `),
  ]);
  return {
    rows: list.map(({ titles, ...m }) => (titles ? { ...m, holds: whatItHolds(m.committeeEn, titles) } : m)),
    total: count?.n ?? 0,
  };
}

/** Whether the council files anything among its meetings that isn't one. */
export async function hasPapers(councilId: string): Promise<boolean> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("committees", "meetings");
  const r = await one<{ found: boolean }>(sql`
    select exists (
      select 1 from committees c
      where c.council_id = ${councilId} and ${notAMeeting(sql`c`)} and not ${testEntry(sql`c`)}
        and exists (select 1 from meetings m where m.council_id = c.council_id and m.committee_id = c.id and m.status is distinct from ${REMOVED_STATUS})
    ) as found
  `);
  return r?.found ?? false;
}

/** What we can read of a council's papers. */
export interface PapersHeld {
  /** We hold agenda items from this council. */
  agendas: boolean;
  /** We hold the words of its minutes, which summaries and most decisions come from. */
  minutes: boolean;
}

/**
 * What we can read of each council's papers, by council. Some councils' systems give us their meetings and
 * councillors only, and some publish their minutes as documents. Their pages have to say that we can't read them:
 * an empty list must never look like a council that has decided nothing, or published nothing.
 */
export async function papersHeld(): Promise<Record<string, PapersHeld>> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("meetings");
  const list = await rows<{ id: string } & PapersHeld>(sql`
    select c.id,
      exists (select 1 from agenda_items a where a.council_id = c.id) as agendas,
      exists (select 1 from agenda_items a where a.council_id = c.id and a.minutes is not null) as minutes
    from (select distinct council_id as id from meetings) c
  `);
  return Object.fromEntries(list.map(({ id, agendas, minutes }) => [id, { agendas, minutes }]));
}

/** One council's entry in papersHeld, asked for on its own: a page about one council never waits for the others' to be read. */
export async function papersOf(councilId: string): Promise<PapersHeld> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("meetings");
  const r = await one<PapersHeld>(sql`
    select exists (select 1 from agenda_items a where a.council_id = ${councilId}) as agendas,
      exists (select 1 from agenda_items a where a.council_id = ${councilId} and a.minutes is not null) as minutes
  `);
  return r ?? { agendas: false, minutes: false };
}

export interface MeetingDetail extends MeetingRow {
  location: string | null;
  agendaPublished: boolean;
  /** The meeting's own page, for councils not on ModernGov. */
  sourceUrl: string | null;
  recordingUrl: string | null;
  /** Papers for the whole meeting rather than one item, such as the minutes. */
  papers: Array<{ id: number; title: string; url: string }>;
  summary: MeetingSummaryContent | null;
  summaryModel: string | null;
  items: Array<{
    id: number;
    number: string | null;
    title: string;
    minutes: string | null;
    decision: string | null;
    documents: Array<{ id: number; title: string; url: string }>;
  }>;
  attendance: Array<{
    councillorId: number;
    name: string;
    status: AttendanceStatus;
    /** The council's own word for it, shown where it is none of ours. */
    statusRaw: string | null;
    role: string | null;
    partyId: string | null;
    partyLabel: string | null;
  }>;
  declarations: Array<{
    councillorId: number | null;
    name: string;
    kind: string;
    natureEn: string | null;
    natureCy: string | null;
    agendaItemId: number | null;
    item: string | null;
  }>;
  hasDeclarationsMinute: boolean;
  /** Days since the meeting: 0 on the day, below 0 before it. */
  daysAgo: number;
  /** Its committee has met again since, and approves the last meeting's minutes when it does. */
  metSince: boolean;
  /** The same committee's meeting on the day the council says this one has moved to, where we hold it. */
  movedTo: { id: number; cancelled: boolean } | null;
}

export async function getMeeting(councilId: string, id: number): Promise<MeetingDetail | null> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings", `meeting:${councilId}:${id}`);
  const today = ukToday();
  const m = await one<MeetingRow & Pick<MeetingDetail, "location" | "agendaPublished" | "sourceUrl" | "recordingUrl" | "daysAgo" | "metSince">>(sql`
    select ${meetingColumns(today)}, m.location, m.agenda_published as "agendaPublished", m.source_url as "sourceUrl", m.recording_url as "recordingUrl",
      (${today}::date - m.date)::int as "daysAgo",
      exists (
        select 1 from meetings x
        where x.council_id = m.council_id and x.committee_id = m.committee_id and x.date > m.date and x.date < ${today}::date and not x.cancelled
      ) as "metSince"
    from meetings m ${MEETING_JOINS}
    where m.council_id = ${councilId} and m.id = ${id}
  `);
  if (!m) return null;
  const moved = standingOf(m.councilStatus, m.date);
  const [movedTo, summary, items, attendance, declarations, papers] = await Promise.all([
    moved.kind !== "moved-to" || !moved.day ? Promise.resolve(null) : one<{ id: number; cancelled: boolean }>(sql`
      select id, cancelled from meetings
      where council_id = ${councilId} and committee_id = ${m.committeeId} and date = ${moved.day}::date and id <> ${id} and status is distinct from ${REMOVED_STATUS}
      order by cancelled, id desc limit 1
    `),
    one<{ content: MeetingSummaryContent; model: string }>(sql`
      select content, model from summaries where council_id = ${councilId} and meeting_id = ${id}
      order by created_at desc limit 1
    `),
    rows<MeetingDetail["items"][number]>(sql`
      select a.id, a.number, a.title, a.minutes, d.text as decision,
        coalesce((
          select json_agg(json_build_object('id', x.id, 'title', x.title, 'url', x.url) order by x.id)
          from documents x where x.council_id = a.council_id and x.agenda_item_id = a.id
        ), '[]'::json) as documents
      from agenda_items a
      left join decisions d on d.council_id = a.council_id and d.agenda_item_id = a.id
      where a.council_id = ${councilId} and a.meeting_id = ${id}
      order by a.seq
    `),
    rows<MeetingDetail["attendance"][number]>(sql`
      select a.councillor_id as "councillorId", p.name, a.status, a.status_raw as "statusRaw", a.role, p.party_id as "partyId", p.party_label as "partyLabel"
      from attendance a join councillors p on p.council_id = a.council_id and p.id = a.councillor_id
      where a.council_id = ${councilId} and a.meeting_id = ${id}
        -- Licensing panels list every councillor who could have been called, most of them as "Not required".
        and coalesce(a.status_raw, '') !~* '^not required'
      order by case when a.role ilike '%chair%' then 0 else 1 end, p.name
    `),
    rows<MeetingDetail["declarations"][number]>(sql`
      select d.councillor_id as "councillorId", coalesce(p.name, d.name_as_recorded) as name, d.kind,
        d.nature_en as "natureEn", d.nature_cy as "natureCy", d.agenda_item_id as "agendaItemId", d.item_as_recorded as item
      from declarations d left join councillors p on p.council_id = d.council_id and p.id = d.councillor_id
      where d.council_id = ${councilId} and d.meeting_id = ${id}
      order by d.id
    `),
    rows<MeetingDetail["papers"][number]>(sql`
      select id, title, url from documents
      where council_id = ${councilId} and meeting_id = ${id} and agenda_item_id is null
      order by title
    `),
  ]);
  const hasDeclarationsMinute = items.some(
    (i) => i.minutes && /declarations? of interest|datganiadau o fuddiant/i.test(i.title),
  );
  return {
    ...m,
    summary: summary?.content ?? null,
    summaryModel: summary?.model ?? null,
    items,
    attendance: attendance.map((a) => ({ ...a, name: personName(a.name) })),
    declarations: declarations.map((d) => ({ ...d, name: personName(d.name) })),
    papers,
    hasDeclarationsMinute,
    movedTo,
  };
}

/* -------------------------------------------------------------------------- */
/* Committees                                                                  */
/* -------------------------------------------------------------------------- */

export interface CommitteeRow {
  id: number;
  nameEn: string;
  nameCy: string | null;
  kind: CommitteeKind;
  members: number;
  nextMeeting: string | null;
  lastMeeting: string | null;
}

export async function listCommittees(councilId: string): Promise<CommitteeRow[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("committees", "meetings");
  const today = ukToday();
  const list = await rows<CommitteeRow>(sql`
    select c.id, c.name_en as "nameEn", c.name_cy as "nameCy", c.kind,
      (select count(*)::int from committee_members x where x.council_id = c.council_id and x.committee_id = c.id and x.role not in ('substitute', 'observer')) as members,
      (select min(date)::text from meetings m where m.council_id = c.council_id and m.committee_id = c.id and m.date >= ${today} and not m.cancelled) as "nextMeeting",
      (select max(date)::text from meetings m where m.council_id = c.council_id and m.committee_id = c.id and m.date < ${today} and not m.cancelled) as "lastMeeting"
    from committees c
    where c.council_id = ${councilId} and c.active
      and exists (select 1 from meetings m where m.council_id = c.council_id and m.committee_id = c.id)
    order by c.name_en
  `);
  return list.filter((c) => !isTestEntry(c.nameEn));
}

export interface CommitteeDetail {
  id: number;
  nameEn: string;
  nameCy: string | null;
  kind: CommitteeKind;
  sourceUrl: string | null;
  members: Array<{ id: number; name: string; role: string; roleRaw: string | null; partyId: string | null; partyLabel: string | null }>;
  /** The council marks it as one that no longer meets. */
  closed: boolean;
  /** We hold neither a meeting nor a member of it, so its page has nothing to find. */
  empty: boolean;
  /** Where the council has set this committee up again under the same name: the one it has now. */
  now: number | null;
  /** Earlier ones of the same name, with the day each last met, latest first. */
  before: Array<{ id: number; last: string }>;
}

export async function getCommittee(councilId: string, id: number): Promise<CommitteeDetail | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("committees", "councillors", "meetings");
  const c = await one<Omit<CommitteeDetail, "members" | "closed" | "empty" | "now" | "before"> & { active: boolean; met: boolean }>(sql`
    select c.id, c.name_en as "nameEn", c.name_cy as "nameCy", c.kind, c.source_url as "sourceUrl", c.active,
      exists (select 1 from meetings m where m.council_id = c.council_id and m.committee_id = c.id and m.status is distinct from ${REMOVED_STATUS}) as met
    from committees c where c.council_id = ${councilId} and c.id = ${id}
  `);
  if (!c) return null;
  const { active, met, ...committee } = c;
  const [members, namesakes] = await Promise.all([
    rows<CommitteeDetail["members"][number]>(sql`
      select p.id, p.name, x.role, x.role_raw as "roleRaw", p.party_id as "partyId", p.party_label as "partyLabel"
      from committee_members x join councillors p on p.council_id = x.council_id and p.id = x.councillor_id
      where x.council_id = ${councilId} and x.committee_id = ${id}
      order by case x.role when 'chair' then 0 when 'vice-chair' then 1 when 'member' then 2 else 3 end, p.name
    `),
    rows<{ id: number; last: string }>(sql`
      select c.id, max(m.date)::text as last
      from committees c join meetings m on m.council_id = c.council_id and m.committee_id = c.id and not m.cancelled
      where c.council_id = ${councilId} and c.active <> ${active} and lower(btrim(c.name_en)) = lower(btrim(${c.nameEn}::text))
      group by 1 order by 2 desc
    `),
  ]);
  return { ...committee, members: members.map((m) => ({ ...m, name: personName(m.name) })), closed: !active, empty: !met && !members.length, now: active ? null : (namesakes[0]?.id ?? null), before: active ? namesakes : [] };
}

/* -------------------------------------------------------------------------- */
/* Councillors and wards                                                       */
/* -------------------------------------------------------------------------- */

export interface CouncillorRow {
  id: number;
  name: string;
  honorific: string | null;
  partyId: string | null;
  partyLabel: string | null;
  wardSlug: string | null;
  wardEn: string | null;
  wardCy: string | null;
  current: boolean;
  /** Elected by the whole area to run the council, and holding none of its seats. */
  mayor: boolean;
  keyPosts: string[];
  /** The neighbour that elected them, for someone held here only because the two councils share committees. */
  electedTo: string | null;
}

const councillorColumns = (councilId: string) => sql`
  p.id, p.name, p.honorific, p.party_id as "partyId", p.party_label as "partyLabel", p.ward_slug as "wardSlug",
  w.name_en as "wardEn", w.name_cy as "wardCy", p.current, ${IS_ELECTED_MAYOR} as mayor, p.key_posts as "keyPosts", ${electedTo(councilId)} as "electedTo"
`;

/** An office the council writes with their name belongs with their posts, unless one of those says it already. */
function postsOf(p: CouncillorRow): string[] {
  const office = officeInName(p.name)?.toLowerCase();
  const said = !office || p.mayor || p.keyPosts.some((k) => office.includes(k.toLowerCase()) || k.toLowerCase().includes(office));
  return said ? p.keyPosts : [officeInName(p.name)!, ...p.keyPosts];
}

/**
 * A councillor as the pages show them: no ward where the council's word for it isn't one ("No Ward"), their name alone,
 * first name first, and someone the council marks as having died among those who served.
 */
const shown = <T extends CouncillorRow>(councilId: string, p: T): T => ({
  ...p,
  ...(isWard(p.wardSlug, councilId) ? {} : { wardSlug: null, wardEn: null, wardCy: null }),
  name: personName(p.name),
  keyPosts: postsOf(p),
  current: p.current && !DIED.test(p.name),
});

export async function listCouncillors(councilId: string): Promise<CouncillorRow[]> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("councillors");
  const list = await rows<CouncillorRow>(sql`
    select ${councillorColumns(councilId)}
    from councillors p left join wards w on w.council_id = p.council_id and w.slug = p.ward_slug
    where p.council_id = ${councilId}
    order by w.name_en, p.name
  `);
  return list.map((p) => shown(councilId, p));
}

export interface CouncillorDetail extends CouncillorRow {
  photoUrl: string | null;
  email: string | null;
  phone: string | null;
  termStart: string | null;
  /** Their own page on the council's site, where it isn't a ModernGov page. */
  sourceUrl: string | null;
  /** The council's own attendance record for the current year, where it publishes one (the Vale of Glamorgan). */
  officialAttendance: {
    period: string | null;
    rows: Array<{ name: string; committeeId: number | null; held: number | null; attended: number | null; apologies: number | null }>;
  } | null;
  committees: Array<{ id: number; nameEn: string; nameCy: string | null; role: string; roleRaw: string | null }>;
  attendance: { expected: number; attended: number };
  /**
   * The first date the attendance figures cover: twelve months ago, or the
   * earliest meeting OpenCouncil holds for the council if that is later.
   */
  attendanceFrom: string | null;
  /** Whether attendance covers the full twelve months. */
  attendanceFull: boolean;
  /** Whether this council's figures can be set beside each other (some councils don't publish who was absent). */
  attendanceComparable: boolean;
  /** The middle attendance figure among the council's current councillors, and how many it covers. Only with at least six months of meetings. */
  attendanceMiddle: { of: number; median: number } | null;
  /** How many were found in all, where the lists below stop at the latest few dozen. Null when the papers can't tell this councillor from another. */
  found: { declarations: number; mentions: number | null; questions: number | null; motions: number | null };
  /** Questions, motions and other agenda items that name them, the latest 40. */
  mentions: Array<{
    meetingId: number;
    date: string;
    committeeEn: string;
    committeeCy: string | null;
    itemId: number;
    /** The agenda item's. */
    title: string;
    /** What the agenda says beside their name, where that adds something to the title. */
    words: string | null;
    kind: MentionKind;
  }>;
  /** No mentions are shown because another councillor has the same surname and first initial. */
  mentionsAmbiguous: boolean;
  /** Declarations come from summarised meetings only: the latest 50. */
  declarations: Array<{
    meetingId: number;
    date: string;
    committeeEn: string;
    committeeCy: string | null;
    kind: string;
    natureEn: string | null;
    natureCy: string | null;
    item: string | null;
  }>;
}

export async function getCouncillor(councilId: string, id: number): Promise<CouncillorDetail | null> {
  "use cache";
  cacheLife("hours");
  cacheTag("councillors", "meetings");
  const today = ukToday();
  // How far back this council's meetings go in OpenCouncil: attendance can't cover more than that.
  const loaded = await one<{ first: string | null }>(sql`
    select min(m.date)::text as first from meetings m
    where m.council_id = ${councilId} and exists (select 1 from attendance a where a.council_id = m.council_id and a.meeting_id = m.id)
  `);
  const yearAgo = new Date(Date.parse(`${today}T12:00:00Z`) - 365 * 86_400_000).toISOString().slice(0, 10);
  const attendanceFrom = loaded?.first ? (loaded.first > yearAgo ? loaded.first : yearAgo) : null;
  const attendanceFull = Boolean(loaded?.first && loaded.first <= yearAgo);
  const sixMonthsAgo = new Date(Date.parse(`${today}T12:00:00Z`) - 182 * 86_400_000).toISOString().slice(0, 10);
  // The Vale of Glamorgan's minutes list who was present and who sent apologies, but not who was absent, and not every
  // name can be matched: its rates aren't comparable.
  const attendanceComparable = councilId !== "vale-of-glamorgan";
  const canCompare = attendanceComparable && Boolean(loaded?.first && loaded.first <= sixMonthsAgo);
  const p = await one<CouncillorRow & Pick<CouncillorDetail, "photoUrl" | "email" | "phone" | "termStart" | "sourceUrl" | "officialAttendance">>(sql`
    select ${councillorColumns(councilId)}, p.photo_url as "photoUrl", p.email, p.phone, p.term_start::text as "termStart",
      p.source_url as "sourceUrl", p.official_attendance as "officialAttendance"
    from councillors p left join wards w on w.council_id = p.council_id and w.slug = p.ward_slug
    where p.council_id = ${councilId} and p.id = ${id}
  `);
  if (!p) return null;
  const [committees, att, declarations] = await Promise.all([
    rows<CouncillorDetail["committees"][number]>(sql`
      select c.id, c.name_en as "nameEn", c.name_cy as "nameCy", x.role, x.role_raw as "roleRaw"
      from committee_members x join committees c on c.council_id = x.council_id and c.id = x.committee_id
      where x.council_id = ${councilId} and x.councillor_id = ${id} and c.active
      order by case x.role when 'chair' then 0 when 'vice-chair' then 1 when 'member' then 2 else 3 end, c.name_en
    `),
    // Meetings where they were expected: attended (present, substitute for someone else) or not (apologies, sent a substitute, absent).
    one<{ expected: number; attended: number }>(sql`
      select count(*) filter (where a.status in ('present', 'apologies', 'sent_substitute', 'absent') and ${MEMBER_ROLE})::int as expected,
        count(*) filter (where a.status = 'present' and ${MEMBER_ROLE})::int as attended
      from attendance a join meetings m on m.council_id = a.council_id and m.id = a.meeting_id
      where a.council_id = ${councilId} and a.councillor_id = ${id}
        and m.date > (${today}::date - interval '12 months') and m.date <= ${today}
    `),
    rows<CouncillorDetail["declarations"][number] & { total: number }>(sql`
      select count(*) over ()::int as total, d.meeting_id as "meetingId", m.date::text as date, c.name_en as "committeeEn", c.name_cy as "committeeCy",
        d.kind, d.nature_en as "natureEn", d.nature_cy as "natureCy", d.item_as_recorded as item
      from declarations d
      join meetings m on m.council_id = d.council_id and m.id = d.meeting_id
      join committees c on c.council_id = m.council_id and c.id = m.committee_id
      where d.council_id = ${councilId} and d.councillor_id = ${id}
      order by m.date desc limit 50
    `),
  ]);
  const [middle, named] = await Promise.all([
    // Each current councillor's attendance rate over the same 12 months, for those expected at five or more meetings.
    !canCompare ? Promise.resolve(null) : one<{ of: number; median: number }>(sql`
      with rates as (
        select a.councillor_id as id,
          count(*) filter (where a.status = 'present' and ${MEMBER_ROLE})::float8
            / nullif(count(*) filter (where a.status in ('present', 'apologies', 'sent_substitute', 'absent') and ${MEMBER_ROLE}), 0) as rate,
          count(*) filter (where a.status in ('present', 'apologies', 'sent_substitute', 'absent') and ${MEMBER_ROLE}) as expected
        from attendance a
        join meetings m on m.council_id = a.council_id and m.id = a.meeting_id
        join councillors p on p.council_id = a.council_id and p.id = a.councillor_id and p.current
        where a.council_id = ${councilId} and m.date > (${today}::date - interval '12 months') and m.date <= ${today}
        group by a.councillor_id
      ), eligible as (select * from rates where expected >= 5 and rate is not null)
      select count(*)::int as of, (percentile_cont(0.5) within group (order by rate))::float8 as median
      from eligible having bool_or(id = ${id})
    `),
    mentionsOf(councilId, personName(p.name), id, p.mayor),
  ]);
  return {
    ...shown(councilId, p),
    committees,
    attendance: att ?? { expected: 0, attended: 0 },
    attendanceFrom,
    attendanceFull,
    attendanceComparable,
    attendanceMiddle: middle ?? null,
    found: {
      declarations: declarations[0]?.total ?? 0,
      mentions: named && named.total,
      questions: named && named.questions,
      motions: named && named.motions,
    },
    mentions: named?.items ?? [],
    mentionsAmbiguous: named === null,
    declarations: declarations.map((d) => ({
      meetingId: d.meetingId,
      date: d.date,
      committeeEn: d.committeeEn,
      committeeCy: d.committeeCy,
      kind: d.kind,
      natureEn: d.natureEn,
      natureCy: d.natureCy,
      item: d.item,
    })),
  };
}

// Written as agenda_items_words_idx in the schema is, so that Postgres uses it: the words of an item's title and of the part of its agenda that is read for names.
const ITEM_WORDS = sql`to_tsvector('simple', regexp_replace(a.title || ' ' || left(coalesce(a.agenda_text, ''), 4000), '[^[:alpha:]]+', ' ', 'g'))`;

/** The longest run of plain letters in a surname: a quick test for whether a text can hold it, whatever is done with an apostrophe or accent. */
const plainest = (surname: string) => surname.split(/[^a-z]+/i).reduce((a, b) => (b.length > a.length ? b : a), "");

/**
 * What agendas say of a councillor, newest first: questions they asked, motions they put or seconded, and other items that
 * name them (src/lib/mentions.ts). Null when another councillor has the same surname and first initial, so a match could
 * be either of them. The counts are of everything found, and the items the latest 40.
 */
async function mentionsOf(
  councilId: string,
  name: string,
  id: number,
  mayor: boolean,
): Promise<{ total: number; questions: number; motions: number; items: CouncillorDetail["mentions"] } | null> {
  const who = nameParts(name);
  if (!who) return { total: 0, questions: 0, motions: 0, items: [] };
  const others = await rows<{ name: string; current: boolean }>(sql`
    select name, current from councillors where council_id = ${councilId} and id <> ${id}
  `);
  const fold = (x: string) => x.toLowerCase();
  const same = others
    .map((o) => ({ name: personName(o.name), current: o.current }))
    // Someone held twice under one name, once as a former councillor, is the same person.
    .filter((o) => o.current || fold(o.name) !== fold(name))
    .map((o) => nameParts(o.name))
    .filter((o) => o && fold(o.surname) === fold(who.surname));
  if (same.some((o) => fold(o!.given[0][0]) === fold(who.given[0][0]))) return null;
  const pattern = namePattern({ ...who, mayor, shared: same.length > 0 });
  const named = `(?:${pattern})\\M`;
  const agenda = sql`left(coalesce(a.agenda_text, ''), 4000)`;
  const holds = `%${plainest(who.surname)}%`;
  const found = await rows<{ id: number; meetingId: number; date: string; committeeEn: string; committeeCy: string | null; title: string; lines: string[] }>(sql`
    select a.id, a.meeting_id as "meetingId", m.date::text as date, c.name_en as "committeeEn", c.name_cy as "committeeCy", a.title,
      array(select left(x.line[1], 700) from regexp_matches(${agenda}, ${`([^\n]*${named}[^\n]*(?:\n+[^\n]+)?)`}, 'gi') as x(line)) as lines
    from agenda_items a
    join meetings m on m.council_id = a.council_id and m.id = a.meeting_id
    join committees c on c.council_id = m.council_id and c.id = m.committee_id
    where a.council_id = ${councilId} and not a.is_restricted and not m.cancelled and m.status is distinct from ${REMOVED_STATUS}
      and ${ITEM_WORDS} @@ websearch_to_tsquery('simple', regexp_replace(${surnameSearch(who.surname)}, '[^[:alpha:]"]+', ' ', 'g'))
      and ((a.title ilike ${holds} and a.title ~* ${named}) or (a.agenda_text ilike ${holds} and ${agenda} ~* ${named}))
    order by m.date desc, m.id, a.seq
  `);
  const inItem = new RegExp(pattern, "iu");
  const all = found.flatMap(({ lines, title, id: itemId, ...r }) => mentionsIn({ title, lines }, inItem).map((m) => ({ ...r, ...m, itemId, title })));
  const count = (kind: MentionKind) => all.filter((m) => m.kind === kind).length;
  return { total: all.length, questions: count("question"), motions: count("motion"), items: all.slice(0, 40) };
}

export interface WardDetail {
  slug: string;
  nameEn: string;
  nameCy: string | null;
  /** Those the council lists for it now: an empty seat isn't on its list, so this doesn't say how many seats there are. */
  councillors: Array<CouncillorRow & Pick<CouncillorDetail, "email" | "phone">>;
}

export async function getWard(councilId: string, slug: string): Promise<WardDetail | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("councillors");
  if (!isWard(slug, councilId)) return null;
  const w = await one<Omit<WardDetail, "councillors">>(sql`
    select w.slug, w.name_en as "nameEn", w.name_cy as "nameCy" from wards w
    where w.council_id = ${councilId} and w.slug = ${slug} and not ${neighbourWard(councilId)}
  `);
  if (!w) return null;
  const councillors = await rows<WardDetail["councillors"][number]>(sql`
    select ${councillorColumns(councilId)}, p.email, p.phone
    from councillors p left join wards w on w.council_id = p.council_id and w.slug = p.ward_slug
    where p.council_id = ${councilId} and p.ward_slug = ${slug} and p.current
    order by p.name
  `);
  return { ...w, councillors: councillors.map((p) => shown(councilId, p)).filter((p) => p.current && !p.mayor) };
}

/** How many councillors hold a seat, and how many wards they were elected in. */
export async function councilFacts(councilId: string): Promise<{ councillors: number; wards: number }> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("councillors");
  const seats = await rows<{ ward: string | null; n: number }>(sql`
    select p.ward_slug as ward, count(*)::int as n from councillors p where p.council_id = ${councilId} and ${HOLDS_SEAT} group by 1`);
  return { councillors: seats.reduce((n, s) => n + s.n, 0), wards: seats.filter((s) => isWard(s.ward, councilId)).length };
}

/**
 * The day a council's own records were last read, when that is more than a week ago: its website has stopped answering, so
 * what is shown is the last good record. Null when the reads are up to date, or none was ever made. For a council that has
 * said no to us it is given at once, because no other read will come.
 */
export async function lastReadIfLate(councilId: string): Promise<string | null> {
  "use cache";
  // Every page of a council asks, so its tag is its own: each time one is sent, Vercel saves all of those pages again.
  // The nightly read-days job sends it only when a council has gone silent or answers once more.
  cacheLife("pipeline");
  cacheTag("read-days");
  const today = ukToday();
  const r = await one<{ last: string | null }>(sql`select ${lastReadOf(sql`${councilId}`)} as last`);
  return r?.last && (saidNo(councilId) || r.last < addDays(today, -LATE_AFTER_DAYS)) ? r.last : null;
}

/* -------------------------------------------------------------------------- */
/* Pipeline status                                                             */
/* -------------------------------------------------------------------------- */

export interface JobStatus {
  job: string;
  finishedAt: string | null;
  status: string;
}

/** How long a job can still be at work: GitHub ends every run of ours well before. One that has been "running" for longer was cut short. */
const LONGEST_RUN_HOURS = 6;

export async function pipelineStatus(): Promise<JobStatus[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("reference", "meetings");
  return rows<JobStatus>(sql`
    select distinct on (job) job, coalesce(finished_at, started_at)::text as "finishedAt",
      case when status = 'running' and started_at < now() - make_interval(hours => ${LONGEST_RUN_HOURS}) then 'stopped' else status end as status
    from pipeline_runs where ${WHOLE_RUN} order by job, started_at desc
  `);
}

/** Whether we hold any of a council's meetings. Where we don't, its pages say that its records are missing here (NoRecords). */
export async function hasMeetings(councilId: string): Promise<boolean> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("meetings");
  const r = await one<{ n: number }>(sql`select count(*)::int as n from (select 1 from meetings where council_id = ${councilId} limit 1) x`);
  return (r?.n ?? 0) > 0;
}

export interface SiteStats {
  councils: number;
  meetings: number;
  decisions: number;
  councillors: number;
}

/** Headline counts for the home page. */
export async function siteStats(): Promise<SiteStats> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings", "councillors");
  // A council counts once we hold its meetings: councillors alone aren't enough.
  const r = await one<SiteStats>(sql`
    select
      (select count(distinct council_id)::int from meetings) as councils,
      (select count(*)::int from meetings m join committees c on c.council_id = m.council_id and c.id = m.committee_id
         where not m.cancelled and m.date <= current_date and not ${notAMeeting(sql`c`)}) as meetings,
      (select count(*)::int from decisions) as decisions,
      (select count(*)::int from councillors p where ${HOLDS_SEAT}) as councillors
  `);
  return r ?? { councils: 0, meetings: 0, decisions: 0, councillors: 0 };
}

export interface CouncilActivity {
  councilId: string;
  councillors: number;
  meetings: number;
  decisions: number;
  summarised: number;
  /** Share of expected attendances where the councillor attended, last 12 months. */
  attendance: number | null;
  /** Whether OpenCouncil holds the council's meetings for the whole of the last 12 months. */
  fullYear: boolean;
}

/**
 * Activity over the last 12 months: each council's, or that of the one named. A page about one council names it. To
 * count a year of every council's meetings and attendance takes the database more than a second.
 */
export async function councilActivity(council?: string): Promise<CouncilActivity[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings", "councillors");
  return rows<CouncilActivity>(sql`
    select c.id as "councilId",
      coalesce((select min(m.date) <= current_date - 365 from meetings m where m.council_id = c.id), false) as "fullYear",
      (select count(*)::int from councillors p where p.council_id = c.id and ${HOLDS_SEAT}) as councillors,
      (select count(*)::int from meetings m join committees k on k.council_id = m.council_id and k.id = m.committee_id
         where m.council_id = c.id and not m.cancelled and m.date > current_date - 365 and m.date <= current_date
           and not ${notAMeeting(sql`k`)}) as meetings,
      (select count(*)::int from decisions d join meetings m on m.council_id = d.council_id and m.id = d.meeting_id
         where d.council_id = c.id and m.date > current_date - 365) as decisions,
      (select count(*)::int from summaries s join meetings m on m.council_id = s.council_id and m.id = s.meeting_id
         where s.council_id = c.id and m.date > current_date - 365 and coalesce(s.content->>'mode', 'minutes') = 'minutes') as summarised,
      (select (count(*) filter (where a.status = 'present' and ${MEMBER_ROLE})::float8
               / nullif(count(*) filter (where a.status in ('present', 'apologies', 'sent_substitute', 'absent') and ${MEMBER_ROLE}), 0))
         from attendance a join meetings m on m.council_id = a.council_id and m.id = a.meeting_id
         where a.council_id = c.id and m.date > current_date - 365 and m.date <= current_date) as attendance
    from councils c
    where c.active ${council ? sql`and c.id = ${council}` : sql``}
  `);
}

export interface BudgetPaper {
  meetingId: number;
  date: string;
  committeeEn: string;
  committeeCy: string | null;
  itemId: number;
  title: string;
  documents: number;
}

/**
 * Budget papers: items about the budget or council tax at full Council and
 * Cabinet meetings (the main committees' where there is no Cabinet), newest
 * first, with how many documents each has.
 */
export async function budgetPapers(councilId: string, limit = 24): Promise<BudgetPaper[]> {
  "use cache";
  cacheLife("days");
  cacheTag("meetings");
  return rows<BudgetPaper>(sql`
    select m.id as "meetingId", m.date::text as date, c.name_en as "committeeEn", c.name_cy as "committeeCy",
      a.id as "itemId", a.title,
      (select count(*)::int from documents d where d.council_id = a.council_id and d.agenda_item_id = a.id) as documents
    from agenda_items a
    join meetings m on m.council_id = a.council_id and m.id = a.meeting_id
    join committees c on c.council_id = m.council_id and c.id = m.committee_id
    where a.council_id = ${councilId} and ${leadMeeting(sql`c`)} and not m.cancelled
      and (a.title ~* '\\m(budget|council tax|medium[- ]term financial|revenue support|capital programme|treasury management)')
      and a.title !~* '\\m(monitoring|outturn)\\M'
    order by m.date desc, a.seq
    limit ${limit}
  `);
}

/**
 * The next seven days, today first: for each day, how many meetings of each
 * kind of committee are due, leaving out cancelled meetings.
 */
export async function weekAhead(councilId: string): Promise<Array<{ date: string; kinds: Array<{ kind: ShownKind; n: number }> }>> {
  "use cache";
  cacheLife("hours");
  cacheTag("meetings");
  const today = ukToday();
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const found = await rows<{ date: string; kind: CommitteeKind; committee: string }>(sql`
    select m.date::text as date, c.kind, c.name_en as committee
    from meetings m join committees c on c.council_id = m.council_id and c.id = m.committee_id
    where m.council_id = ${councilId} and not m.cancelled and m.date between ${days[0]} and ${days[6]} and not ${notAMeeting(sql`c`)}`);
  // In the order the meetings page lists kinds.
  const order = shownKinds(councilId);
  return days.map((date) => {
    const counts = new Map<ShownKind, number>();
    for (const m of found) {
      const kind = shownKind(councilId, m.kind, m.committee);
      if (m.date === date) counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    return { date, kinds: [...counts].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([kind, n]) => ({ kind, n })) };
  });
}
