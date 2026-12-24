import "server-only";
import { sharesSiteWith } from "@data/curated/shared-sites";
import { sql } from "./db";

/**
 * Councils that share a site (data/curated/shared-sites.ts) also share committees, so one council's records hold some
 * of its neighbour's councillors, and their wards. These two say whose they are, so that Worthing's pages don't call
 * Adur's serving councillors its own former ones.
 */

const served = (council: ReturnType<typeof sql>, ward: ReturnType<typeof sql>) =>
  sql`exists (select 1 from councillors x where x.council_id = ${council} and x.ward_slug = ${ward} and x.current)`;

const among = (ids: string[]) => sql`(${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`;

/**
 * For `p`, a councillor held under this council: the neighbour that elected them, or null. That is anyone who isn't
 * serving here and whom the neighbour holds too, serving or for one of its wards. Someone held for one of this
 * council's own wards did serve here, even if they have since moved to the neighbour.
 */
export function electedTo(councilId: string) {
  const neighbours = sharesSiteWith(councilId);
  if (!neighbours.length) return sql`null::text`;
  return sql`case when not p.current and not ${served(sql`p.council_id`, sql`p.ward_slug`)} then (
    select q.council_id from councillors q
    where q.council_id in ${among(neighbours)} and q.id = p.id and q.name = p.name
      and (q.current or ${served(sql`q.council_id`, sql`p.ward_slug`)})
    limit 1) end`;
}

/** For `w`, a ward held under this council: whether it is a neighbour's, with councillors there and none here. */
export function neighbourWard(councilId: string) {
  const neighbours = sharesSiteWith(councilId);
  if (!neighbours.length) return sql`false`;
  return sql`(not ${served(sql`w.council_id`, sql`w.slug`)} and exists (
    select 1 from councillors x where x.council_id in ${among(neighbours)} and x.ward_slug = w.slug and x.current))`;
}
