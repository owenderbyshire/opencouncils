import { sql, type SQL } from "drizzle-orm";
import { COMMITTEE_COUNCILS } from "@data/curated/committee-councils";
import type { CommitteeKind } from "@/db/schema";
import { pickCabinet, type CabinetCandidate } from "./cabinet";
import { isNotAMeeting } from "./not-meetings";
import type { OwnName } from "./own-name";

/**
 * Which of a council's committees take its main decisions. Most councils have a Cabinet, and its meetings and full
 * Council's are the ones readers follow. A council run by committees has none: there, its policy committees (housing,
 * transport, "policy and resources") do that work. ModernGov files those with every other small committee, so they are
 * told apart by name, or by the council's own pattern where its names don't show it (data/curated/committee-councils.ts).
 */

/** Words in the names of committees that take no main decisions: part of another committee, for staff or appeals, for one area, or shared with others. */
const MINOR = [
  "sub(?:committees?)?",
  "panels?",
  "groups?",
  "part(?:y|ies)",
  "forums?",
  "boards?",
  "partnerships?",
  "consultative",
  "consultation",
  "liaison",
  "advisory",
  "joint",
  "shadow",
  "area",
  "local committees?",
  "neighbourhood committees?",
  "appeals?",
  "staff(?:ing)?",
  "personnel",
  "human resources",
  "employees?",
  "recruitment",
  "negotiating",
  "disciplinary",
  "investigating",
  "grievances?",
  "remuneration",
  "officers?",
  "charit(?:y|ies|able)",
  "trusts?",
  "trustees?",
  "bequest",
  "aldermen",
  "shareholders?",
  "shareholdings?",
  "emergency (?:committee|powers|planning)",
  "urgen(?:t|cy)",
  "ad hoc",
  "selection",
  "admissions?",
  "crime and disorder",
  "police",
  "constitution",
  "procedures?",
  "oversight",
  "general purposes",
  "rights of way",
  "parish(?:es)?",
  "honours",
  "petitions?",
  "complaints?",
];
const WORDS = `(?:${MINOR.join("|")})`;
const MINOR_NAME = new RegExp(`\\b${WORDS}\\b|^(?:the )?employment\\b`, "i");
const COMMITTEE_NAME = /\bcommittee\b/i;

/** Whether the council is run by committees, with no Cabinet. */
export const runByCommittees = (councilId: string): boolean => councilId in COMMITTEE_COUNCILS;

/** Whether a committee of a council run by committees is one that takes its main decisions. */
export function isPolicyCommittee(councilId: string, kind: string, nameEn: string): boolean {
  if (!runByCommittees(councilId)) return false;
  const { main } = COMMITTEE_COUNCILS[councilId];
  if (main) return new RegExp(main, "i").test(nameEn);
  return kind === "other" && COMMITTEE_NAME.test(nameEn) && !MINOR_NAME.test(nameEn);
}

/** The council's Cabinet among its committees, or null. At a council run by committees, a main one with a Cabinet's name is not it: Malvern Hills' "Executive Committee", North Warwickshire's "Executive Board". */
export function cabinetOf<T extends CabinetCandidate>(council: OwnName & { id: string }, candidates: T[]): T | null {
  return pickCabinet(candidates.filter((c) => !isPolicyCommittee(council.id, "cabinet", c.nameEn)), council);
}

/** The same rule for a query over a committee row, by the name the query gives it. */
export function policyCommittee(row: SQL): SQL {
  const ids = Object.keys(COMMITTEE_COUNCILS);
  const own = ids.filter((id) => COMMITTEE_COUNCILS[id].main);
  const rest = ids.filter((id) => !COMMITTEE_COUNCILS[id].main);
  return sql`(case ${sql.join(own.map((id) => sql`when ${row}.council_id = ${id} then ${row}.name_en ~* ${COMMITTEE_COUNCILS[id].main}`), sql` `)}
    when ${row}.council_id in (${sql.join(rest.map((id) => sql`${id}`), sql`, `)})
      then ${row}.kind = 'other' and ${row}.name_en ~* '\\ycommittee\\y' and ${row}.name_en !~* ${`\\y${WORDS}\\y|^(?:the )?employment\\y`}
    else false end)`;
}

/** The meetings most readers follow, in a query over a committee row: full Council, the Cabinet or the policy committees, scrutiny and planning. */
export const mainMeeting = (row: SQL): SQL => sql`(${row}.kind in ('council', 'cabinet', 'scrutiny', 'planning') or ${policyCommittee(row)})`;

/** Where the main decisions are taken: full Council, and the Cabinet or the policy committees. */
export const leadMeeting = (row: SQL): SQL => sql`(${row}.kind in ('council', 'cabinet') or ${policyCommittee(row)})`;

/**
 * The kind a committee is shown under. "policy" is a main committee of a council with no Cabinet; "papers" is what a
 * council files among its meetings that no committee meets for (src/lib/not-meetings.ts). Both are only ever shown: the
 * records and the open data keep the stored kind.
 */
export type ShownKind = CommitteeKind | "policy" | "papers";
export const shownKind = (councilId: string, kind: CommitteeKind, nameEn: string): ShownKind =>
  isNotAMeeting(nameEn) ? "papers" : isPolicyCommittee(councilId, kind, nameEn) ? "policy" : kind;

/**
 * The kinds a council's committees are listed under, in order. A council with no Cabinet has its policy committees
 * there, and what isn't a meeting comes last, where the council has any (`papers`).
 */
export function shownKinds(councilId: string, papers = false): ShownKind[] {
  return ["council", runByCommittees(councilId) ? "policy" : "cabinet", "scrutiny", "planning", "regulatory", "other", ...(papers ? (["papers"] as const) : [])];
}

/** The committee that sets the council's overall plans comes first ("Policy and Resources", "Strategy and Resources"), then the rest by name. */
export function byWeight(a: { nameEn: string }, b: { nameEn: string }): number {
  const first = (n: string) => (/\b(?:policy\s*(?:,|&|and)|strategy|strategic|resources)|^(?:the )?policy committee$/i.test(n) ? 0 : 1);
  return first(a.nameEn) - first(b.nameEn) || a.nameEn.localeCompare(b.nameEn, "en");
}
