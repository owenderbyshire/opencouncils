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
 * `finalStage` gives that instead, from the last stage of the count.
 */
import { csvRecords } from "./statswales";

export const SCOTTISH_VOTES_URL = "https://election.indylive.radio/2022/SCO/council22-indylive-radio.csv";
export const SCOTTISH_VOTES_DAY = "2022-05-05";

export interface ScottishWardVotes {
  /** Democracy Club's candidate id → first-preference votes. */
  first: Map<string, number>;
  electorate: number | null;
  /** The last stage of the count, or null where it did not leave someone standing without a seat. */
  finalStage: FinalStage | null;
}

export interface FinalStage {
  stage: number;
  /** Votes held then by the last candidate elected, and by the closest candidate not elected. */
  lastElected: number;
  notElected: number;
}

const num = (s: string | undefined) => (s === undefined || s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));

/** By ward GSS code ("S13002835"). A ward nobody contested, or with a candidate's votes missing, is left out. */
export function parseScottishVotes(csv: string): Map<string, ScottishWardVotes> {
  const by = new Map<string, Record<string, string>[]>();
  for (const r of csvRecords(csv.replace(/^\uFEFF/, ""))) {
    if (!/^S13\d{6}$/.test(r.map_ward_id ?? "")) continue;
    by.set(r.map_ward_id, [...(by.get(r.map_ward_id) ?? []), r]);
  }
  const out = new Map<string, ScottishWardVotes>();
  for (const [ward, rows] of by) {
    if (rows.some((r) => r.contested !== "1" || num(r.first_prefs) === null)) continue;
    // The file is only used where it agrees with itself: first preferences add up to the valid votes.
    const valid = num(rows[0].valid_poll);
    const sum = rows.reduce((n, r) => n + (num(r.first_prefs) ?? 0), 0);
    if (valid !== null && valid !== sum) continue;
    out.set(ward, { first: new Map(rows.map((r) => [r.id, num(r.first_prefs)!])), electorate: num(rows[0].electorate), finalStage: finalStage(rows) });
  }
  return out;
}

function finalStage(rows: Record<string, string>[]): FinalStage | null {
  const at = (r: Record<string, string>, stage: number) => (stage === 1 ? num(r.first_prefs) : num(r[`total_votes${String(stage).padStart(2, "0")}`]));
  const elected = rows.filter((r) => r.elected === "1");
  const standing = rows.filter((r) => r.status === "Not elected");
  if (!elected.length || !standing.length) return null;
  const stage = Math.max(...elected.map((r) => num(r.occurred_on_count) ?? 0));
  const last = elected.filter((r) => num(r.occurred_on_count) === stage).map((r) => at(r, stage));
  const others = standing.map((r) => at(r, stage));
  if (!stage || [...last, ...others].some((v) => v === null)) return null;
  const lastElected = Math.min(...(last as number[]));
  const notElected = Math.max(...(others as number[]));
  return lastElected < notElected ? null : { stage, lastElected: Math.round(lastElected * 100) / 100, notElected: Math.round(notElected * 100) / 100 };
}
