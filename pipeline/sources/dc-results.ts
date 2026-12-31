/**
 * Council election results ward by ward, from Democracy Club's candidates
 * database (candidates.democracyclub.org.uk), which collects every candidate
 * and result from returning officers' notices. Read from its open CSV export
 * (no key), one file per election day. The data is under CC BY: every page
 * that shows it credits Democracy Club and links to the council's own result
 * (`results_source`).
 *
 * Only ordinary contests are kept: by-elections ("<ward>.by.<date>") are left
 * out, so a ward's latest result is the one the whole ward last voted in. The
 * source marks a poll as cancelled when no more people stood than there were
 * seats. Those wards are kept, as won without a vote (`uncontested`). It marks
 * one the same way when a candidate died and the vote was put off (`calledOff`):
 * that vote comes some weeks later, under an ordinary ballot id with its own
 * date, and goes with the election day it was put off from (`addPutOff`).
 * Figures are kept as published, but for a count known to be a vote out
 * (data/curated/counts-put-right.ts): a turnout or electorate the source does
 * not give stays null.
 */
import { COUNTS_PUT_RIGHT } from "../../data/curated/counts-put-right";
import { soonAfter } from "../../src/lib/ward-by-elections";
import { fetchText } from "../lib/http";
import type { DecidingStage, ScottishWardVotes } from "./scottish-votes";
import { csvRecords, type CsvRecord } from "./statswales";

export const DC_CANDIDATES = "https://candidates.democracyclub.org.uk";

/**
 * The election days read, newest last: every ordinary council election day since 2022 (18 May 2023 is Northern Ireland's).
 * An entry in RESULTS_HELD_BACK (src/lib/held-back.ts) has the day of the result it is about, so one left from an earlier
 * day can't touch the new result. Clear it within a month of adding a day here (AGENTS.md has the steps).
 */
export const RESULT_DAYS = ["2022-05-05", "2023-05-04", "2023-05-18", "2024-05-02", "2025-05-01", "2026-05-07"] as const;

export const exportUrl = (date: string) => `${DC_CANDIDATES}/data/export_csv/?election_date=${date}&field_group=results`;

/** `refused`: the site turned our reader away, by its status or with a web page where the data should be. It is not asked again. */
export type NotRead = { ok: false; error: string; refused: boolean };
export const refusedBy = (status: number | null) => status === 401 || status === 403 || status === 429;
export const isWebPage = (text: string) => /^\uFEFF?\s*</.test(text);

/** Why a reply is not the results file, or null when it is. A day with no results still has the file's heading line. */
export function notTheExport(text: string): NotRead | null {
  if (isWebPage(text)) return { ok: false, error: "a web page came back in place of the results", refused: true };
  return /^[^\n]*\bballot_paper_id\b/.test(text) ? null : { ok: false, error: "the reply was not the results file", refused: false };
}

/** One election day's results, asked for once. */
export async function readExport(date: string): Promise<{ ok: true; text: string } | NotRead> {
  const r = await fetchText(exportUrl(date), { fresh: true, retries: 0 });
  if (!r.ok) return { ok: false, error: r.error, refused: refusedBy(r.status) };
  return notTheExport(r.text) ?? { ok: true, text: r.text };
}

export interface Candidate {
  /** Democracy Club's id for the person. Absent in results stored before 23 December 2026. */
  id?: string;
  name: string;
  party: string;
  /** Democracy Club's party id ("PP53"; joint descriptions "joint-party:63-77"); empty for an independent with none. */
  partyId: string;
  /** Null when no count has been published yet. */
  votes: number | null;
  elected: boolean;
}

export interface WardResult {
  /** The ward's id in Democracy Club's ballot ids ("adamsdown"). */
  ward: string;
  /** The ward's name as the ballot gave it. */
  name: string;
  date: string;
  ballot: string;
  seats: number;
  /** Null where the source gives none. */
  turnout: number | null;
  electorate: number | null;
  spoilt: number | null;
  /** The council's own result page, where Democracy Club records it. */
  source: string | null;
  /** Most votes first. */
  candidates: Candidate[];
  /** No more people stood than there were seats, so all of them were elected without a vote. */
  uncontested?: true;
  /** The source names fewer winners than there were seats for. Never shown: kept so that the council's seats that day are not given short. */
  winnersMissing?: true;
  /** More people stood than there were seats, and the poll was cancelled: nobody was elected at it, whatever the source marks. */
  calledOff?: true;
  /**
   * Held in the weeks after the council's election day, under an ordinary ballot id: a vote put off, as when a candidate
   * dies, or one for a seat that nobody stood for on the day.
   */
  putOff?: true;
  /** Single transferable vote (Scotland and Northern Ireland): each candidate's votes are first preferences. */
  stv?: true;
  /** Where the votes came from, when not Democracy Club ("indylive"). */
  votesFrom?: "indylive";
  /** Under single transferable vote, how the last seat was settled (pipeline/sources/scottish-votes.ts). */
  decidingStage?: DecidingStage;
}

