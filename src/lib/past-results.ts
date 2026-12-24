/**
 * How a ward and a council voted at earlier elections, party by party. Candidates' names are not kept. Pure, so it can be
 * tested; the pipeline and the website both use it.
 */
import type { WardResult } from "../../pipeline/sources/dc-results";
import { ownTurnout, type TurnoutWithheld } from "./turnout";
import { heldApart } from "./ward-by-elections";

/** One party's part in an earlier result. */
export interface PartyVotes {
  party: string;
  partyId: string;
  /** Candidates it put up, and how many of them won a seat. */
  stood: number;
  elected: number;
  /** All its candidates' votes added up, and its best-placed candidate's alone. Null when a count is not published. */
  votes: number | null;
  topVotes: number | null;
}

/** A ward's result at an earlier election. */
export interface PastResult {
  date: string;
  seats: number;
  turnout: number | null;
  /** Why a published turnout is left out (./turnout.ts). Absent where it is given, or none was published. */
  turnoutWithheld?: TurnoutWithheld;
  /** No more people stood than there were seats, so nobody voted. */
  uncontested?: true;
  /** The council's own result page. */
  source: string | null;
  /** Most votes first. */
  parties: PartyVotes[];
}

function pastResult(w: WardResult): PastResult {
  const by = new Map<string, PartyVotes>();
  for (const c of w.candidates) {
    const p = by.get(c.party) ?? { party: c.party, partyId: c.partyId, stood: 0, elected: 0, votes: 0, topVotes: 0 };
    p.stood += 1;
    if (c.elected) p.elected += 1;
    p.votes = p.votes === null || c.votes === null ? null : p.votes + c.votes;
    p.topVotes = p.topVotes === null || c.votes === null ? null : Math.max(p.topVotes, c.votes);
    by.set(c.party, p);
  }
  const parties = [...by.values()].sort((a, b) => (b.votes ?? -1) - (a.votes ?? -1) || b.elected - a.elected || a.party.localeCompare(b.party));
  const { turnout, turnoutWithheld } = ownTurnout(w);
  return { date: w.date, seats: w.seats, turnout, ...(turnoutWithheld ? { turnoutWithheld } : {}), ...(w.uncontested ? { uncontested: true } : {}), source: w.source, parties };
}

/** The results to keep from a ward's contests: those that say who won, or how many votes every candidate had. Never one that names only some of its winners. */
export const pastResults = (contests: WardResult[]): PastResult[] =>
  contests.filter((w) => !w.winnersMissing && (w.candidates.some((c) => c.elected) || w.candidates.every((c) => c.votes !== null))).map(pastResult);

/** What one council's voters elected on one ordinary election day, across every ward that voted. */
export interface ElectionTotals {
  date: string;
  wards: number;
  /** Seats filled that day. */
  seats: number;
  /** Seats by party, most first. */
  won: [party: string, seats: number][];
}

/** One election day's totals for a council, or null when the source has not named a winner for every seat. */
export function electionTotals(wards: Map<string, WardResult> | undefined): ElectionTotals | null {
  const list = [...(wards?.values() ?? [])];
  if (!list.length) return null;
  const won = new Map<string, number>();
  for (const w of list) {
    const winners = w.candidates.filter((c) => c.elected);
    // Fewer people than seats can stand, which leaves a seat empty until a by-election.
    if (winners.length !== Math.min(w.seats, w.candidates.length)) return null;
    for (const c of winners) won.set(c.party, (won.get(c.party) ?? 0) + 1);
  }
  const by = [...won].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  // A vote put off from the day carries its own, later date.
  const [date] = list.map((w) => w.date).sort();
  return { date, wards: list.length, seats: by.reduce((n, [, v]) => n + v, 0), won: by };
}

const newestFirst = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date);

/** One council's totals from its wards on each election day read, newest first. Days with a winner missing are left out. */
export const councilElections = (days: (Map<string, WardResult> | undefined)[]): ElectionTotals[] =>
  days.map(electionTotals).filter((t): t is ElectionTotals => !!t).sort(newestFirst);

export interface EarlierResult extends Omit<PastResult, "turnoutWithheld" | "uncontested" | "source"> {
  turnoutWithheld: TurnoutWithheld | null;
  /** True for a by-election, held when a seat fell empty between ordinary elections. */
  byElection: boolean;
  uncontested: boolean;
  resultSource: string | null;
}

/**
 * A ward's results before its last ordinary one, newest first. Only those held on the boundaries it votes on next:
 * `start` is when they began, and without it nothing is given, because an older ward by the same name may have been
 * another place. The first list to hold a day is the one used.
 */
export function earlierRows(ordinary: (PastResult[] | undefined)[], byElections: WardResult[] | undefined, lastVoted: string | null, start: string | null): EarlierResult[] {
  if (!lastVoted || !start) return [];
  const byDate = new Map<string, EarlierResult>();
  const add = (list: PastResult[], byElection: boolean) => {
    for (const r of list) {
      if (r.date >= lastVoted || r.date < start || byDate.has(r.date)) continue;
      const parties = r.parties.map(({ party, partyId, stood, elected, votes, topVotes }) => ({ party, partyId, stood, elected, votes, topVotes }));
      byDate.set(r.date, { date: r.date, byElection, seats: r.seats, turnout: r.turnout, turnoutWithheld: r.turnoutWithheld ?? null, uncontested: !!r.uncontested, parties, resultSource: r.source });
    }
  };
  for (const list of ordinary) add(list ?? [], false);
  const voted = [lastVoted, ...ordinary.flatMap((list) => (list ?? []).map((r) => r.date))];
  add(pastResults(heldApart(byElections ?? [], voted)), true);
  return [...byDate.values()].sort(newestFirst);
}

export interface ElectionRow extends Omit<ElectionTotals, "won"> {
  won: { party: string; seats: number }[];
}

/** A council's ordinary election days from every list held, newest first, each once. */
export function electionRows(lists: (ElectionTotals[] | undefined)[]): ElectionRow[] {
  const byDate = new Map<string, ElectionTotals>();
  for (const list of lists) for (const e of list ?? []) if (!byDate.has(e.date)) byDate.set(e.date, e);
  return [...byDate.values()].sort(newestFirst).map(({ date, wards, seats, won }) => ({ date, wards, seats, won: won.map(([party, n]) => ({ party, seats: n })) }));
}
