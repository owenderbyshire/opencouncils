import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { REMOVED_STATUS } from "@/lib/meeting-status";
import { rows, sql } from "./db";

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
    ids(sql`select id from councillors where council_id = ${councilId} order by id`),
    rows<{ slug: string }>(sql`select slug from wards where council_id = ${councilId} order by slug`).catch(() => []),
  ]);
  return { meetings, committees, councillors, wards: wards.map((w) => w.slug) };
}
