import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { REGISTER } from "@data/curated/councils";
import type { CouncilWardResults } from "../../pipeline/jobs/ward-results";
import type { WardByElectionsState } from "../../pipeline/sources/dc-results";
import { earlierRows, electionRows, type EarlierResult, type ElectionRow, type ElectionTotals, type PastResult } from "@/lib/past-results";
import { byElectionsByWard } from "@/lib/ward-by-elections";
import { earlierShown, isHeldBack } from "@/lib/held-back";
import { HELD_BACK } from "./held-back";
import { one, rows, sql } from "./db";
import type { ApiList } from "./open-data";

/**
 * How each council voting on the next election day has voted before, back to 2006: the seats each party won at each
 * ordinary election, and each ward's results before the last one that /api/v1/wards gives (src/lib/past-results.ts has
 * the rules).
 */
export const PAST_RESULTS_LICENCE =
  "England, Scotland and Wales up to 2021: DCLEAPIL v1.0, Jason Leman (2025), https://doi.org/10.6084/m9.figshare.28920872.v1, CC BY-SA 4.0 (credit it, and share what you make from it on the same terms). It draws on Andrew Teale's Local Elections Archive Project and Democracy Club. Later results, by-elections and Northern Ireland: Democracy Club, CC BY 4.0 (credit Democracy Club). Votes in Scotland in 2022: Gerry Mulvenna for IndyLive, CC BY-SA 4.0 (credit him).";

/** The most councils in one page: a council that votes three years in four has many results. */
const PAGE_MAX = 20;

export interface PastResultsRow {
  council: string;
  councilName: string | null;
  /** The ward map the council votes on next: the day it began, and the order that made it where the source names one. Null where it could not be read. */
  boundaries: { from: string; title: string | null; order: string | null } | null;
  /** Every ward that voted each day, whatever its boundaries since. A ward whose vote was put off, as when a candidate died, is in it with the vote it held some weeks later. Councils that elect by thirds fill about a third of their seats at a time. A day is left out where every winner isn't known. */
  elections: ElectionRow[];
  /** Only the wards with a result held on the boundaries they vote on next. `resultsUnavailable` has the days of any left out because they are taken down (src/lib/held-back.ts). */
  wards: { ward: string; name: string; results: EarlierResult[]; resultsUnavailable: string[] }[];
}

interface Held {
  id: string;
  /** The coming election's boundaries. */
  map: CouncilWardResults["boundaries"];
  wards: { ward: string; name: string; date: string }[] | null;
  earlier: Record<string, PastResult[]> | null;
  elections: ElectionTotals[] | null;
  before: { wards: Record<string, PastResult[]>; elections: ElectionTotals[] } | null;
}

export async function apiPastResults(council: string | null, page: number, asked: number): Promise<ApiList> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const pageSize = Math.min(asked, PAGE_MAX);
  const wanted = council ? sql`key = ${`ward-results:${council}`}` : sql`key like 'ward-results:%'`;
  const [count, held, byElections] = await Promise.all([
    one<{ n: number }>(sql`select count(*)::int as n from pipeline_state where ${wanted}`),
    rows<Held>(sql`
      select split_part(r.key, ':', 2) as id, r.value->'boundaries' as map,
        (select jsonb_agg(jsonb_build_object('ward', w->'ward', 'name', w->'name', 'date', w->'date') order by n) from jsonb_array_elements(r.value->'wards') with ordinality as x(w, n)) as wards,
        r.value->'earlier' as earlier, r.value->'elections' as elections,
        (select p.value from pipeline_state p where p.key = 'past-results:' || split_part(r.key, ':', 2)) as before
      from (select key, value from pipeline_state where ${wanted} order by key limit ${pageSize} offset ${(page - 1) * pageSize}) r order by r.key`),
    one<{ value: WardByElectionsState }>(sql`select value from pipeline_state where key = 'ward-by-elections'`),
  ]);
  const names = new Map(REGISTER.map((c) => [c.id, c.name]));
  const since = byElectionsByWard(byElections?.value ?? null);
  const list: PastResultsRow[] = held.map(({ id, map, wards, earlier, elections, before }) => ({
    council: id,
    councilName: names.get(id) ?? null,
    boundaries: map && { from: map.start, title: map.title || null, order: map.legislation },
    elections: isHeldBack(HELD_BACK, id, null, null) ? [] : electionRows([elections ?? [], before?.elections]),
    wards: (wards ?? [])
      .map(({ ward, name, date }) => ({
        ward,
        name,
        ...earlierShown(earlierRows([earlier?.[ward], before?.wards[ward]], since.get(`${id}/${ward}`), date, map?.start ?? null), HELD_BACK, id, ward),
      }))
      .filter((w) => w.results.length || w.resultsUnavailable.length),
  }));
  return { total: count?.n ?? 0, page, pageSize, rows: list as unknown as ApiList["rows"] };
}
