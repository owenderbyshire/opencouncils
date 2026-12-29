import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { REGISTER } from "../../data/curated/councils";
import type { CouncilWardResults } from "../../pipeline/jobs/ward-results";
import type { WardByElectionsState, WardResult } from "../../pipeline/sources/dc-results";
import type { WardProfilesState } from "../../pipeline/jobs/ward-profiles";
import type { CensusAreasState } from "../../pipeline/jobs/census-areas";
import { byElectionRows, byElectionsByWard, byWard, type WardByElection } from "@/lib/ward-by-elections";
import { codesKept, nameToday, nextFacts, nextMap, type NextFacts } from "@/lib/next-wards";
import { checkedTurnout, usualVoters, type TurnoutWithheld } from "@/lib/turnout";
import { censusOf, wardsKept, type CensusByWard } from "@/lib/ward-census";
import { factsByWard, type WardFacts } from "@/lib/ward-facts";
import { isWard } from "@/lib/whole-area";
import { ukToday } from "@/i18n/format";
import { holdBack } from "@/lib/held-back";
import { HELD_BACK } from "./held-back";
import type { ApiList } from "./open-data";
import { leftOut, one, rows, sql } from "./db";

/**
 * Every ward voting on the next election day: its last result (Democracy
 * Club, CC BY), its boundaries and its census figures (ONS and National
 * Records of Scotland, Open Government Licence). Read from what the
 * ward-results, ward-profiles and census-areas jobs keep. Area figures
 * only.
 */
export const WARDS_LICENCE =
  "Results: Democracy Club, CC BY 4.0 (credit Democracy Club and link each council's result). Votes in Scotland (votesFrom \"indylive\"): Gerry Mulvenna for IndyLive, CC BY-SA 4.0. Census figures: Office for National Statistics and, for Scotland, National Records of Scotland, Open Government Licence v3.0. Where censusBestFit is true they are added up from the census's output areas, because the ward's map is newer than the census's ward tables. Where censusWard is given they are for the ward this one replaces, in use now under that code: one of the same name, or one that an order shows to keep nearly all its voters. Boundaries: Democracy Club's Every Election.";

export interface WardRow extends NextFacts {
  council: string;
  councilName: string | null;
  ward: string;
  name: string;
  gss: string | null;
  /** The seats filled at its last ordinary result: 0 where none is held. `seatsNext` has how many it elects next, where an order says. */
  seats: number;
  /** The day of the ward's last ordinary result. */
  lastVoted: string | null;
  /** True when no more people stood than there were seats that day, so all of them were elected without a vote. */
  uncontested: boolean;
  /** True when the council's ward map on election day began after that result. This ward may be unchanged: the source does not say which moved. `areaNext` does, where an order is held. */
  boundariesChanged: boolean;
  /** False while the ballots for election day are not listed yet: until then these are the wards on the council's map. */
  ballotListed: boolean;
  /** Null where the source gives none, or gives one that the votes show to be wrong (src/lib/turnout.ts). */
  turnout: number | null;
  electorate: number | null;
  /** Why a published turnout is left out: "votes-exceed-voters", "electorate-slip" or "counts-votes". Null where it is given, or none was published. */
  turnoutWithheld: TurnoutWithheld | null;
  /** Parties of the candidates elected, most votes first. */
  elected: string[];
  /** Under "stv" the votes are first preferences, so the gap between two candidates never says how close a seat was: see decidingStage. */
  candidates: { name: string; party: string; partyId: string; votes: number | null; elected: boolean }[];
  /** How the ward votes: "stv" (single transferable vote) in Scotland and Northern Ireland, "most-votes" in England and Wales. */
  voting: "stv" | "most-votes";
  /** "indylive" where the votes are Gerry Mulvenna's (CC BY-SA); null where they are Democracy Club's or there are none. */
  votesFrom: "indylive" | null;
  /** Under "stv", the votes held when the last seat was settled, by the candidate who took it and the closest who did not, with each one's party. */
  decidingStage: { stage: number; lastElected: number; notElected: number; lastElectedParty?: string; notElectedParty?: string } | null;
  resultSource: string | null;
  /** By-elections in the ward since that result, newest first. In Scotland and Northern Ireland the votes are first preferences, and are often not published there. */
  byElections: WardByElection[];
  /** Census shares in per cent: 2021 in England and Wales, 2022 in Scotland. Empty in Northern Ireland, and where the ward's map has no official codes yet. */
  census: Record<string, number>;
  /**
   * True where the ward's map is newer than the census's ward tables, so its shares are added up from the census's smallest
   * areas (the statistics office's "best fit"). So are those of a ward made by joining whole wards: `formerWards` has them.
   */
  censusBestFit: boolean;
  /**
   * For a ward on a map too new to have official codes: the code of the ward in use now whose shares these are. That is the
   * one of the same name (src/lib/ward-census.ts), or where an order is held the one whose area it keeps (src/lib/next-wards.ts).
   * Null where the shares are this ward's own or added up, or there are none.
   */
  censusWard: string | null;
  /** A sentence to give in place of the ward's last result while it is taken down (src/lib/held-back.ts): the row is then as if none were held. Null for every other ward. */
  unavailable: string | null;
  /** The days of by-elections since that are left out of `byElections` because their results are taken down. */
  byElectionsUnavailable: string[];
}

