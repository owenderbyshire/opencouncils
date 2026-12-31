import { ALSO_VOTING } from "@data/curated/also-voting";
import type { ElectionDayState } from "../../pipeline/jobs/election-day";
import type { ComingByElections } from "../../pipeline/sources/dc-results";
import type { CouncilElection } from "../../pipeline/sources/every-election";

/** What the site says of a council's vote on the next election day. */
export interface CouncilVoting extends Pick<CouncilElection, "wards" | "system" | "ballots"> {
  /** Not on Democracy Club's list yet: here because of what data/curated/also-voting.ts says. */
  added?: true;
}

export interface ElectionDay extends Omit<ElectionDayState, "councils"> {
  /** By council id. */
  councils: Record<string, CouncilVoting>;
  /** By-elections still to come when the list was last read, soonest first, on whatever day. */
  byElections?: ComingByElections["list"];
}

/** Democracy Club's list with the councils it doesn't have yet. */
export function withAlsoVoting(day: ElectionDayState): ElectionDay {
  const councils: ElectionDay["councils"] = { ...day.councils };
  for (const [id, { date, system }] of Object.entries(ALSO_VOTING)) if (date === day.date) councils[id] ??= { wards: 0, system, added: true };
  return { ...day, councils };
}