const num = (s: string | undefined): number | null => {
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/** The address in a note of where a result was found: the council's own where the note has two, as some do, or words after it. Null for a note that doesn't start with one. */
export function resultLink(note: string | undefined): string | null {
  const links = note?.startsWith("http") ? (note.match(/https?:\/\/\S+/g) ?? []) : [];
  return links.find((l) => /^https?:\/\/[^/]+\.gov\.uk(\/|$)/.test(l)) ?? links[0] ?? null;
}

/** "local.cardiff.adamsdown.2022-05-05" → council "cardiff", ward "adamsdown"; null for a by-election or anything else. */
export function ballotParts(ballot: string): { council: string; ward: string } | null {
  const m = /^local\.([^.]+)\.([^.]+)\.(\d{4}-\d{2}-\d{2})$/.exec(ballot);
  return m ? { council: m[1], ward: m[2] } : null;
}

/** "local.bolton.westhoughton-south.by.2026-12-10" → council "bolton", ward "westhoughton-south"; null for an ordinary contest or anything else. */
export function byElectionParts(ballot: string): { council: string; ward: string } | null {
  const m = /^local\.([^.]+)\.([^.]+)\.by\.(\d{4}-\d{2}-\d{2})$/.exec(ballot);
  return m ? { council: m[1], ward: m[2] } : null;
}

/** The votes counted for a candidate, put right where the source is known to be a vote out (data/curated/counts-put-right.ts). */
const counted = (ballot: string, c: Candidate): number | null =>
  COUNTS_PUT_RIGHT.find((x) => x.ballot === ballot && x.party === c.party && x.from === c.votes && c.elected)?.to ?? c.votes;

/** Whether anyone is recorded as elected at this very vote. */
const electedThen = (w: WardResult) => !w.calledOff && w.candidates.some((c) => c.elected);

/**
 * Every ordinary council ward contest in one export, by council slug, then ward. With `partsOf`, the contests it names
 * instead. Read ballot by ballot, because a ward can have two in one file: the poll that was cancelled, and the later one
 * its vote was put off to. The one that elected someone is kept, under its own date.
 */
export function parseResults(rows: CsvRecord[], partsOf = ballotParts): Map<string, Map<string, WardResult>> {
  const ballots = new Map<string, { council: string; cancelled: boolean; w: WardResult }>();
  for (const r of rows) {
    const id = r.ballot_paper_id ?? "";
    const parts = partsOf(id);
    if (!parts) continue;
    let b = ballots.get(id);
    if (!b) {
      const w: WardResult = {
        ward: parts.ward,
        name: r.post_label,
        date: r.election_date,
        ballot: id,
        seats: num(r.seats_contested) ?? 1,
        turnout: num(r.turnout_percentage),
        electorate: num(r.total_electorate),
        spoilt: num(r.spoilt_ballots),
        source: resultLink(r.results_source),
        candidates: [],
      };
      ballots.set(id, (b = { council: parts.council, cancelled: r.cancelled_poll === "t", w }));
    }
    b.w.candidates.push({ id: r.person_id, name: r.person_name, party: r.party_name, partyId: r.party_id, votes: num(r.votes_cast), elected: r.elected === "t" });
  }
  const [day] = [...ballots.values()].map(({ w }) => w.date).sort();
  const out = new Map<string, Map<string, WardResult>>();
  for (const { council, cancelled, w } of ballots.values()) {
    for (const c of w.candidates) c.votes = counted(w.ballot, c);
    w.candidates.sort((a, b) => (b.votes ?? -1) - (a.votes ?? -1) || a.name.localeCompare(b.name));
    if (partsOf === ballotParts && w.date > day) w.putOff = true;
    if (cancelled) {
      for (const c of w.candidates) c.votes = null;
      if (w.candidates.length <= w.seats && w.candidates.every((c) => c.elected)) w.uncontested = true;
      else {
        w.winnersMissing = true;
        if (w.candidates.length > w.seats) w.calledOff = true;
      }
    }
    const wards = out.get(council) ?? new Map<string, WardResult>();
    out.set(council, wards);
    const other = wards.get(w.ward);
    if (!other || (electedThen(w) && !(electedThen(other) && other.date > w.date))) wards.set(w.ward, w);
  }
  return out;
}

export const parseResultsCsv = (text: string) => parseResults(csvRecords(text));

/** The contests in one export that were held and have a winner recorded, by council slug, then ward. */
function decided(text: string, partsOf: typeof ballotParts): Map<string, Map<string, WardResult>> {
  const all = parseResults(csvRecords(text), partsOf);
  for (const [council, wards] of all) {
    for (const [ward, w] of wards) if (!electedThen(w)) wards.delete(ward);
    if (!wards.size) all.delete(council);
  }
  return all;
}

/** Every council by-election in one export that has a winner recorded. */
export const parseByElectionsCsv = (text: string) => decided(text, byElectionParts);

/** The ordinary contests in the export of a day that votes were put off to. */
export function parsePutOffCsv(text: string): Map<string, Map<string, WardResult>> {
  const all = decided(text, ballotParts);
  for (const wards of all.values()) for (const w of wards.values()) w.putOff = true;
  return all;
}

/**
 * Puts a council's votes that were put off into the election day each was put off from: its last one, if that was in the
 * weeks before and the ward elected nobody then. Each keeps its own date. The source calls a few of them by-elections, so
 * one of those counts where the ward's vote is known to have been cancelled on the day. A ward that did elect someone on
 * the day has voted again since, and is left as it was. Returns those put in.
 */
export function addPutOff(days: Map<string, Map<string, WardResult>>, later: [ward: string, vote: WardResult][]): WardResult[] {
  return later.flatMap(([ward, vote]) => {
    const from = [...days.keys()].filter((day) => soonAfter(vote.date, day)).sort().at(-1);
    const wards = from ? days.get(from) : undefined;
    const held = wards?.get(ward);
    if (!wards || (held ? electedThen(held) : !vote.putOff)) return [];
    const w: WardResult = { ...vote, putOff: true };
    wards.set(ward, w);
    return [w];
  });
}

/** What the ward-by-elections job keeps in `pipeline_state`. */
export interface WardByElectionsState {
  readAt: string;
  /** Past days not yet read. */
  left?: number;
  /** The newest of them: every day after it is held. Absent where none is left, and in a state stored before 25 December 2026. */
  newestUnread?: string;
  /** When the source refused us, whichever job was asking. Neither asks again by itself after that. */
  refusedAt?: string;
  /**
   * By polling day: how many by-elections were listed, and those with a result. `council` is our id. The results include
   * votes put off to the day, where any were listed: `putOff` says how many, and is absent on a day read without looking.
   */
  days: Record<string, { listed: number; results: (WardResult & { council: string })[]; putOff?: number }>;
}

/** By-elections still to come, soonest first: what the ward-by-elections job keeps in `pipeline_state` under "coming-by-elections". */
export interface ComingByElections {
  readAt: string;
  /** `council` is our id, and `ward` the ward's id in the ballot's ("idle-thackley"). */
  list: { council: string; ward: string; date: string }[];
}

/** What is held, with a refusal added. */
export const withRefusal = (held: WardByElectionsState | null | undefined, at: string): WardByElectionsState => ({ readAt: at, days: {}, ...held, refusedAt: at });

/**
 * Each ward's ordinary results before the coming election, newest first, for
 * the councils asked for. A council that elects by thirds has several, and
 * the first is the ward's own last vote.
 */
export function resultsByWard(days: Map<string, Map<string, WardResult>>[], councils: Set<string>): Map<string, Map<string, WardResult[]>> {
  const out = new Map<string, Map<string, WardResult[]>>();
  for (const day of days) {
    for (const [council, wards] of day) {
      if (!councils.has(council)) continue;
      let held = out.get(council);
      if (!held) out.set(council, (held = new Map()));
      for (const [ward, w] of wards) if (!w.winnersMissing) held.set(ward, [...(held.get(ward) ?? []), w]);
    }
  }
  for (const wards of out.values()) for (const list of wards.values()) list.sort((a, b) => b.date.localeCompare(a.date));
  return out;
}

const plainName = (s: string) => s.normalize("NFD").replace(/[^a-z]/gi, "").toLowerCase();

/**
 * A Scottish ward's result with its first-preference votes put in, from the wards by candidate id. Only when both
 * sources name the same candidates, by id or (Democracy Club sometimes merges two records of one person) by the same
 * name; otherwise the result is returned as it was, without votes.
 */
export function withScottishVotes(w: WardResult, byCandidate: Map<string, ScottishWardVotes>): WardResult {
  const votes = w.candidates.map((c) => byCandidate.get(c.id ?? "")).find((v) => v);
  if (!votes || votes.candidates.length !== w.candidates.length) return w;
  const found = w.candidates.map((c) => votes.candidates.find((v) => v.id === c.id) ?? votes.candidates.find((v) => plainName(v.name) === plainName(c.name)));
  if (found.some((v) => !v) || new Set(found).size !== found.length) return w;
  const candidates = w.candidates.map((c, i) => ({ ...c, votes: found[i]!.first })).sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
  const partyOf = (id: string) => w.candidates[found.findIndex((v) => v!.id === id)].party;
  const s = votes.decidingStage;
  const decidingStage = s && { stage: s.stage, lastElected: s.lastElected, notElected: s.notElected, lastElectedParty: partyOf(s.lastElectedId), notElectedParty: partyOf(s.notElectedId) };
  return { ...w, candidates, electorate: w.electorate ?? votes.electorate, votesFrom: "indylive", ...(decidingStage ? { decidingStage } : {}) };
}
