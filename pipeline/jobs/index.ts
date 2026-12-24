/**
 * Keeps the cross-council search index (`search_items`) in step with the
 * records: one row per agenda item with its title, recorded decision, summary
 * and minute, and the topics it belongs to. Runs after summaries so new
 * summaries are searchable.
 *
 * It writes only the rows that differ. Until December 2026 it deleted and
 * wrote back all of them every night, 897,000 rows in 28 minutes, nearly all
 * as they were.
 *
 *   pnpm pipeline index [--council cardiff] [--full]
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableColumns, sql, type SQL } from "drizzle-orm";
import { topicsFor } from "../../data/curated/topics";
import { searchItems } from "../../src/db/schema";
import { recordCouncilsFor } from "../lib/councils";
import type { Job } from "../lib/job";
import { chunk } from "../lib/util";

/** Longest stretch of a minute kept for matching. */
const MAX_BODY = 20_000;

/** pipeline_state key: for each council, when it was last indexed and by which topic rules. */
const STATE_KEY = "index";
type Indexed = Record<string, { at: string; rules: string }>;

type Entry = Omit<typeof searchItems.$inferInsert, "councilId">;
/** `committee` is its name, which the topics may need and the index doesn't hold. */
type Row = Entry & { agendaItemId: number; committee: string | null; differs: boolean; held: string[] | null };

/** The agenda items the index holds: `a`, with its meeting `m` and committee `c`. */
const ITEMS = sql`agenda_items a
  join meetings m on m.council_id = a.council_id and m.id = a.meeting_id and not m.cancelled and not a.is_restricted
  join committees c on c.council_id = m.council_id and c.id = m.committee_id`;

/**
 * What the index should hold for a council, and whether the row it has (`h`) differs. Decisions and minutes are long
 * and stored apart from their rows, so they are read and compared word for word only where the meeting has been read
 * since the last run, or when `wordForWord` says so for all. Otherwise their lengths are compared, which needs no
 * reading. `every` brings back the rows that match as well.
 */
export function rowsToCheck(council: string, { since, wordForWord, every }: { since: Date; wordForWord: boolean; every: boolean }): SQL {
  return sql`
    with said as (
      select distinct on (s.meeting_id, i.item->>'agendaItemId') s.meeting_id, i.item->>'agendaItemId' as item,
        nullif(i.item->>'headlineEn', '') as headline_en, nullif(i.item->>'headlineCy', '') as headline_cy,
        nullif(i.item->>'decidedEn', '') as decided_en, nullif(i.item->>'decidedCy', '') as decided_cy
      from (
        select distinct on (meeting_id) meeting_id, content from summaries where council_id = ${council} order by meeting_id, created_at desc
      ) s cross join lateral jsonb_array_elements(s.content->'items') with ordinality as i(item, n)
      order by s.meeting_id, i.item->>'agendaItemId', i.n
    ), checked as (
      select a.id, a.meeting_id, m.committee_id, c.kind, c.name_en as committee, m.date, a.title, d.text as decision, a.minutes,
        s.headline_en, s.headline_cy, s.decided_en, s.decided_cy, h.topics,
        h.agenda_item_id is null
          or (h.meeting_id, h.committee_id, h.committee_kind, h.date, h.title, h.headline_en, h.headline_cy, h.decided_en, h.decided_cy)
            is distinct from (a.meeting_id, m.committee_id, c.kind, m.date, a.title, s.headline_en, s.headline_cy, s.decided_en, s.decided_cy)
          or octet_length(h.decision) is distinct from octet_length(d.text)
          or case when octet_length(a.minutes) > ${MAX_BODY} then coalesce(octet_length(h.body), 0) < ${MAX_BODY}
            else coalesce(octet_length(h.body), 0) <> coalesce(octet_length(a.minutes), 0) end
          or ((${wordForWord} or m.detail_fetched_at >= ${since.toISOString()}::timestamptz)
            and (h.decision, h.body) is distinct from (d.text, nullif(left(a.minutes, ${MAX_BODY}), ''))) as differs
      from ${ITEMS}
      left join decisions d on d.council_id = a.council_id and d.agenda_item_id = a.id
      left join said s on s.meeting_id = a.meeting_id and s.item = a.id::text
      left join search_items h on h.council_id = a.council_id and h.agenda_item_id = a.id
      where a.council_id = ${council}
    )
    select id as "agendaItemId", meeting_id as "meetingId", committee_id as "committeeId", kind as "committeeKind", committee, date::text as date, title, decision,
      headline_en as "headlineEn", headline_cy as "headlineCy", decided_en as "decidedEn", decided_cy as "decidedCy",
      nullif(left(minutes, ${MAX_BODY}), '') as body, topics as held, differs
    from checked where ${every ? sql`true` : sql`differs`}`;
}

