import { sql, type SQL } from "drizzle-orm";
import { ELECTED_MAYORS } from "@data/curated/elected-mayors";
import { WHOLE_AREA } from "./whole-area";

/** "Mayor Ann Example", as a council with an elected mayor writes its own: never "Mayor, Ann" or "Deputy Mayor Ann Example". */
export const MAYOR_IN_NAME = "^(the +)?((directly +)?elected +|executive +|city +)?mayor +[^ ]";

const MAYORAL = sql.join([...ELECTED_MAYORS].map((id) => sql`${id}`), sql`, `);

/**
 * Whether `p`, a row of councillors, is a directly elected mayor: someone the council's own list gives a party, and
 * calls Mayor or gives no ward or the whole area as one (src/lib/whole-area.ts). A mayor holds none of the council's
 * seats. Hackney's list gives its Mayor a ward as well.
 */
export const IS_ELECTED_MAYOR: SQL = sql`(p.council_id in (${MAYORAL}) and coalesce(p.party_id, nullif(trim(p.party_label), '')) is not null
  and (p.ward_slug is null or p.ward_slug = p.council_id or p.ward_slug ~ ${WHOLE_AREA} or p.name ~* ${MAYOR_IN_NAME}))`;

/**
 * Whether `p` holds a seat now. Entries named "Vacant" or "Vacancy", or marked as having died, are not councillors.
 * Postgres writes the end of a word \y: its \b is a backspace, so this rule matched nothing until 24 December 2026.
 */
export const HOLDS_SEAT: SQL = sql`(p.current and p.name !~* '^vacan(cy|t)\\y' and p.name !~* '\\(deceased\\)' and not ${IS_ELECTED_MAYOR})`;

/**
 * Councillors by party and group, for one council or all of them, with the
 * council's ID on each row. The site (src/data/elections.ts) and the
 * pipeline (council overviews) both count seats with this query; group the
 * rows with seatGroups() in ./seats.ts.
 */
export function currentSeatsQuery(councilId?: string): SQL {
  return sql`
    select p.council_id as "councilId", p.party_id as "partyId",
      case when p.party_id is null then coalesce(nullif(trim(p.party_label), ''), 'No party recorded') end as label,
      count(*)::int as seats
    from councillors p where ${HOLDS_SEAT} ${councilId ? sql`and p.council_id = ${councilId}` : sql``}
    group by 1, 2, 3 order by 1, 4 desc`;
}
