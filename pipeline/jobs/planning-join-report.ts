/**
 * Read-only report on how well planning applications join to the committees that decide them, for the English councils
 * whose own registers are read (pipeline/jobs/arcus.ts). Every query runs in a read-only transaction, so nothing can
 * be changed. The report is in the run log, which is public: house numbers and postcodes are taken out of it.
 *
 *   pnpm pipeline planning-join-report [--council manchester] [--from 2026-06-15]
 */
import { sql } from "drizzle-orm";
import type { Job } from "../lib/job";
import { namedRefs, refKey, refShape, refTokens } from "../lib/planning-refs";
import { argString } from "../lib/util";
import { ARCUS_AUTHORITIES } from "./arcus";

type Row = Record<string, unknown>;
interface App extends Row { id: number; reference: string; address: string | null; description: string | null; start: string | null; decided: string | null; decision: string | null; level: string | null; ward: string | null; state: string | null; type: string | null }
interface Item extends Row { id: number; meeting: number; date: string; kind: string; committee: string; title: string; agenda: string | null; minutes: string | null; docs: string | null; heads: string | null }

const tidy = (s: string | null, n: number) =>
  (s ?? "").replace(/\s+/g, " ").replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/gi, "[postcode]").replace(/\b\d{1,3}[a-z]?\b(?![/\-]\d)/gi, "#").slice(0, n);