/** Every column of a row, for writing over the one held. The database works out `tsv` itself. */
const OVERWRITE = Object.fromEntries(
  Object.entries(getTableColumns(searchItems))
    .filter(([key]) => !["councilId", "agendaItemId", "tsv"].includes(key))
    .map(([key, column]) => [key, sql.raw(`excluded."${column.name}"`)]),
);

/** Changes whenever data/curated/topics.ts does, so that new rules reach every item the same night. */
const topicRules = () => createHash("sha256").update(readFileSync(path.join(__dirname, "../../data/curated/topics.ts"))).digest("hex").slice(0, 16);

export const indexJob: Job = {
  name: "index",
  description: "Keeps the search index and topics in step across all councils",
  async run(ctx) {
    const councils = recordCouncilsFor(ctx);
    const state = (await ctx.getState<Indexed>(STATE_KEY)) ?? {};
    const rules = topicRules();
    const day = Math.floor(Date.now() / 86_400_000);
    const done: Indexed = {};
    for (const [n, council] of councils.entries()) {
      const last = state[council.id];
      const at = new Date();
      // An hour's grace, for a meeting that was being saved as the last run began.
      const since = new Date(last ? Date.parse(last.at) - 3_600_000 : 0);
      const rows = await ctx.db.execute<Row>(
        rowsToCheck(council.id, {
          since,
          // A seventh of the councils each night, so that nothing can stay wrong for more than a week.
          wordForWord: !last || Boolean(ctx.args.full) || n % 7 === day % 7,
          every: last?.rules !== rules,
        }),
      );
      const values = rows.flatMap(({ differs, held, committee, ...r }) => {
        const topics = topicsFor(r.title, r.headlineEn, { kind: r.committeeKind, name: committee });
        return differs || topics.join() !== held?.join() ? [{ ...r, councilId: council.id, topics }] : [];
      });
      const removed = await ctx.db.transaction(async (tx) => {
        const gone = await tx.execute(sql`
          delete from search_items h where h.council_id = ${council.id}
            and not exists (select 1 from ${ITEMS} where a.council_id = h.council_id and a.id = h.agenda_item_id)
          returning h.agenda_item_id`);
        for (const part of chunk(values, 500))
          await tx.insert(searchItems).values(part).onConflictDoUpdate({ target: [searchItems.councilId, searchItems.agendaItemId], set: OVERWRITE });
        return gone.length;
      });
      ctx.count("written", values.length);
      ctx.count("removed", removed);
      if (values.length || removed) ctx.touched.add("meetings");
      done[council.id] = { at: at.toISOString(), rules };
    }
    const [{ items }] = await ctx.db.execute<{ items: number }>(sql`select count(*)::int as items from search_items`);
    ctx.stats.items = Number(items);
    // Laid over the entries held, so that a run for one council leaves the others' as they are.
    await ctx.db.execute(sql`
      insert into pipeline_state (key, value, updated_at) values (${STATE_KEY}, ${JSON.stringify(done)}::text::jsonb, now())
      on conflict (key) do update set value = pipeline_state.value || excluded.value, updated_at = now()`);
  },
};
