import type { WardByElectionsState } from "../../pipeline/jobs/ward-by-elections";
import type { WardResult } from "../../pipeline/sources/dc-results";

export interface WardByElection {
  date: string;
  seats: number;
  turnout: number | null;
  /** True when it was held on boundaries that have since changed. */
  boundariesChanged: boolean;
  elected: string[];
  candidates: { name: string; party: string; partyId: string; votes: number | null; elected: boolean }[];
  resultSource: string | null;
}

/** Every by-election held, by "<council>/<ward>". */
export function byElectionsByWard(state: WardByElectionsState | null): Map<string, WardResult[]> {
  const out = new Map<string, WardResult[]>();
  for (const day of Object.values(state?.days ?? {})) for (const w of day.results) out.set(`${w.council}/${w.ward}`, [...(out.get(`${w.council}/${w.ward}`) ?? []), w]);
  return out;
}

/** A ward's by-elections after its last ordinary result, newest first. `start` is when the coming election's boundaries began. */
export function byElectionRows(held: WardResult[] | undefined, lastVoted: string | null, start: string | null): WardByElection[] {
  return (held ?? [])
    .filter((w) => !lastVoted || w.date > lastVoted)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((w) => ({
      date: w.date,
      seats: w.seats,
      turnout: w.turnout,
      boundariesChanged: !!start && start > w.date,
      elected: w.candidates.filter((c) => c.elected).map((c) => c.party),
      candidates: w.candidates.map(({ name, party, partyId, votes, elected }) => ({ name, party, partyId, votes, elected })),
      resultSource: w.source,
    }));
}
