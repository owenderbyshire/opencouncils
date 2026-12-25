import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { REGISTER } from "@data/curated/councils";
import type { WardByElectionsState } from "../../pipeline/sources/dc-results";
import { byElectionCoverage, byElectionList, type CouncilHeld } from "@/lib/by-elections";
import { byElectionsShown, byElectionsUnavailable } from "@/lib/held-back";
import { HELD_BACK } from "./held-back";
import { one, rows, sql } from "./db";
import type { ApiList } from "./open-data";

/**
 * Every council by-election held, across the UK, from what the ward-by-elections job keeps (src/lib/by-elections.ts has
 * the rules). The wards list has the ones in each ward voting next, with their candidates; this has the rest too.
 */
export const BY_ELECTIONS_LICENCE =
  "Democracy Club, CC BY 4.0 (credit Democracy Club and link each council's result). Votes in Scotland in 2022, in `before`: Gerry Mulvenna for IndyLive, CC BY-SA 4.0 (credit him).";

export async function apiByElections(council: string | null, page: number, pageSize: number): Promise<ApiList> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const [state, held] = await Promise.all([
    one<{ value: WardByElectionsState }>(sql`select value from pipeline_state where key = 'ward-by-elections'`),
    rows<CouncilHeld & { id: string }>(sql`
      select split_part(key, ':', 2) as id, value->'wards' as wards, value->'newWards' as "newWards", value->'earlier' as earlier, value->'boundaries' as boundaries
      from pipeline_state where key like 'ward-results:%'`),
  ]);
  const value = state?.value ?? null;
  const every = byElectionList(value, new Map(held.map((h) => [h.id, h])), new Map(REGISTER.map((c) => [c.id, { name: c.name, nation: c.nation }]))).filter((b) => !council || b.council === council);
  const all = byElectionsShown(every, HELD_BACK);
  return { total: all.length, page, pageSize, coverage: { ...byElectionCoverage(value), unavailable: byElectionsUnavailable(every, HELD_BACK) }, rows: all.slice((page - 1) * pageSize, page * pageSize) as unknown as ApiList["rows"] };
}
