/**
 * Read-only report on gaps in the records held, to measure a fault before it is fixed. Every query runs in a
 * read-only transaction, so nothing can be changed. The report is in the run log.
 *
 * - agenda items missing from the search index, by council, and whether the nightly index still covers that council;
 * - summaries that report decisions where the meeting, or the item, has no minute;
 * - what is held for the councils named with --council (councillors, meetings, last dates);
 * - meetings listed twice: the same council, day, start time and committee name under different ids.
 *
 *   pnpm pipeline records-report [--council bridgend,torbay]
 */
import { sql } from "drizzle-orm";
import { ACTIVE_COUNCILS, RECORD_COUNCILS } from "../../data/curated/councils";
import type { Job } from "../lib/job";
import { argString } from "../lib/util";

export const recordsReportJob: Job = {
  name: "records-report",
  description: "Read-only: gaps in the search index, summaries without minutes, and what is held for given councils",
  async run(ctx) {
    const indexedNightly = new Set(RECORD_COUNCILS.map((c) => c.id));
    const active = new Set(ACTIVE_COUNCILS.map((c) => c.id));
    const named = (argString(ctx.args, "council") ?? "").split(",").map((s) => s.trim()).filter(Boolean).join(",");

    await ctx.db.transaction(
      async (tx) => {
        const index = await tx.execute<{ council: string; items: number; indexed: number; missing: number; newest: string | null; built: string | null }>(sql`
          with held as (
            select a.council_id, count(*)::int as items,
              count(*) filter (where not exists (select 1 from search_items s where s.council_id = a.council_id and s.agenda_item_id = a.id))::int as missing,
              max(m.date)::text as newest
            from agenda_items a join meetings m on m.council_id = a.council_id and m.id = a.meeting_id
            where not m.cancelled and not a.is_restricted
            group by 1
          ), found as (select council_id, count(*)::int as indexed from search_items group by 1)
          select coalesce(h.council_id, f.council_id) as council, coalesce(h.items, 0) as items, coalesce(f.indexed, 0) as indexed,
            coalesce(h.missing, 0) as missing, h.newest, null::text as built
          from held h full join found f on f.council_id = h.council_id
          where coalesce(h.missing, 0) > 0 or coalesce(h.items, 0) <> coalesce(f.indexed, 0)
          order by 4 desc
        `);
        for (const r of index) {
          ctx.log(`index: ${r.council}: ${r.items} agenda items held, ${r.indexed} in search, ${r.missing} missing; newest meeting ${r.newest}; covered by the nightly index: ${indexedNightly.has(r.council) ? "yes" : "no"}`);
          ctx.count("itemsMissing", Number(r.missing));
        }

        const summaries = await tx.execute<Record<string, unknown>>(sql`
          select s.council_id as council, s.meeting_id as meeting, m.date::text as date, c.name_en as committee, coalesce(s.content->>'mode', 'none') as mode,
            m.minutes_published as "minutesPublished", m.source_url as url, s.created_at::text as written, m.detail_fetched_at::text as read,
            s.content->>'overviewEn' as overview,
            (select count(*)::int from agenda_items a where a.council_id = s.council_id and a.meeting_id = s.meeting_id) as items,
            (select count(*)::int from agenda_items a where a.council_id = s.council_id and a.meeting_id = s.meeting_id and a.minutes is not null) as minuted,
            (select json_agg(json_build_object('item', i->>'agendaItemId', 'decided', i->>'decidedEn', 'itemHeld', a.id is not null, 'title', a.title, 'recorded', d.text))
              from jsonb_array_elements(s.content->'items') i
              left join agenda_items a on a.council_id = s.council_id and a.id = (i->>'agendaItemId')::int
              left join decisions d on d.council_id = s.council_id and d.agenda_item_id = a.id
              where coalesce(i->>'decidedEn', '') <> '' and a.minutes is null) as unsupported
          from summaries s
          join meetings m on m.council_id = s.council_id and m.id = s.meeting_id
          join committees c on c.council_id = m.council_id and c.id = m.committee_id
          where exists (
            select 1 from jsonb_array_elements(s.content->'items') i
            left join agenda_items a on a.council_id = s.council_id and a.id = (i->>'agendaItemId')::int
            where coalesce(i->>'decidedEn', '') <> '' and a.minutes is null)
          order by minuted, date desc
        `);
        ctx.count("summariesUnsupported", summaries.length);
        for (const s of summaries) ctx.log(`summary: ${JSON.stringify(s)}`);

        const twice = await tx.execute<Record<string, unknown>>(sql`
          select m.council_id as council, m.date::text as date, m.start_time as start, c.name_en as committee,
            json_agg(json_build_object('id', m.id, 'committee', m.committee_id, 'url', m.source_url, 'location', m.location) order by m.id) as meetings
          from meetings m join committees c on c.council_id = m.council_id and c.id = m.committee_id
          where m.date >= current_date and not m.cancelled
          group by 1, 2, 3, 4 having count(*) > 1 order by 1, 2
        `);
        ctx.count("listedTwice", twice.length);
        for (const t of twice) ctx.log(`twice: ${JSON.stringify(t)}`);
        const edinburgh = await tx.execute<Record<string, unknown>>(sql`
          select m.id, m.date::text as date, m.start_time as start, m.committee_id as committee, c.name_en as name, m.location, m.source_url as url
          from meetings m join committees c on c.council_id = m.council_id and c.id = m.committee_id
          where m.council_id = 'city-of-edinburgh' and m.date >= current_date and not m.cancelled order by m.date, m.start_time limit 20
        `);
        for (const e of edinburgh) ctx.log(`edinburgh: ${JSON.stringify(e)}`);

        if (named) {
          const held = await tx.execute<Record<string, unknown>>(sql`
            select c.id as council,
              (select count(*)::int from councillors p where p.council_id = c.id and p.current) as councillors,
              (select max(p.updated_at)::date::text from councillors p where p.council_id = c.id and p.current) as "councillorsRead",
              (select count(*)::int from committees t where t.council_id = c.id) as committees,
              (select count(*)::int from meetings m where m.council_id = c.id) as meetings,
              (select max(m.detail_fetched_at)::date::text from meetings m where m.council_id = c.id) as "meetingsRead",
              (select min(m.date)::text from meetings m where m.council_id = c.id) as "from",
              (select max(m.date)::text from meetings m where m.council_id = c.id) as "to",
              (select count(*)::int from agenda_items a where a.council_id = c.id) as "agendaItems",
              (select count(*)::int from summaries s where s.council_id = c.id) as summaries
            from unnest(string_to_array(${named}, ',')) as c(id) order by 1
          `);
          for (const h of held) ctx.log(`held: ${JSON.stringify(h)} switched on: ${active.has(String(h.council)) ? "yes" : "no"}`);
        }
      },
      { accessMode: "read only" },
    );
  },
};