const top = (values: Array<string | null>, n: number) => {
  const c = new Map<string, number>();
  for (const v of values) c.set(v ?? "(none)", (c.get(v ?? "(none)") ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k}: ${v}`).join("; ");
};

export const planningJoinReportJob: Job = {
  name: "planning-join-report",
  description: "Read-only: how well planning applications join to committee items, minutes and wards",
  async run(ctx) {
    const only = argString(ctx.args, "council");
    const from = argString(ctx.args, "from") ?? "2026-06-15";
    await ctx.db.transaction(
      async (tx) => {
        for (const { id } of ARCUS_AUTHORITIES.filter((a) => a.country === "england" && (!only || a.id === only))) {
          const apps = [...(await tx.execute<App>(sql`
            select id, reference, address, description, start_date::text as start, decided_date::text as decided, decision, decided_by as level, ward, app_state as state, app_type as type
            from planning_applications where authority = ${id} and reference is not null`))];
          if (!apps.length) {
            ctx.log(`${id}: no applications held`);
            continue;
          }
          const starts = apps.map((a) => a.start).filter((x): x is string => !!x).sort();
          ctx.log(`${id}: APPS ${apps.length}, received ${starts[0]} to ${starts.at(-1)}, with ward ${apps.filter((a) => a.ward).length}`);
          ctx.log(`${id}: shapes ${top(apps.map((a) => refShape(a.reference)), 6)} | e.g. ${apps.slice(0, 4).map((a) => a.reference).join(", ")}`);
          ctx.log(`${id}: level ${top(apps.map((a) => a.level), 8)}`);
          ctx.log(`${id}: state ${top(apps.map((a) => a.state), 8)}`);

          const meetings = await tx.execute<Row>(sql`
            select c.name_en as committee, count(*)::int as meetings, count(*) filter (where m.minutes_published)::int as minuted, min(m.date)::text as first, max(m.date)::text as last,
              (select count(*)::int from committee_members cm where cm.council_id = c.council_id and cm.committee_id = c.id) as members
            from meetings m join committees c on c.council_id = m.council_id and c.id = m.committee_id
            where m.council_id = ${id} and c.kind = 'planning' and m.date >= ${from} and m.date <= current_date and not m.cancelled
            group by c.council_id, c.id, c.name_en order by 2 desc`);
          for (const m of meetings) ctx.log(`${id}: COMMITTEE ${JSON.stringify(m)}`);

          const items = [...(await tx.execute<Item>(sql`
            select i.id, i.meeting_id as meeting, m.date::text as date, c.kind, c.name_en as committee, i.title, left(i.agenda_text, 6000) as agenda, left(i.minutes, 20000) as minutes,
              (select string_agg(d.title, ' | ') from documents d where d.council_id = i.council_id and d.agenda_item_id = i.id) as docs,
              (select string_agg(left(d.text, 3000), ' | ') from documents d where c.kind = 'planning' and d.council_id = i.council_id and d.agenda_item_id = i.id) as heads
            from agenda_items i join meetings m on m.council_id = i.council_id and m.id = i.meeting_id
            join committees c on c.council_id = m.council_id and c.id = m.committee_id
            where i.council_id = ${id} and m.date >= ${from} and not m.cancelled and not i.is_restricted`))];
          const planning = items.filter((i) => i.kind === "planning");
          const held = new Map<string, App>();
          for (const a of apps) {
            const k = refKey(a.reference);
            if (k) held.set(k, a);
          }
          // The step that ran for Wales: the reference exactly as written, in the item's title or agenda text.
          const exact = planning.filter((i) => {
            const t = `${i.title} ${(i.agenda ?? "").slice(0, 4000)}`.toUpperCase();
            return apps.some((a) => a.reference.length >= 6 && i.date >= (a.start ?? "2000-01-01") && t.includes(a.reference.toUpperCase()));
          });
          const tiers: Array<[string, (i: Item) => string]> = [
            ["title", (i) => i.title], ["agenda text", (i) => i.agenda ?? ""], ["document title", (i) => i.docs ?? ""], ["minutes", (i) => i.minutes ?? ""], ["report opening", (i) => i.heads ?? ""],
          ];
          ctx.log(`${id}: ITEMS ${planning.length} planning items, exact-step items ${exact.length}`);
          for (const [name, text] of tiers) {
            const shaped = planning.filter((i) => refTokens(text(i)).length);
            const hit = planning.filter((i) => namedRefs(text(i), held).length);
            const apps2 = new Set(hit.flatMap((i) => namedRefs(text(i), held)));
            ctx.log(`${id}: TIER ${name}: ${planning.filter((i) => text(i)).length} with text, ${shaped.length} name something like a reference, ${hit.length} name one held, ${apps2.size} applications`);
          }
          const all = (i: Item) => tiers.map(([, t]) => t(i)).join(" | ");
          const others = items.filter((i) => i.kind !== "planning" && namedRefs(`${i.title} ${i.agenda ?? ""} ${i.docs ?? ""}`, held).length);
          ctx.log(`${id}: OTHER COMMITTEES naming one held: ${others.length} (${top(others.map((i) => i.committee), 5)})`);
          const step = Math.max(1, Math.floor(planning.length / 14));
          for (const i of planning.filter((_, n) => n % step === 0).slice(0, 14))
            ctx.log(`${id}: ITEM ${i.date} "${tidy(i.title, 160)}" docs "${tidy(i.docs, 160)}" refs ${refTokens(all(i)).slice(0, 5).join(", ")} held ${namedRefs(all(i), held).slice(0, 4).map((a) => a.reference).join(", ")}`);
          const wards = await tx.execute<{ name: string; n: number }>(sql`
            select w.name_en as name, (select count(*)::int from councillors p where p.council_id = w.council_id and p.ward_slug = w.slug and p.current) as n from wards w where w.council_id = ${id}`);
          const names = new Map([...wards].map((w) => [w.name.toLowerCase(), w.n]));
          const appWards = apps.map((a) => a.ward).filter((w): w is string => !!w);
          const missing = appWards.filter((w) => !names.has(w.toLowerCase()));
          ctx.log(`${id}: WARDS ${names.size} held; ${appWards.length - missing.length} of ${apps.length} applications name one exactly; others: ${top(missing, 8)}; held e.g. ${[...names.keys()].slice(0, 5).join(", ")}`);
        }
      },
      { accessMode: "read only" },
    );
  },
};
