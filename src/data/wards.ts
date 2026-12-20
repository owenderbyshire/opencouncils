import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { REGISTER } from "../../data/curated/councils";
import type { CouncilWardResults } from "../../pipeline/jobs/ward-results";
import type { WardProfilesState } from "../../pipeline/jobs/ward-profiles";
import type { ApiList } from "./open-data";
import { one, rows, sql } from "./db";

/**
 * Every ward voting on the next election day: its last result (Democracy
 * Club, CC BY), its boundaries and, where the ward is unchanged since 2022,
 * its Census 2021 figures (ONS, Open Government Licence). Read from what the
 * ward-results and ward-profiles jobs keep. Area figures only.
 */
export const WARDS_LICENCE =
  "Results: Democracy Club, CC BY 4.0 (credit Democracy Club and link each council's result). Census figures: Office for National Statistics, Open Government Licence v3.0. Boundaries: Democracy Club's Every Election.";

export interface WardRow {
  council: string;
  councilName: string | null;
  ward: string;
  name: string;
  gss: string | null;
  seats: number;
  /** The day of the ward's last ordinary result. */
  lastVoted: string | null;
  /** True when the boundaries on election day started after that result. */
  boundariesChanged: boolean;
  turnout: number | null;
  electorate: number | null;
  /** Parties of the candidates elected, most votes first. */
  elected: string[];
  candidates: { name: string; party: string; partyId: string; votes: number | null; elected: boolean }[];
  resultSource: string | null;
  /** Census 2021 shares in per cent; empty where the ward is new since 2022 or in Scotland or Northern Ireland. */
  census: Record<string, number>;
}

async function councilState(): Promise<{ id: string; value: CouncilWardResults }[]> {
  return rows<{ id: string; value: CouncilWardResults }>(sql`
    select substring(key from 14) as id, value from pipeline_state where key like 'ward-results:%' order by key`).catch(() => []);
}

export async function wardRows(council: string | null): Promise<WardRow[]> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const [states, profiles] = await Promise.all([
    councilState(),
    one<{ value: WardProfilesState }>(sql`select value from pipeline_state where key = 'ward-profiles'`).catch(() => null),
  ]);
  const census = profiles?.value?.wards ?? {};
  const names = new Map(REGISTER.map((c) => [c.id, c.name]));
  const out: WardRow[] = [];
  for (const { id, value } of states) {
    if (council && id !== council) continue;
    const start = value.boundaries?.start ?? null;
    for (const w of value.wards) {
      const gss = value.codes?.[w.ward] ?? null;
      out.push({
        council: id,
        councilName: names.get(id) ?? null,
        ward: w.ward,
        name: w.name,
        gss,
        seats: w.seats,
        lastVoted: w.date,
        boundariesChanged: !!start && start > w.date,
        turnout: w.turnout,
        electorate: w.electorate,
        elected: w.candidates.filter((c) => c.elected).map((c) => c.party),
        candidates: w.candidates,
        resultSource: w.source,
        census: (gss && census[gss]?.figures) || {},
      });
    }
    for (const ward of value.newWards) {
      const gss = value.codes?.[ward] ?? null;
      out.push({ council: id, councilName: names.get(id) ?? null, ward, name: ward, gss, seats: 0, lastVoted: null, boundariesChanged: true, turnout: null, electorate: null, elected: [], candidates: [], resultSource: null, census: (gss && census[gss]?.figures) || {} });
    }
  }
  return out;
}

export async function apiWards(council: string | null, page: number, size: number): Promise<ApiList> {
  const all = await wardRows(council);
  return { total: all.length, page, pageSize: size, rows: all.slice((page - 1) * size, page * size) as unknown as ApiList["rows"] };
}