/** The census figures, by official ward code, that a council's rows are joined to. */
interface Census {
  profiles: CensusByWard;
  areas: Partial<Pick<CensusAreasState, "wards" | "wardsNow">> & { day?: string };
}

async function councilState(): Promise<{ id: string; value: CouncilWardResults }[]> {
  return rows<{ id: string; value: CouncilWardResults }>(sql`
    select substring(key from 14) as id, value from pipeline_state where key like 'ward-results:%' order by key`).catch(leftOut([]));
}

const COUNCILS = new Map(REGISTER.map((c) => [c.id, c]));

/** One council's rows, with whatever is held back already out of them (src/lib/held-back.ts). */
function rowsFor(id: string, value: CouncilWardResults, since: Map<string, WardResult[]>, { profiles, areas }: Census): WardRow[] {
  const out: WardRow[] = [];
  const c = COUNCILS.get(id);
  const councilName = c?.name ?? null;
  const voting = c?.nation === "Scotland" || c?.nation === "Northern Ireland" ? "stv" : "most-votes";
  const start = value.boundaries?.start ?? null;
  const usual = usualVoters(value.wards);
  const next = { ...Object.fromEntries(value.wards.map((w) => [w.ward, w.name])), ...Object.fromEntries(value.newWards.map((w) => [w, value.newNames?.[w] ?? w])) };
  const uncoded = !Object.keys(value.codes ?? {}).length && (!start || start > (areas.day ?? ""));
  const map = nextMap(id, start);
  const now = areas.wardsNow?.[c?.gss ?? ""];
  const kept = !uncoded ? {} : map ? codesKept(map, now) : wardsKept(next, now);
  const census = (ward: string, gss: string | null) => {
    const code = gss ?? kept[ward] ?? null;
    // A ward made by joining whole wards has no code of its own yet, and is kept under its address here.
    const shares = censusOf(code ?? `${id}/${ward}`, profiles, areas.wards ?? {});
    return { ...shares, censusWard: !gss && Object.keys(shares.census).length ? code : null };
  };
  for (const w of value.wards) {
    const gss = value.codes?.[w.ward] ?? null;
    out.push({
      council: id,
      councilName,
      ward: w.ward,
      name: w.name,
      gss,
      seats: w.seats,
      lastVoted: w.date,
      uncontested: !!w.uncontested,
      boundariesChanged: !!start && start > w.date,
      ballotListed: value.ballotsListed ?? true,
      ...checkedTurnout(w, usual),
      elected: w.candidates.filter((c) => c.elected).map((c) => c.party),
      candidates: w.candidates.map(({ name, party, partyId, votes, elected }) => ({ name, party, partyId, votes, elected })),
      voting,
      votesFrom: w.votesFrom ?? null,
      decidingStage: w.decidingStage ?? null,
      resultSource: w.source,
      byElections: byElectionRows(since.get(`${id}/${w.ward}`), w.date, start),
      ...census(w.ward, gss),
      unavailable: null,
      byElectionsUnavailable: [],
      ...nextFacts(id, w.ward, start, w, now),
    });
  }
  for (const ward of value.newWards) {
    const gss = value.codes?.[ward] ?? null;
    out.push({ council: id, councilName, ward, name: value.newNames?.[ward] ?? ward, gss, seats: 0, lastVoted: null, uncontested: false, boundariesChanged: true, ballotListed: value.ballotsListed ?? true, turnout: null, electorate: null, turnoutWithheld: null, elected: [], candidates: [], voting, votesFrom: null, decidingStage: null, resultSource: null, byElections: byElectionRows(since.get(`${id}/${ward}`), null, start), ...census(ward, gss), unavailable: null, byElectionsUnavailable: [], ...nextFacts(id, ward, start, null, now) });
  }
  return out.map((w) => holdBack(w, HELD_BACK));
}

