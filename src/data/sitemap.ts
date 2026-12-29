import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { REMOVED_STATUS } from "@/lib/meeting-status";
import { isWard } from "@/lib/whole-area";
import { leftOut, rows, sql } from "./db";
import { electedTo, neighbourWard } from "./neighbours";

/** Every page a council's records give it, for that council's sitemap. */
export interface CouncilSitemapPaths {
  meetings: number[];
  committees: number[];
  councillors: number[];
  wards: string[];
}

export async function councilSitemapPaths(councilId: string): Promise<CouncilSitemapPaths> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("meetings", "councillors", "committees");
  const ids = async (q: ReturnType<typeof sql>) => (await rows<{ id: number }>(q).catch(leftOut([]))).map((r) => r.id);
  const [meetings, committees, councillors, wards] = await Promise.all([
    ids(sql`select id from meetings where council_id = ${councilId} and status is distinct from ${REMOVED_STATUS} order by date desc, id`),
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
