/**
 * First-preference votes in every Scottish ward on 5 May 2022, which
 * Democracy Club's own export leaves out. Gerry Mulvenna copied them from the
 * 32 councils' results pages for IndyLive and publishes them under CC BY-SA
 * 4.0 (election.indylive.radio/download), keyed by Democracy Club's candidate
 * ids. Credit Gerry Mulvenna wherever they are shown.
 *
 * Scotland elects councillors by single transferable vote: voters rank the
 * candidates, and seats are filled over several stages as votes move between
 * them. So first preferences alone never say how close the last seat was.
 * `decidingStage` gives that instead: what the last two candidates in the
 * running held when one of them lost.
 */
import { csvRecords } from "./statswales";

export const SCOTTISH_VOTES_URL = "https://election.indylive.radio/2022/SCO/council22-indylive-radio.csv";
export const SCOTTISH_VOTES_DAY = "2022-05-05";

export interface ScottishWardVotes {
  candidates: { id: string; name: string; first: number }[];
  electorate: number | null;
  /** Null where the file does not show who the last seat was between. */
  decidingStage: ReadStage | null;
}

export interface DecidingStage {
  stage: number;
  /** Votes held at that stage by the candidate who took the last seat, and by the closest one who did not. */
  lastElected: number;
  notElected: number;
  /** Those two candidates' parties, as Democracy Club names them (added by withScottishVotes). */
  lastElectedParty?: string;
  notElectedParty?: string;
}

/** The deciding stage as read here, with the file's ids of the two candidates it was between. */
export interface ReadStage extends DecidingStage {
  lastElectedId: string;
  notElectedId: string;
}

const num = (s: string | undefined) => (s === undefined || s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));

/**
 * Every ward's votes, under each of its candidates' ids: a person stands in one ward on one day, so the id finds the
 * ward whichever code it goes by. A ward nobody contested, or whose votes do not add up, is left out.
 */
export function parseScottishVotes(csv: string): Map<string, ScottishWardVotes> {
  const by = new Map<string, Record<string, string>[]>();
  for (const r of csvRecords(csv.replace(/^\uFEFF/, ""))) {
    if (r.cand_ward_id) by.set(r.cand_ward_id, [...(by.get(r.cand_ward_id) ?? []), r]);
  }
  const out = new Map<string, ScottishWardVotes>();
  for (const rows of by.values()) {
    if (rows.some((r) => r.contested !== "1" || num(r.first_prefs) === null)) continue;
    const valid = num(rows[0].valid_poll);
    const sum = rows.reduce((n, r) => n + (num(r.first_prefs) ?? 0), 0);
    if (valid !== null && valid !== sum) continue;
    const ward = { candidates: rows.map((r) => ({ id: r.id, name: r.name, first: num(r.first_prefs)! })), electorate: num(rows[0].electorate), decidingStage: decidingStage(rows) };
    for (const r of rows) out.set(r.id, ward);
  }
  return out;
}

/**
 * The stage at which the last seat was settled. Where a candidate was left standing without a seat, that is the stage
 * the last seat was filled. Where everyone else had been excluded, it is the stage of the last exclusion: that
 * candidate went out because someone still without a seat held more.
 */
function decidingStage(rows: Record<string, string>[]): ReadStage | null {
  const at = (r: Record<string, string>, stage: number) => (stage === 1 ? num(r.first_prefs) : num(r[`total_votes${String(stage).padStart(2, "0")}`]));
  const when = (r: Record<string, string>) => num(r.occurred_on_count) ?? 0;
  const elected = rows.filter((r) => r.elected === "1");
  const lost = rows.filter((r) => r.elected !== "1");
  const standing = lost.filter((r) => r.status === "Not elected");
  const stage = Math.max(0, ...(standing.length ? elected : lost).map(when));
  if (!stage) return null;
  const held = (list: Record<string, string>[]) => list.map((r) => ({ id: r.id, votes: at(r, stage) }));
  const winners = held(elected.filter((r) => when(r) >= stage));
  const losers = held(standing.length ? standing : lost.filter((r) => when(r) === stage));
  if (!winners.length || !losers.length || [...winners, ...losers].some((x) => x.votes === null)) return null;
  const last = winners.reduce((a, b) => (b.votes! < a.votes! ? b : a));
  const next = losers.reduce((a, b) => (b.votes! > a.votes! ? b : a));
  const round = (n: number) => Math.round(n * 100) / 100;
  return last.votes! < next.votes! ? null : { stage, lastElected: round(last.votes!), notElected: round(next.votes!), lastElectedId: last.id, notElectedId: next.id };
}