/**
 * What each ward's own page adds to the names of its councillors, by the ward's name (officialLetters): how it last voted, party
 * by party and without the names of those who stood, and what the census says about it. Reads one council's records and
 * no others, because ward pages are opened one at a time.
 */
export async function wardFacts(councilId: string): Promise<Record<string, WardFacts>> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference", "councillors");
  const gss = COUNCILS.get(councilId)?.gss ?? "";
  const [state, contests, here, areas] = await Promise.all([
    one<{ value: CouncilWardResults }>(sql`select value from pipeline_state where key = ${`ward-results:${councilId}`}`).catch(leftOut(null)),
    rows<{ value: WardResult }>(sql`
      select r.value from pipeline_state s, jsonb_each(s.value->'days') d, jsonb_array_elements(d.value->'results') r
      where s.key = 'ward-by-elections' and r.value->>'council' = ${councilId}`).catch(leftOut([])),
    rows<{ slug: string; name: string }>(sql`
      select w.slug, w.name_en as name from wards w
      where w.council_id = ${councilId} and exists (select 1 from councillors p where p.council_id = w.council_id and p.ward_slug = w.slug and p.current)`).catch(leftOut([])),
    // Each part is taken out once and then looked into: asked for ward by ward, the whole entry would be unpacked every time.
    one<{ names: Record<string, string> | null; own: CensusByWard | null; newer: CensusByWard | null; council: { figures: Record<string, number> } | null }>(sql`
      with a as materialized (
        select value->'wardsNow'->${gss}::text as names, value->'wards' as wards, value->'councils'->${gss}::text as council
        from pipeline_state where key = 'census-areas'),
      p as materialized (select value->'wards' as wards from pipeline_state where key = 'ward-profiles'),
      k as (
        select jsonb_object_keys(names) as code from a
        union select c.value from pipeline_state s, jsonb_each_text(s.value->'codes') c where s.key = ${`ward-results:${councilId}`})
      select a.names, a.council,
        (select jsonb_object_agg(k.code, p.wards->k.code) from p, k where p.wards ? k.code) as own,
        (select jsonb_object_agg(k.code, a.wards->k.code) from k where a.wards ? k.code) as newer
      from a`).catch(leftOut(null)),
  ]);
  const since = byWard(contests.map((r) => ({ ...r.value, council: councilId })));
  const rowsNext = state ? rowsFor(councilId, state.value, since, { profiles: {}, areas: {} }) : [];
  const results = rowsNext.map((r) => ({ ...r, name: nameToday(r, state?.value.boundaries?.start ?? null, ukToday()) }));
  return factsByWard({
    council: councilId,
    wards: here.filter((w) => isWard(w.slug, councilId)).map((w) => w.name),
    results,
    mapFrom: state?.value.boundaries?.start ?? null,
    today: ukToday(),
    census: { names: areas?.names ?? {}, own: areas?.own ?? {}, newer: areas?.newer ?? {}, council: areas?.council?.figures ?? {} },
  });
}

export async function wardRows(council: string | null): Promise<WardRow[]> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const [states, byElectionState, profiles, areas] = await Promise.all([
    councilState(),
    one<{ value: WardByElectionsState }>(sql`select value from pipeline_state where key = 'ward-by-elections'`).catch(leftOut(null)),
    one<{ value: WardProfilesState }>(sql`select value from pipeline_state where key = 'ward-profiles'`).catch(leftOut(null)),
    one<Pick<CensusAreasState, "wards" | "wardsNow"> & { day: string }>(sql`select value->'wards' as wards, value->'wardsNow' as "wardsNow", value->'list'->>'day' as day from pipeline_state where key = 'census-areas'`).catch(leftOut(null)),
  ]);
  const since = byElectionsByWard(byElectionState?.value ?? null);
  const census: Census = { profiles: profiles?.value?.wards ?? {}, areas: areas ?? {} };
  return states.filter(({ id }) => !council || id === council).flatMap(({ id, value }) => rowsFor(id, value, since, census));
}

export async function apiWards(council: string | null, page: number, size: number): Promise<ApiList> {
  const all = await wardRows(council);
  return { total: all.length, page, pageSize: size, rows: all.slice((page - 1) * size, page * size) as unknown as ApiList["rows"] };
}
