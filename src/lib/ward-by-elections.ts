import type { WardByElectionsState, WardResult } from "../../pipeline/sources/dc-results";
import { ownTurnout, type TurnoutWithheld } from "./turnout";

export interface WardByElection {
  date: string;
  seats: number;
  turnout: number | null;
  /** Why a published turnout is left out (src/lib/turnout.ts). Null where it is given, or none was published. */
  turnoutWithheld: TurnoutWithheld | null;
  /** True when it was held on boundaries that have since changed. */
  boundariesChanged: boolean;
  elected: string[];
  candidates: { name: string; party: string; partyId: string; votes: number | null; elected: boolean }[];
  resultSource: string | null;
}

/** A vote put off from an election day is held within weeks of it: 56 days was the longest of the 30 found from 2007 to 2024. */
const PUT_OFF_DAYS = 70;

/** True for a day in the weeks after an election day, when votes put off from it are held. */
export const soonAfter = (date: string, electionDay: string) => date > electionDay && Date.parse(date) - Date.parse(electionDay) <= PUT_OFF_DAYS * 86_400_000;

/**
 * The contests held apart from the ward's ordinary elections. One put off from an election day is that day's own vote, so
 * it counts here only where the ward elected someone on the day too, and voted again for a seat left empty.
 */
export const heldApart = (contests: WardResult[], ordinaryDays: string[]) => contests.filter((w) => !w.putOff || ordinaryDays.some((d) => soonAfter(w.date, d)));

/** Every by-election held, and every vote put off, by "<council>/<ward>". */
export function byElectionsByWard(state: WardByElectionsState | null): Map<string, WardResult[]> {
  const out = new Map<string, WardResult[]>();
  for (const day of Object.values(state?.days ?? {})) for (const w of day.results) out.set(`${w.council}/${w.ward}`, [...(out.get(`${w.council}/${w.ward}`) ?? []), w]);
  return out;
}

/** A ward's by-elections after its last ordinary result, newest first. `start` is when the coming election's boundaries began. */
export function byElectionRows(held: WardResult[] | undefined, lastVoted: string | null, start: string | null): WardByElection[] {
  return heldApart(held ?? [], lastVoted ? [lastVoted] : [])
    .filter((w) => !lastVoted || w.date > lastVoted)
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((w) => ({
      date: w.date,
      seats: w.seats,
      ...ownTurnout(w),
      boundariesChanged: !!start && start > w.date,
      elected: w.candidates.filter((c) => c.elected).map((c) => c.party),
      candidates: w.candidates.map(({ name, party, partyId, votes, elected }) => ({ name, party, partyId, votes, elected })),
      resultSource: w.source,
    }));
}
