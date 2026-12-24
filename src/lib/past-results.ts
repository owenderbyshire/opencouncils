/**
 * How a ward and a council voted at earlier elections, party by party. Candidates' names are not kept. Pure, so it can be
 * tested; the pipeline and the website both use it.
 */
import type { WardResult } from "../../pipeline/sources/dc-results";
import { ownTurnout, type TurnoutWithheld } from "./turnout";
import { heldApart } from "./ward-by-elections";

/** The archive leaves "and" and "the" out of some ward ids: "heage-and-ambergate" and "heage-ambergate" are one ward. */
export const wardKey = (id: string) =>
  id
    .split("-")
    .filter((word) => word !== "and" && word !== "the")
    .join("");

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

/** One party's votes in one council on one ordinary election day. */
export interface PartyTotal {
  party: string;
  /** Wards it stood in, of those counted. */
  wards: number;
  /** All its candidates' votes, and those of its best-placed candidate in each ward alone. */
  votes: number;
  topVotes: number;
}

/** What one council's voters elected on one ordinary election day, across every ward that voted. */
export interface ElectionTotals {
  date: string;
  wards: number;
  /** Seats filled that day. */
  seats: number;
  /** Seats by party, most first. */
  won: [party: string, seats: number][];
  /** The wards that voted, by `wardKey`. Absent in lists stored before 25 December 2026, as the two below are. */
  on?: string[];
  /** Wards where no more people stood than there were seats, so nobody voted. */
  uncontested?: number;
  /** Party by party over the wards where every candidate's votes are held, most votes first. Null where none are. */
  votes?: { wards: number; parties: PartyTotal[] } | null;
}

/**
 * Parties whose candidates also stand for another, smaller one. They count as the first's, by one rule for every party,
 * so that a ward with both kinds takes one of them as its best placed. Parties that stand together as equals, such as
 * Cardiff's "Plaid Cymru, Green Party, Common Ground", keep their joint name.
 */
const STANDS_FOR: [name: RegExp, party: string][] = [
  [/^labour and co-operative\b/i, "Labour Party"],
  [/^reform uk and \w|\w and reform uk$/i, "Reform UK"],
  [/^workers party - oldham group$/i, "Workers Party of Britain"],
];
const votedAs = (party: string) => STANDS_FOR.find(([name]) => name.test(party))?.[1] ?? party;

function partyTotals(list: WardResult[]): NonNullable<ElectionTotals["votes"]> | null {
  const counted = list.filter((w) => w.candidates.length && w.candidates.every((c) => c.votes !== null));
  const by = new Map<string, PartyTotal>();
  for (const w of counted) {
    for (const party of new Set(w.candidates.map((c) => votedAs(c.party)))) {
      const own = w.candidates.filter((c) => votedAs(c.party) === party).map((c) => c.votes ?? 0);
      const t = by.get(party) ?? { party, wards: 0, votes: 0, topVotes: 0 };
      by.set(party, { party, wards: t.wards + 1, votes: t.votes + own.reduce((n, v) => n + v, 0), topVotes: t.topVotes + Math.max(...own) });
    }
  }
  if (!counted.length) return null;
  return { wards: counted.length, parties: [...by.values()].sort((a, b) => b.votes - a.votes || a.party.localeCompare(b.party)) };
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
  return { date, wards: list.length, seats: by.reduce((n, [, v]) => n + v, 0), won: by, on: list.map((w) => wardKey(w.ward)).sort(), uncontested: list.filter((w) => w.uncontested).length, votes: partyTotals(list) };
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

/** Years between two days. */
const years = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / (365.25 * 86_400_000);

/**
 * How many wards the council had at each of its elections, given oldest first, so that a vote across all of it can be
 * told from one in part of it: many councils fill a third of their seats at a time, and their smaller wards then sit out
 * some years. No source says so outright. A council that votes every four or five years fills every seat at once. One
 * that votes more often does so only when its map is new, and the seats filled jump. Its map is the same from one such
 * day to the next, so its wards are all those that voted in between. Null where the wards that voted are not held.
 */
export function wardsInAll(days: ElectionTotals[]): (number | null)[] {
  if (days.some((d) => !d.on)) return days.map(() => null);
  const own = days.map((d) => new Set(d.on));
  const seldom = days.map((d, i) => [days[i - 1], days[i + 1]].some((o) => o && years(d.date, o.date) >= 3.5));
  const usual = days.filter((_, i) => !seldom[i]).map((d) => d.seats).sort((a, b) => a - b);
  const everySeat = days.map((d, i) => seldom[i] || d.seats >= 1.7 * usual[usual.length >> 1]);
  return days.map((_, i) => {
    if (everySeat[i]) return own[i].size;
    let from = i;
    let to = i;
    while (from > 0 && !everySeat[from - 1]) from -= 1;
    while (to < days.length - 1 && !everySeat[to + 1]) to += 1;
    const all = new Set(own.slice(from, to + 1).flatMap((s) => [...s]));
    // The day the map began has every ward on it. The day the next one began counts only where it kept all of these.
    const before = own[from - 1];
    const after = own[to + 1];
    const kept = (next: Set<string>) => [...all].filter((k) => next.has(k)).length / all.size;
    const more = [...(before && kept(before) >= 0.9 ? before : []), ...(after && kept(after) === 1 ? after : [])];
    return new Set([...all, ...more]).size;
  });
}

export interface ElectionRow {
  date: string;
  wards: number;
  /** Wards the council had then, worked out from those that voted at the elections around it. More than `wards` where some had no election that day. */
  wardsInAll: number | null;
  /** Wards where nobody stood against the winners, so there was no vote. Null where not known. */
  uncontested: number | null;
  seats: number;
  won: { party: string; seats: number }[];
  /**
   * The votes, party by party, in the wards where every candidate's are held; `wards` says how many those are. One who
   * stood for a party and a smaller one together counts as the first's. Null where none are held, or not known yet.
   */
  votes: { wards: number; parties: PartyTotal[] } | null;
}

/** A council's ordinary election days from every list held, newest first, each once. */
export function electionRows(lists: (ElectionTotals[] | undefined)[]): ElectionRow[] {
  const byDate = new Map<string, ElectionTotals>();
  for (const list of lists) for (const e of list ?? []) if (!byDate.has(e.date)) byDate.set(e.date, e);
  const days = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  const inAll = wardsInAll(days);
  return days
    .map(({ date, wards, uncontested, seats, won, votes }, i): ElectionRow => ({ date, wards, wardsInAll: inAll[i], uncontested: uncontested ?? null, seats, won: won.map(([party, n]) => ({ party, seats: n })), votes: votes ?? null }))
    .reverse();
}
