import { sql, type SQL } from "drizzle-orm";
import { isRoutineItem, tidyTitle } from "@/lib/agenda";

/**
 * Which entries in a council's list of meetings aren't meetings. The systems councils use file everything under a
 * "committee" and a date, so the constitution, notices of decisions to come, weekly lists of planning applications and
 * decisions made by one councillor or a member of staff stand among the meetings: about one entry in twenty across the
 * UK in 2026, and more than half of Dover's. Only the name tells them apart. These rules were read against all 3,420
 * names with an entry in the record on 25 December 2026. What does meet stays a meeting: a Cabinet member's "Decision
 * Day" or "Decision Session", which the public can go to, and a working group on the constitution.
 *
 * The same words are used here and in queries, so they keep to what both kinds of pattern understand.
 */

/** A decision, where the name says nothing of people meeting to make it. */
const DECISION = "decisions?\\b(?![ -](?:(?:making|taking) )?(?:day|session|meeting|briefing))";

/** One councillor or member of staff, or those who hold such a post. */
const ONE_PERSON =
  "(?:(?:portfolio|cabinet|executive|lead|board) (?:holder|leader|member)s?|leader|mayor|members?|officers?|executive)(?:['’]s?)?";

/** The start of a name that mentions no body or gathering, so that "Constitution Working Group" isn't taken for the constitution. */
const NOBODY_MEETS = "^(?!.*\\b(?:committee|panel|(?:sub)?group|party|forum|board|commission|session|meeting|workshop|seminar)\\b).*";

const NOT_MEETINGS = [
  // Decisions made by one person: "Officer Decisions", "Individual Cabinet Member Decisions", "Key Delegated Decisions".
  `^(?!.*\\bpanel\\b).*\\b${ONE_PERSON}(?: (?:delegated|key|executive|individual|urgent|single))* ${DECISION}`,
  `\\b(?:individual|single|delegated|key)(?: (?:cabinet|executive|member|key|officer))* ${DECISION}`,
  "\\bdelegated powers\\b",
  "\\bschemes? of delegation\\b",
  "\\burgen(?:t|cy) (?:officer )?(?:decisions?|action|procedure)\\b(?! (?:sub-?)?committee)",
  "\\bdecisions? (?:of|by|taken|made)\\b",
  "\\bhow decisions are made\\b",
  "\\bdecision notices?\\b",
  // Lists, and questions answered in writing.
  "\\blists?\\b(?! committee)",
  // Bristol's "Member Forum - Questions & Statements from Councillors" is held in the council chamber before Full Council.
  "^(?!.*\\bforum\\b).*\\bquestions (?:at any time|(?:and|&) (?:responses|answers|statements))\\b",
  "\\bpublication of reports\\b",
  "\\bsigned minutes\\b",
  "\\bnot a meeting\\b",
  // Documents: the constitution, handbooks, notices.
  `${NOBODY_MEETS}\\b(?:constitution|standing orders|handbook|booklet|guides?|guidance|bulletin|newsletter|digest|notices?|register of|forward (?:work )?plan|programme of meetings|packs?|allowances? scheme|election results?|(?:minutes?|motions) (?:books?|volumes?)|urgency)\\b`,
  // Days a council holds in its diary.
  "^reserved\\b",
].join("|");

/** Entries a council or its supplier made to try the system out: "zzTestCommittee (please do not delete)". */
const TEST = "^(?:zz|(?:z )?test(?:ing)?\\b(?! valley))";

const NOT_A_MEETING = new RegExp(`${NOT_MEETINGS}|${TEST}`, "i");
const TEST_ENTRY = new RegExp(TEST, "i");

/** Whether what a council files under this name isn't a meeting. */
export const isNotAMeeting = (name: string): boolean => NOT_A_MEETING.test(name);

/** Whether it is only the council, or its supplier, trying the system out. Never shown in a list. */
export const isTestEntry = (name: string): boolean => TEST_ENTRY.test(name);

/** The same patterns as Postgres writes them. */
const forPostgres = (pattern: string) => pattern.replaceAll("\\b", "\\y");

/** isNotAMeeting for a query over a committee row, by the name the query gives it. */
export const notAMeeting = (row: SQL): SQL => sql`(${row}.name_en ~* ${forPostgres(`${NOT_MEETINGS}|${TEST}`)})`;

/** isTestEntry for a query over a committee row. */
export const testEntry = (row: SQL): SQL => sql`(${row}.name_en ~* ${forPostgres(TEST)})`;

/** What an entry holds, for a list of them, where the name alone says little: "Decision Notices", thirty times over. */
export interface Holds {
  titles: string[];
  /** How many more there are after those. */
  more: number;
}

/** A name or a title by its words alone, one or many of a thing being the same. */
const plain = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim()
    .replace(/s$/, "");

/** The first titles under it, without the routine ones and without its own name said again. */
export function whatItHolds(name: string, titles: readonly string[], most = 2): Holds {
  const byWords = new Map(titles.filter((x) => !isRoutineItem(x)).map((x) => [plain(tidyTitle(x)), tidyTitle(x)]));
  byWords.delete(plain(name));
  const said = [...byWords.values()];
  // "And 1 more" takes as much room as the one it leaves out.
  const shown = said.length === most + 1 ? said : said.slice(0, most);
  return { titles: shown, more: said.length - shown.length };
}
