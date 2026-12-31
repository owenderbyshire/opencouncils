import "server-only";
import { asReader, authorityById, authoritySource, AUTHORITIES, isTestCommittee, siteOf, type Authority, type AuthoritySource, type WhyMissing } from "@data/curated/authorities";
import { councilConfig } from "@data/curated/councils";
import { cacheLife, cacheTag } from "next/cache";
import { ukToday } from "@/i18n/format";
import { REMOVED_STATUS, standingOf, type MeetingStanding } from "@/lib/meeting-status";
import { isNotAMeeting } from "@/lib/not-meetings";
import { meetingUrl } from "@/lib/official-urls";
import { SITE } from "@/lib/site";
import type { MeetingSummaryContent } from "@/lib/summary";
import { leftOut, one, rows, sql } from "./db";
import { meetingsExport, type ApiList, type ApiMeetingsExport } from "./open-data";

/**
 * England's strategic authorities (data/curated/authorities.ts). Their records are in the `authorities` part of the
 * database, and every query here names it: `authorities.meetings`, never `meetings`, which is the councils'.
 */

/** Everything the nightly `authorities` job stores. */
const TAG = "authorities";

/** The publisher's own page for a meeting. */
function officialUrl({ authority, source }: { authority: Authority; source: AuthoritySource }, id: number): string | null {
  const site = source.from.system === "council" ? councilConfig(source.from.council) : asReader(authority, source);
  return site?.moderngovBase ? meetingUrl(site, id) : null;
}

const sourceIds = (list: readonly Authority[]) => sql.join(list.flatMap((a) => a.sources.map((s) => sql`${s.id}`)), sql`, `);

export interface AuthorityMeeting {
  source: string;
  id: number;
  date: string;
  startTime: string | null;
  cancelled: boolean;
  /** How it stands, in the publisher's word for it (src/lib/meeting-status.ts). */
  status: string | null;
  committee: string;
  /** Decisions held, in the authority's own words. */
  decisions: number;
  summarised: boolean;
}

export interface AuthorityHeld {
  /** Meetings held so far, by authority. */
  meetings: number;
  last: string | null;
  next: string | null;
}

/** What there is to say of whether a meeting is held on its day, or null. A date that has passed is no longer provisional or on the move. */
export function authorityStanding(m: { status: string | null; cancelled: boolean; date: string }, today: string): (MeetingStanding & { kind: Exclude<MeetingStanding["kind"], "on"> }) | null {
  const s = standingOf(m.status, m.date);
  if (s.kind === "on") return m.cancelled ? { kind: "cancelled", day: null } : null;
  if (m.date < today && !m.cancelled) return null;
  return { ...s, kind: s.kind };
}

/** What is held for each authority we read, by its id. Null when it couldn't be looked up, which is never "none". */
export async function authoritiesHeld(): Promise<Record<string, AuthorityHeld> | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG);
  const today = ukToday();
  const found = await rows<AuthorityMeeting>(meetingRows(AUTHORITIES)).catch(leftOut(null));
  if (!found) return null;
  const held: Record<string, AuthorityHeld> = {};
  for (const m of found.filter(shown)) {
    if (m.cancelled) continue;
    const h = (held[authoritySource(m.source)!.authority.id] ??= { meetings: 0, last: null, next: null });
    if (m.date < today) {
      h.meetings++;
      if (!h.last || m.date > h.last) h.last = m.date;
    } else if (!h.next || m.date < h.next) h.next = m.date;
  }
  return held;
}

const meetingRows = (list: readonly Authority[]) => sql`
  select m.council_id as source, m.id, m.date::text as date, m.start_time as "startTime", m.cancelled, m.status, c.name_en as committee,
    (select count(*)::int from authorities.decisions d where d.council_id = m.council_id and d.meeting_id = m.id) as decisions,
    exists (select 1 from authorities.summaries s where s.council_id = m.council_id and s.meeting_id = m.id) as summarised
  from authorities.meetings m join authorities.committees c on c.council_id = m.council_id and c.id = m.committee_id
  where m.council_id in (${sourceIds(list)}) and m.status is distinct from ${REMOVED_STATUS}
  order by m.date, m.start_time nulls last, m.council_id, m.id`;

/** A supplier's trials, notices and one person's decisions stand among the meetings, as they do at councils. */
const shown = (m: { committee: string }) => !isTestCommittee(m.committee) && !isNotAMeeting(m.committee);

/** How many past meetings an authority's page lists. */
export const RECENT = 30;

export type ListedMeeting = AuthorityMeeting & { standing: ReturnType<typeof authorityStanding> };

