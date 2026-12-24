import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { REMOVED_STATUS } from "@/lib/meeting-status";
import { isWard } from "@/lib/whole-area";
import { rows, sql } from "./db";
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
  const ids = async (q: ReturnType<typeof sql>) => (await rows<{ id: number }>(q).catch(() => [])).map((r) => r.id);
  const [meetings, committees, councillors, wards] = await Promise.all([
    ids(sql`select id from meetings where council_id = ${councilId} and status is distinct from ${REMOVED_STATUS} order by date desc, id`),
    ids(sql`select id from committees where council_id = ${councilId} order by id`),
    ids(sql`select p.id from councillors p where p.council_id = ${councilId} and ${electedTo(councilId)} is null order by p.id`),
    rows<{ slug: string }>(sql`select w.slug from wards w where w.council_id = ${councilId} and not ${neighbourWard(councilId)} order by w.slug`).catch(() => []),
  ]);
  return { meetings, committees, councillors, wards: wards.map((w) => w.slug).filter((slug) => isWard(slug, councilId)) };
}
