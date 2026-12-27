/**
 * Every council by-election held, across the UK: who won, party by party, beside the ward's last ordinary result where
 * that is held. Candidates' names are not given. Pure, so it can be tested; the pipeline and the website both use it.
 */
import type { CouncilWardResults } from "../../pipeline/jobs/ward-results";
import type { WardByElectionsState, WardResult } from "../../pipeline/sources/dc-results";
import { pastResults, type EarlierResult, type PartyVotes, type PastResult } from "./past-results";
import type { TurnoutWithheld } from "./turnout";
import { heldApart } from "./ward-by-elections";

/** The day after the first ordinary results held (pipeline/sources/dc-results.ts). By-elections are read from here on. */
export const BY_ELECTIONS_FROM = "2022-05-06";

export interface ByElection {
  date: string;
  council: string;
  councilName: string | null;
  nation: string | null;
  ward: string;
  name: string;
  /** Seats filled: nearly always one. */
  seats: number;
  /** No more people stood than there were seats, so nobody voted. */
  uncontested: boolean;
  /** Null where the source gives none, or gives one that the votes show to be wrong: `turnoutWithheld` says why (src/lib/turnout.ts). */
  turnout: number | null;
  turnoutWithheld: TurnoutWithheld | null;
  /** How the ward votes: "stv" (voters rank the candidates) in Scotland and Northern Ireland, where votes are first preferences and are often not published by the source. */
  voting: "stv" | "most-votes";
  /** Party by party, most votes first. Independents are added together. */
  parties: PartyVotes[];
  resultSource: string | null;
  /** True where the ward votes on the next ordinary election day under the same id, so that /api/v1/wards has a row for it. */
  votesNext: boolean;
  /** True where the map the council votes on next began after this by-election. */
  boundariesChanged: boolean;
  /** The ward's last ordinary result before it, on the same boundaries. Null where it is taken down (./held-back) or not held: only councils voting on the next election day have theirs kept, for the wards on their next map. */
  before: Omit<EarlierResult, "byElection"> | null;
}

/** What is held of the coming election for one council, as far as this list needs it. */
export type CouncilHeld = Pick<CouncilWardResults, "wards" | "newWards" | "earlier" | "boundaries">;

const listed = ({ source, turnoutWithheld, uncontested, ...r }: PastResult): Omit<EarlierResult, "byElection"> => ({ ...r, turnoutWithheld: turnoutWithheld ?? null, uncontested: !!uncontested, resultSource: source });

/** The newest ordinary result before a day, unless the ward's map changed in between. `start` is when the coming election's map began. */
function resultBefore(date: string, ward: string, c: CouncilHeld): ByElection["before"] {
  const last = c.wards.filter((w) => w.ward === ward);
  const start = c.boundaries?.start ?? null;
  const [r] = [...pastResults(last), ...(c.earlier?.[ward] ?? [])].filter((x) => x.date < date).sort((a, b) => b.date.localeCompare(a.date));
  return r && (!start || r.date >= start === (date >= start)) ? listed(r) : null;
}

/** Every by-election held, newest first. `councils` has the councils voting on the next election day, and `register` every council's name and nation. */
export function byElectionList(state: WardByElectionsState | null, councils: Map<string, CouncilHeld>, register: Map<string, { name: string; nation: string }>): ByElection[] {
  const by = new Map<string, WardResult[]>();
  for (const day of Object.values(state?.days ?? {}))
    for (const w of day.results) {
      const key = `${w.council}/${w.ward}`;
      by.set(key, [...(by.get(key) ?? []), w]);
    }
  const out: ByElection[] = [];
  for (const [key, contests] of by) {
    const council = key.split("/")[0];
    const c = councils.get(council);
    const entry = register.get(council);
    const ward = contests[0].ward;
    const start = c?.boundaries?.start ?? null;
    const ordinary = [...(c?.wards ?? []).filter((w) => w.ward === ward), ...(c?.earlier?.[ward] ?? [])].map((r) => r.date);
    // A vote put off from an election day is that day's own. Where the council's ordinary results are not held, it can't be told from one for a seat left empty, so it is left out.
    for (const w of heldApart(contests, ordinary)) {
      const [r] = pastResults([w]);
      if (!r) continue;
      const { source, turnoutWithheld, uncontested, ...rest } = r;
      out.push({
        ...rest,
        uncontested: !!uncontested,
        turnoutWithheld: turnoutWithheld ?? null,
        council,
        councilName: entry?.name ?? null,
        nation: entry?.nation ?? null,
        ward,
        name: w.name,
        voting: entry?.nation === "Scotland" || entry?.nation === "Northern Ireland" ? "stv" : "most-votes",
        resultSource: source,
        votesNext: !!c && (c.wards.some((x) => x.ward === ward) || c.newWards.includes(ward)),
        boundariesChanged: !!start && start > w.date,
        before: c ? resultBefore(w.date, ward, c) : null,
      });
    }
  }
  const named = (b: ByElection) => `${b.councilName ?? b.council} ${b.name}`;
  return out.sort((a, b) => b.date.localeCompare(a.date) || named(a).localeCompare(named(b)));
}

export interface ByElectionCoverage {
  /** Every by-election with a result from this day on is in the list. Older ones may be missing. */
  completeFrom: string | null;
  /** When the source was last read. */
  readAt: string | null;
  /** The days read that had by-elections with no result at the source, newest first, and how many. */
  noResultYet: { date: string; byElections: number }[];
}

/** How far back the list has every by-election: some polling days are read each night, the newest first. */
export function byElectionCoverage(state: WardByElectionsState | null): ByElectionCoverage {
  if (!state) return { completeFrom: null, readAt: null, noResultYet: [] };
  const { left, newestUnread, days, readAt } = state;
  const read = Object.keys(days).sort();
  // Until 25 December 2026 the newest day left was not kept. Days that a vote was put off to were read first, out of turn, and the rest newest first, so nothing is missing after the oldest of the rest.
  const from = left === 0 ? BY_ELECTIONS_FROM : newestUnread ? read.find((d) => d > newestUnread) : read.find((d) => !days[d].putOff);
  const noResult = read.map((date) => ({ date, byElections: days[date].listed - days[date].results.filter((w) => !w.putOff).length }));
  return { completeFrom: from ?? null, readAt, noResultYet: noResult.filter((d) => d.byElections > 0).reverse() };
}
