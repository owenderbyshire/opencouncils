/**
 * Councils that vote on the next election day and aren't on Democracy Club's list yet, which is where the site gets its
 * list of those voting (pipeline/jobs/election-day.ts). Each was checked by hand on the pages named. What their list says
 * of a council comes first, so an entry here goes out of use by itself once the council is on it.
 *
 * On 29 December 2026 all of England was compared with the Government's timetable: York was the only council missing.
 * Surrey's 11 districts are on the timetable and end before the day, and Swindon has elected every seat at once since 2026.
 */
export interface AlsoVoting {
  /** The day it votes. */
  date: string;
  /** First past the post, or the single transferable vote. */
  system: "fptp" | "stv";
  /** The pages that say so. */
  sources: string[];
  /** The day they were read. */
  checked: string;
}

/** The Government's timetable of council elections in England. */
export const ELECTION_TIMETABLE = "https://www.gov.uk/government/publications/election-timetable-in-england/election-timetable-in-england";

export const ALSO_VOTING: Record<string, AlsoVoting> = {
  // It elects every seat, on new wards whose order went before Parliament on 4 December 2026.
  york: { date: "2027-05-06", system: "fptp", sources: [ELECTION_TIMETABLE, "https://www.lgbce.org.uk/all-reviews/york"], checked: "2026-12-29" },
};
