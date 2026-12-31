import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { CURRENT_COUNCILS } from "@data/curated/councils";
import { ELECTED_MAYORS } from "@data/curated/elected-mayors";
import { councilConfig } from "@/lib/councils";
import { councillorsUrl } from "@/lib/official-urls";
import { cabinetParties, partyBalance, type HeldSeats, type OwnLine, type PartyBalance } from "@/lib/party-balance";
import { partyName } from "@/lib/parties";
import { IS_ELECTED_MAYOR } from "@/lib/seats-query";
import { SITE } from "@/lib/site";
import { allCabinets, councilCabinet, leadersOf } from "./cabinets";
import { rows, sql } from "./db";
import type { ApiList } from "./open-data";
import { getComposition, listCompositions } from "./outside";

/**
 * Who holds each council now: its seats by party, its elected mayor's party, and the parties on its Cabinet
 * (src/lib/party-balance.ts has the rules). The council's own list of councillors where it can be trusted, and
 * otherwise Open Council Data UK's count from shortly after May's elections. Councils are never ranked.
 */
export const PARTY_BALANCE_LICENCE =
  "Where source is \"council\": the council's own list of councillors, Open Government Licence v3.0. Where it is \"open-council-data\", and every yearly count: Open Council Data UK (opencouncildata.co.uk), CC BY-SA 4.0 (credit it and share on the same terms).";

export interface PartyBalanceRow extends PartyBalance {
  council: string;
  councilName: string;
  nation: string;
  gss: string | null;
  /** The parties of the councillors on its Cabinet, from the council's own list. Null where it has none, or the list can't be read as the Cabinet alone. */
  cabinet: HeldSeats[] | null;
  /** The council's leader, where its own records name one person as that. */
  leader: { name: string; party: string; partyId: string | null } | null;
  /** The council's own pages, or Open Council Data UK's. */
  sourceUrl: string | null;
  cabinetUrl: string | null;
  page: string;
}

/** Every council's, or that of the one named. */
export async function partyBalanceRows(only?: string): Promise<PartyBalanceRow[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("councillors", "committees", "meetings", "reference");
  const [own, yearly, cabinets] = await Promise.all([
    rows<OwnLine & { councilId: string; readOn: string }>(sql`
      select p.council_id as "councilId", case when not ${IS_ELECTED_MAYOR} then p.ward_slug end as ward, nullif(trim(p.party_label), '') as label,
        p.party_id as "partyId", count(*)::int as seats, (max(p.updated_at) at time zone 'Europe/London')::date::text as "readOn"
      from councillors p where p.current and p.name !~* '\\mvacan(t|cy|cies)\\M' ${only ? sql`and p.council_id = ${only}` : sql``} group by 1, 2, 3, 4`),
    only ? getComposition(only).then((c) => (c ? [c] : [])) : listCompositions(),
    only ? councilCabinet(only).then((c) => (c ? [c] : [])) : allCabinets(),
  ]);
  const out: PartyBalanceRow[] = [];
  for (const c of CURRENT_COUNCILS.filter((x) => !only || x.id === only)) {
    const lines = own.filter((o) => o.councilId === c.id);
    const balance = partyBalance({
      council: { id: c.id, mayor: ELECTED_MAYORS.has(c.id) },
      own: lines.map(({ ward, label, partyId, seats }) => ({ ward, label, partyId, seats })),
      ownReadOn: lines.map((o) => o.readOn).sort().at(-1) ?? null,
      yearly: yearly.find((y) => y.councilId === c.id) ?? null,
    });
    if (!balance) continue;
    const council = councilConfig(c.id);
    // A council whose own list is not used has no Cabinet taken from it either.
    const cabinet = balance.source === "council" ? cabinets.find((x) => x.councilId === c.id) : undefined;
    const parties = cabinetParties((cabinet?.members ?? []).map((m) => ({ label: m.partyLabel, partyId: m.partyId })));
    // One person or nobody: a post two people share has no single holder, and an elected mayor is given by party alone, as before.
    const leaders = cabinet && !cabinet.electedMayor ? leadersOf(cabinet) : [];
    const leader = leaders.length === 1 ? leaders[0] : undefined;
    out.push({
      council: c.id,
      councilName: c.name,
      nation: c.nation,
      gss: c.gss,
      ...balance,
      cabinet: parties,
      // A local group in the council's own words, as in `parties`.
      leader: leader ? { name: leader.name, party: leader.partyId || !leader.partyLabel ? partyName("en", leader.partyId, null) : leader.partyLabel, partyId: leader.partyId } : null,
      sourceUrl: balance.source === "council" ? (council ? councillorsUrl(council) : null) : "https://opencouncildata.co.uk",
      cabinetUrl: parties || leader ? (cabinet?.officialUrl ?? null) : null,
      page: `${SITE.url}/${council?.active ? c.id : `councils/${c.id}`}`,
    });
  }
  return out;
}

export async function apiPartyBalance(council: string | null, page: number, size: number): Promise<ApiList> {
  const all = (await partyBalanceRows()).filter((r) => !council || r.council === council);
  // `top` is for our own pages: the counts beside it say the same.
  const open = all.slice((page - 1) * size, page * size).map((r) => Object.fromEntries(Object.entries(r).filter(([key]) => key !== "top")));
  return { total: all.length, page, pageSize: size, rows: open as ApiList["rows"] };
}
