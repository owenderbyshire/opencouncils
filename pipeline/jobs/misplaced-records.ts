/**
 * Read-only report: records held under one council that are another council's. Measuring only, in a read-only transaction.
 *
 *   pnpm pipeline misplaced-records
 */
import { sql } from "drizzle-orm";
import { sharedFilter } from "../../data/curated/shared-sites";
import type { Job } from "../lib/job";

const PAIRS: Array<[string, string]> = [
  ["rushmoor", "hampshire"],
  ["high-peak", "staffordshire-moorlands"],
  ["adur", "worthing"],
  ["broadland", "south-norfolk"],
  ["eastbourne", "lewes"],
];

export const misplacedRecordsJob: Job = {
  name: "misplaced-records",
  description: "Read-only: records held under one council that are another council's",
  async run(ctx) {
    await ctx.db.transaction(
      async (tx) => {
        const all = async (label: string, q: ReturnType<typeof sql>) => {
          const rows = await tx.execute<Record<string, unknown>>(q);
          ctx.log(`${label}: ${rows.length} rows`);
          for (const r of rows) ctx.log(`${label}| ${JSON.stringify(r)}`);
          return rows;
        };

        // Every council against every other: the same people under the same numbers, and the same meetings under the same numbers.
        await all(
          "people",
          sql`select a.council_id as a, b.council_id as b, count(*)::int as same, count(*) filter (where a.current and b.current)::int as "bothCurrent",
              (select count(*)::int from councillors x where x.council_id = a.council_id and x.current) as "aCurrent",
              (select count(*)::int from councillors x where x.council_id = b.council_id and x.current) as "bCurrent"
            from councillors a join councillors b on b.id = a.id and b.council_id > a.council_id and lower(b.name) = lower(a.name)
            group by 1, 2 having count(*) >= 2 order by 3 desc`,
        );
        await all(
          "names",
          sql`with c as (select distinct council_id, lower(name) as name from councillors where current), n as (select council_id, count(*)::int as n from c group by 1)
            select a.council_id as a, b.council_id as b, count(*)::int as same, min(na.n) as "aCurrent", min(nb.n) as "bCurrent"
            from c a join c b on b.name = a.name and b.council_id > a.council_id join n na on na.council_id = a.council_id join n nb on nb.council_id = b.council_id
            group by 1, 2 having count(*) >= 0.2 * least(min(na.n), min(nb.n)) order by count(*)::float / least(min(na.n), min(nb.n)) desc limit 60`,
        );
        await all(
          "meetings",
          sql`select a.council_id as a, b.council_id as b, count(*)::int as same, min(a.date)::text as first, max(a.date)::text as last, min(a.id) as "minId", max(a.id) as "maxId"
            from meetings a join meetings b on b.id = a.id and b.date = a.date and b.committee_id = a.committee_id and b.council_id > a.council_id
            group by 1, 2 having count(*) >= 3 order by 3 desc`,
        );

        for (const [x, y] of PAIRS) {
          for (const [c, s] of [[x, y], [y, x]]) {
            if (c === "hampshire") continue;
            const share = sharedFilter(c);
            const committees = await tx.execute<{ id: number; name: string; category: string | null; active: boolean; same: boolean; meetings: number }>(sql`
              select k.id, k.name_en as name, k.category, k.active,
                exists (select 1 from committees o where o.council_id = ${s} and o.id = k.id and o.name_en = k.name_en) as same,
                (select count(*)::int from meetings m where m.council_id = k.council_id and m.committee_id = k.id) as meetings
              from committees k where k.council_id = ${c} order by k.id`);
            const names: Record<string, RegExp> = { "high-peak": /\bhigh\s+peak\b|\bhpbc\b/i, "staffordshire-moorlands": /\bstaffordshire\s+moorlands\b|\bsmdc\b/i };
            const other = (t: string) => (share ? !share.committee(t) : names[c] ? names[s].test(t) && !names[c].test(t) : false);
            const foreign = committees.filter((k) => (names[c] || share ? other(`${k.category ?? ""} ${k.name}`) : k.same));
            ctx.log(`pair| ${c} (other: ${s}): ${committees.length} committees held, ${foreign.length} the other's by rule, ${committees.filter((k) => k.same).length} the same number and name as the other's`);
            const ids = foreign.map((k) => k.id).join(",") || "0";
            const byRule = names[c] || share ? sql`m.committee_id = any(string_to_array(${ids}, ',')::int[])` : sql`true`;
            const wrong = sql`(select m.id from meetings m where m.council_id = ${c} and ${byRule} and exists
              (select 1 from meetings o where o.council_id = ${s} and o.id = m.id and o.date = m.date and o.committee_id = m.committee_id))`;
            await all(
              `counts ${c}`,
              sql`select
                (select count(*)::int from meetings x where x.council_id = ${c}) as meetings,
                (select count(*)::int from meetings x where x.council_id = ${c} and x.id in ${wrong}) as "wrongMeetings",
                (select count(*)::int from meetings m where m.council_id = ${c} and ${names[c] || share ? byRule : sql`false`} and m.id not in ${wrong}) as "wrongButNotHeldByOther",
                (select count(*)::int from agenda_items x where x.council_id = ${c}) as items,
                (select count(*)::int from agenda_items x where x.council_id = ${c} and x.meeting_id in ${wrong}) as "wrongItems",
                (select count(*)::int from documents x where x.council_id = ${c}) as documents,
                (select count(*)::int from documents x where x.council_id = ${c} and x.meeting_id in ${wrong}) as "wrongDocuments",
                (select count(*)::int from attendance x where x.council_id = ${c}) as attendance,
                (select count(*)::int from attendance x where x.council_id = ${c} and x.meeting_id in ${wrong}) as "wrongAttendance",
                (select count(*)::int from decisions x where x.council_id = ${c}) as decisions,
                (select count(*)::int from decisions x where x.council_id = ${c} and x.meeting_id in ${wrong}) as "wrongDecisions",
                (select count(*)::int from declarations x where x.council_id = ${c}) as declarations,
                (select count(*)::int from declarations x where x.council_id = ${c} and x.meeting_id in ${wrong}) as "wrongDeclarations",
                (select count(*)::int from summaries x where x.council_id = ${c}) as summaries,
                (select count(*)::int from summaries x where x.council_id = ${c} and x.meeting_id in ${wrong}) as "wrongSummaries",
                (select count(*)::int from search_items x where x.council_id = ${c}) as search,
                (select count(*)::int from search_items x where x.council_id = ${c} and x.meeting_id in ${wrong}) as "wrongSearch",
                (select count(*)::int from issue_items x where x.council_id = ${c}) as "issueItems",
                (select count(*)::int from council_papers x where x.council_id = ${c}) as papers,
                (select count(*)::int from executive_posts x where x.council_id = ${c}) as posts,
                (select count(*)::int from executive_posts x where x.council_id = ${c} and exists (select 1 from executive_posts o where o.council_id = ${s} and o.post_id = x.post_id and o.councillor_id = x.councillor_id and o.title = x.title)) as "postsAlsoOther",
                (select count(*)::int from planned_decisions x where x.council_id = ${c}) as planned,
                (select count(*)::int from planned_decisions x where x.council_id = ${c} and x.listed) as "plannedListed",
                (select count(*)::int from planned_decisions x where x.council_id = ${c} and exists (select 1 from planned_decisions o where o.council_id = ${s} and o.issue_id = x.issue_id and o.title = x.title)) as "plannedAlsoOther",
                (select count(*)::int from councillors x where x.council_id = ${c} and x.current) as "current",
                (select count(*)::int from councillors x where x.council_id = ${c} and not x.current) as former,
                (select count(*)::int from councillors x where x.council_id = ${c} and exists (select 1 from councillors o where o.council_id = ${s} and o.id = x.id and lower(o.name) = lower(x.name))) as "alsoOther",
                (select count(*)::int from wards x where x.council_id = ${c}) as wards,
                (select count(*)::int from wards x where x.council_id = ${c} and exists (select 1 from wards o where o.council_id = ${s} and o.slug = x.slug)) as "wardsAlsoOther",
                (select count(*)::int from council_briefs x where x.council_id = ${c}) as briefs`,
            );
            await all(`hosts ${c}`, sql`select split_part(url, '/', 3) as host, count(*)::int as n, min(id) as "minId", max(id) as "maxId", (x.meeting_id in ${wrong}) as wrong from documents x where council_id = ${c} group by 1, 5 order by 2 desc`);
            await all(`items ${c}`, sql`select (x.meeting_id in ${wrong}) as wrong, count(*)::int as n, min(id) as "minId", max(id) as "maxId" from agenda_items x where council_id = ${c} group by 1`);
            // Who each person on a shared site belongs to, from the committees held.
            if (names[c]) {
              const people = await tx.execute<{ id: number; name: string; ward: string | null; current: boolean; label: string | null; texts: string[] | null }>(sql`
                select p.id, p.name, p.ward_slug as ward, p.current, p.party_label as label,
                  (select array_agg(coalesce(k.category, '') || ' ' || k.name_en) from committee_members cm join committees k on k.council_id = cm.council_id and k.id = cm.committee_id
                    where cm.council_id = p.council_id and cm.councillor_id = p.id) as texts
                from councillors p where p.council_id = ${c} order by p.ward_slug, p.name`);
              const tally: Record<string, number> = {};
              for (const p of people) {
                const own = (p.texts ?? []).filter((t) => names[c].test(t) && !names[s].test(t)).length;
                const theirs = (p.texts ?? []).filter((t) => names[s].test(t) && !names[c].test(t)).length;
                const v = own > theirs ? "own" : theirs > own ? "other" : "unknown";
                tally[`${v}${p.current ? "" : " (former)"}`] = (tally[`${v}${p.current ? "" : " (former)"}`] ?? 0) + 1;
                if (v === "unknown" || (own && theirs) || !p.current) ctx.log(`placed ${c}| ${p.name} | ward ${p.ward} | ${p.label} | current ${p.current} | own ${own}, other ${theirs} | ${v}`);
              }
              ctx.log(`placed ${c}: ${JSON.stringify(tally)}`);
            }
          }
        }

        await all(
          "rushmoor own",
          sql`select m.id, m.date::text as date, m.committee_id as committee, k.name_en as "nameNow", m.location, m.status, m.cancelled, m.agenda_published as agenda, m.minutes_published as minutes, m.decisions_published as decided,
              m.detail_fetched_at::date::text as read,
              (select count(*)::int from agenda_items x where x.council_id = m.council_id and x.meeting_id = m.id) as items,
              (select count(*)::int from documents x where x.council_id = m.council_id and x.meeting_id = m.id) as docs,
              (select min(split_part(x.url, '/', 3)) from documents x where x.council_id = m.council_id and x.meeting_id = m.id) as host
            from meetings m left join committees k on k.council_id = m.council_id and k.id = m.committee_id
            where m.council_id = 'rushmoor' and (m.detail_fetched_at >= '2026-12-13' or m.date >= '2026-11-15')
              and not exists (select 1 from meetings o where o.council_id = 'hampshire' and o.id = m.id and o.date = m.date and o.committee_id = m.committee_id)
            order by m.date`,
        );
        await all("rushmoor status", sql`select status, cancelled, count(*)::int as n from meetings where council_id = 'rushmoor' group by 1, 2 order by 3 desc`);
        await all("reads", sql`select council_id as council, source, checked_at::text as checked, read_at::text as read, outcome, rows, note from source_reads where council_id in ('rushmoor', 'hampshire', 'high-peak', 'staffordshire-moorlands', 'adur', 'worthing', 'broadland', 'south-norfolk', 'eastbourne', 'lewes') order by 1, 2`);
        await all(
          "councillors read",
          sql`select council_id as council, current, count(*)::int as n, min(updated_at)::date::text as first, max(updated_at)::date::text as last from councillors where council_id in ('rushmoor', 'hampshire', 'high-peak', 'staffordshire-moorlands') group by 1, 2 order by 1, 2`,
        );
        await all(
          "topic briefs",
          sql`select id, topic, month, created_at::date::text as written, x.name, substring(content::text from greatest(1, position(x.name in content::text) - 160) for 340) as around
            from topic_briefs, (values ('Rushmoor'), ('High Peak'), ('Staffordshire Moorlands')) as x(name) where position(x.name in content::text) > 0 order by 1 desc limit 40`,
        );
        await all(
          "readers",
          sql`select c.id as council, exists (select 1 from subscribers s where s.status = 'active' and c.id = any(s.councils)) or exists (select 1 from monitors m where m.status in ('active', 'granted') and c.id = any(m.councils)) as followed,
              exists (select 1 from alert_log a where a.key like 'item:' || c.id || ':%') as alerted
            from (values ('rushmoor'), ('high-peak'), ('staffordshire-moorlands')) as c(id)`,
        );
        await all("state", sql`select key, left(value::text, 200) as value from pipeline_state where key like '%rushmoor%' or key like '%high-peak%' or key like '%staffordshire-moorlands%'`);
        await all("census", sql`select e.key as council, e.value as entry from pipeline_state s, jsonb_each(s.value) e where s.key = 'census' and e.key in ('rushmoor', 'hampshire', 'rossendale', 'lancashire', 'high-peak', 'staffordshire-moorlands')`);
      },
      { accessMode: "read only" },
    );
  },
};
