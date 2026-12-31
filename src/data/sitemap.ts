import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { ukToday } from "@/i18n/format";
import { REMOVED_STATUS } from "@/lib/meeting-status";
import { isWard } from "@/lib/whole-area";
import { leftOut, rows, sql } from "./db";
import { electedTo, neighbourWard } from "./neighbours";

/** Every page a council's records give it, for that council's sitemap. */
export interface CouncilSitemapPaths {
  /** Each with the day that what we hold of it last changed, where we know it. An empty one is only for the count: its page is kept out of search. */
  meetings: Array<{ id: number; changed: string | null; empty: boolean }>;
  committees: number[];
  councillors: number[];
  wards: string[];
}

/** `emptyMeeting` (src/lib/meeting-record.ts) for Postgres, of the meeting `m`: held, and nothing known of it but its day. */
const emptyMeetingSql = (today: string) => sql`(m.date < ${today}::date and m.recording_url is null
  and not exists (select 1 from agenda_items a where a.council_id = m.council_id and a.meeting_id = m.id)
  and not exists (select 1 from summaries s where s.council_id = m.council_id and s.meeting_id = m.id)
  and not exists (select 1 from attendance a where a.council_id = m.council_id and a.meeting_id = m.id and coalesce(a.status_raw, '') !~* '^not required')
  and not exists (select 1 from declarations d where d.council_id = m.council_id and d.meeting_id = m.id)
  and not exists (select 1 from documents x where x.council_id = m.council_id and x.meeting_id = m.id and x.agenda_item_id is null))`;

/** The day, in London, that a meeting's page last had something new: from its council, or a summary of it. */
const changedOn = sql`(greatest(m.detail_fetched_at, s.written) at time zone 'Europe/London')::date::text`;

/** The day that each council's sitemap last changed, by council, for the list of sitemaps. */
export async function sitemapDays(): Promise<Record<string, string>> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("meetings");
  const list = await rows<{ id: string; day: string | null }>(sql`
    select m.id, (greatest(m.changed, s.written) at time zone 'Europe/London')::date::text as day
    from (select council_id as id, max(detail_fetched_at) as changed from meetings where status is distinct from ${REMOVED_STATUS} group by council_id) m
    left join (select council_id as id, max(created_at) as written from summaries group by council_id) s on s.id = m.id
  `).catch(leftOut([]));
  return Object.fromEntries(list.flatMap(({ id, day }) => (day ? [[id, day]] : [])));
}

export async function councilSitemapPaths(councilId: string): Promise<CouncilSitemapPaths> {
  "use cache";
  cacheLife("days");
  cacheTag("meetings", "councillors", "committees");
  const today = ukToday();
  const ids = async (q: ReturnType<typeof sql>) => (await rows<{ id: number }>(q).catch(leftOut([]))).map((r) => r.id);
  const [meetings, committees, councillors, wards] = await Promise.all([
    rows<{ id: number; changed: string | null; empty: boolean }>(sql`
      select m.id, ${changedOn} as changed, ${emptyMeetingSql(today)} as empty
      from meetings m
      left join (select meeting_id, max(created_at) as written from summaries where council_id = ${councilId} group by meeting_id) s on s.meeting_id = m.id
      where m.council_id = ${councilId} and m.status is distinct from ${REMOVED_STATUS}
      order by m.date desc, m.id
    `).catch(leftOut([])),
    // A page with nothing on it isn't one to send people to: two in three committees closed before our records start.
    ids(sql`
      select c.id from committees c where c.council_id = ${councilId} and (
        exists (select 1 from meetings m where m.council_id = c.council_id and m.committee_id = c.id and m.status is distinct from ${REMOVED_STATUS})
        or exists (select 1 from committee_members x where x.council_id = c.council_id and x.committee_id = c.id)
      ) order by c.id`),
    ids(sql`select p.id from councillors p where p.council_id = ${councilId} and ${electedTo(councilId)} is null order by p.id`),
    rows<{ slug: string }>(sql`select w.slug from wards w where w.council_id = ${councilId} and not ${neighbourWard(councilId)} order by w.slug`).catch(leftOut([])),
  ]);
  return { meetings, committees, councillors, wards: wards.map((w) => w.slug).filter((slug) => isWard(slug, councilId)) };
}
