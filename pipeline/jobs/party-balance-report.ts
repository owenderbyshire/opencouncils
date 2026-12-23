/**
 * Read-only report on who holds each council, to measure how well a council's own list of councillors and Open Council
 * Data UK's yearly file agree before either is shown. Party counts only: no names. Every query runs in a read-only
 * transaction, so nothing can be changed. The report is in the run log.
 *
 *   pnpm pipeline party-balance-report [--all]
 */
import { sql } from "drizzle-orm";
import { CURRENT_COUNCILS } from "../../data/curated/councils";
import type { Job } from "../lib/job";

export const partyBalanceReportJob: Job = {
  name: "party-balance-report",
  description: "Read-only: each council's seats by party in its own list and in Open Council Data UK's file",
  async run(ctx) {
    await ctx.db.transaction(
      async (tx) => {
        const own = await tx.execute<{ council: string; id: string | null; label: string | null; seats: number; read: string }>(sql`
          select council_id as council, party_id as id, nullif(trim(party_label), '') as label, count(*)::int as seats,
            (max(updated_at) at time zone 'Europe/London')::date::text as read
          from councillors where current and name !~* '^vacan(cy|t)\\b' group by 1, 2, 3 order by 1, 4 desc`);
        const snap = await tx.execute<{ council: string; year: number; seats: number; parties: { label: string; partyId: string | null; seats: number }[]; control: string | null }>(sql`
          select distinct on (council_id) council_id as council, year, seats, parties, control from council_compositions order by council_id, year desc`);
        const cabinets = await tx.execute<{ council: string; committee: number; name: string; role: string; raw: string | null; id: string | null; label: string | null; n: number; last: string | null }>(sql`
          select c.council_id as council, c.id as committee, c.name_en as name, x.role, x.role_raw as raw, p.party_id as id, nullif(trim(p.party_label), '') as label, count(*)::int as n,
            (select max(m.date)::text from meetings m where m.council_id = c.council_id and m.committee_id = c.id and not m.cancelled) as last
          from committees c join committee_members x on x.council_id = c.council_id and x.committee_id = c.id
          join councillors p on p.council_id = x.council_id and p.id = x.councillor_id and p.current
          where c.kind = 'cabinet' and c.active group by 1, 2, 3, 4, 5, 6, 7, 9 order by 1, 2`);
        const by = <T extends { council: string }>(rows: Iterable<T>) => {
          const m = new Map<string, T[]>();
          for (const r of rows) m.set(r.council, [...(m.get(r.council) ?? []), r]);
          return m;
        };
        const [ownBy, snapBy, cabBy] = [by(own), by(snap), by(cabinets)];
        for (const c of CURRENT_COUNCILS) {
          const o = ownBy.get(c.id) ?? [];
          const s = snapBy.get(c.id)?.[0];
          ctx.log(
            `balance: ${JSON.stringify({
              council: c.id,
              nation: c.nation,
              kind: c.kind,
              read: o.map((r) => r.read).sort().at(-1) ?? null,
              own: o.map((r) => [r.id, r.label, Number(r.seats)]),
              snap: s ? { year: s.year, seats: s.seats, control: s.control, parties: s.parties.map((p) => [p.partyId, p.label, p.seats]) } : null,
              cabinet: (cabBy.get(c.id) ?? []).map((r) => [r.committee, r.name, r.last, r.role, r.raw, r.id ?? r.label, Number(r.n)]),
            })}`,
          );
        }
        // People in a council's own list who hold no ward seat, such as a directly elected mayor: ward names and counts only.
        const odd = await tx.execute<{ council: string; ward: string | null; party: string | null; n: number }>(sql`
          select council_id as council, ward_slug as ward, party_id as party, count(*)::int as n from councillors
          where current and (ward_slug is null or ward_slug in ('no-ward', 'all', 'citywide', 'borough-wide', 'district-wide', 'city-wide', council_id) or ward_slug ~ 'mayor|co-?opt|church|represent|alderm|elected|honorary')
          group by 1, 2, 3 order by 1, 2`);
        for (const [id, list] of by(odd)) ctx.log(`no ward seat: ${JSON.stringify([id, list.map((w) => [w.ward, w.party, Number(w.n)])])}`);
        const single = await tx.execute<{ council: string; ward: string | null; n: number }>(sql`
          select council_id as council, count(distinct ward_slug)::int as ward, count(*)::int as n from councillors where current group by 1 having count(distinct ward_slug) < 5 order by 1`);
        for (const r of single) ctx.log(`few wards: ${JSON.stringify([r.council, r.ward, Number(r.n)])}`);
        ctx.count("councils", CURRENT_COUNCILS.length);
        ctx.count("with their own list", ownBy.size);
        ctx.count("with a yearly count", snapBy.size);
      },
      { accessMode: "read only" },
    );
  },
};