/** An authority's meetings to come, soonest first, and its latest ones. */
export async function authorityMeetings(id: string): Promise<{ upcoming: ListedMeeting[]; recent: ListedMeeting[]; earlier: number }> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG);
  const authority = authorityById(id);
  if (!authority?.sources.length) return { upcoming: [], recent: [], earlier: 0 };
  const today = ukToday();
  const all = (await rows<AuthorityMeeting>(meetingRows([authority]))).filter(shown).map((m) => ({ ...m, standing: authorityStanding(m, today) }));
  const past = all.filter((m) => m.date < today && !m.cancelled).reverse();
  return { upcoming: all.filter((m) => m.date >= today), recent: past.slice(0, RECENT), earlier: Math.max(0, past.length - RECENT) };
}

export interface AuthorityMeetingDetail extends Omit<AuthorityMeeting, "decisions" | "summarised"> {
  location: string | null;
  minutesPublished: boolean;
  official: string | null;
  recordingUrl: string | null;
  papers: Array<{ id: number; title: string; url: string }>;
  summary: MeetingSummaryContent | null;
  items: Array<{ id: number; number: string | null; title: string; minutes: string | null; decision: string | null; documents: Array<{ id: number; title: string; url: string }> }>;
  past: boolean;
  standing: ReturnType<typeof authorityStanding>;
}

export async function authorityMeeting(sourceId: string, id: number): Promise<AuthorityMeetingDetail | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(TAG);
  const of = authoritySource(sourceId);
  if (!of) return null;
  const m = await one<Omit<AuthorityMeetingDetail, "papers" | "summary" | "items" | "past" | "official" | "standing"> & { sourceUrl: string | null }>(sql`
    select m.council_id as source, m.id, m.date::text as date, m.start_time as "startTime", m.cancelled, m.status, c.name_en as committee,
      m.location, m.minutes_published as "minutesPublished", m.source_url as "sourceUrl", m.recording_url as "recordingUrl"
    from authorities.meetings m join authorities.committees c on c.council_id = m.council_id and c.id = m.committee_id
    where m.council_id = ${sourceId} and m.id = ${id} and m.status is distinct from ${REMOVED_STATUS}`);
  if (!m || isTestCommittee(m.committee)) return null;
  const [items, papers, summary] = await Promise.all([
    rows<AuthorityMeetingDetail["items"][number]>(sql`
      select a.id, a.number, a.title, a.minutes, d.text as decision,
        coalesce((
          select json_agg(json_build_object('id', x.id, 'title', x.title, 'url', x.url) order by x.id)
          from authorities.documents x where x.council_id = a.council_id and x.agenda_item_id = a.id
        ), '[]'::json) as documents
      from authorities.agenda_items a
      left join authorities.decisions d on d.council_id = a.council_id and d.agenda_item_id = a.id
      where a.council_id = ${sourceId} and a.meeting_id = ${id}
      order by a.seq`),
    rows<AuthorityMeetingDetail["papers"][number]>(sql`
      select id, title, url from authorities.documents
      where council_id = ${sourceId} and meeting_id = ${id} and agenda_item_id is null
      order by title`),
    one<{ content: MeetingSummaryContent }>(sql`
      select content from authorities.summaries where council_id = ${sourceId} and meeting_id = ${id} order by created_at desc limit 1`),
  ]);
  const { sourceUrl, ...row } = m;
  return { ...row, official: sourceUrl ?? officialUrl(of, id), items, papers, summary: summary?.content ?? null, past: m.date < ukToday(), standing: authorityStanding(m, ukToday()) };
}

/* Open data */

export async function apiAuthorities(): Promise<ApiList> {
  const held = await authoritiesHeld();
  const list = AUTHORITIES.map((a) => {
    const h = held?.[a.id];
    return {
      id: a.id,
      name: a.name,
      read: a.sources.length > 0,
      /** Why we hold none of its meetings: its site turned our reader away, or the council's that publishes them did. */
      notReadBecause: (a.why ?? null) as WhyMissing | null,
      meetingsHeld: a.sources.length && held ? (h?.meetings ?? 0) : null,
      lastMeeting: h?.last ?? null,
      nextMeeting: h?.next ?? null,
      official: a.sources.length ? siteOf(a.sources[0]) : (a.site ?? null),
      page: a.sources.length ? `${SITE.url}/authorities/${a.id}` : `${SITE.url}/authorities`,
    };
  });
  return { total: list.length, page: 1, pageSize: list.length, rows: list };
}

/** Their meetings in the form of /api/v1/meetings. `council` in a row is the set of records, which for London is one of two. */
export async function apiAuthorityMeetings(authority: string | null, from: string | null, to: string | null, after: string | null, size: number, changedSince: string | null): Promise<ApiMeetingsExport> {
  const chosen = AUTHORITIES.filter((a) => !authority || a.id === authority).flatMap((a) => a.sources.map((s) => s.id));
  return meetingsExport("authorities", chosen, from, to, after, size, changedSince, (m) => ({
    sourceUrl: officialUrl(authoritySource(m.council)!, m.id),
    page: `${SITE.url}/authorities/${m.council}/meetings/${m.id}`,
  }));
}
