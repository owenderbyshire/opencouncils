import { CURRENT_COUNCILS, REGISTER, SHADOW_COUNCILS, platformOf, registerEntry, type CouncilKind, type Nation, type RegisterEntry } from "@data/curated/councils";
import combined from "@data/curated/combined-authorities.json";
import { CLOSED_WEBSITES, RECORDS_SITES } from "@data/curated/records-sites";
import { liveCouncil } from "./councils";
import { REORG_AREAS } from "./reorganisation";

export { CURRENT_COUNCILS, REGISTER, SHADOW_COUNCILS, registerEntry, type CouncilKind, type Nation, type RegisterEntry };

export const NATIONS: Nation[] = ["England", "Scotland", "Wales", "Northern Ireland"];
export const NATION_SLUGS: Record<string, Nation> = { england: "England", scotland: "Scotland", wales: "Wales", "northern-ireland": "Northern Ireland" };
export const nationSlug = (n: Nation) => n.toLowerCase().replace(/ /g, "-");

/** Kinds in the order lists show them. */
export const KINDS: CouncilKind[] = ["unitary", "county", "district", "metropolitan", "london-borough", "city-corporation"];

/** Where a council's page is: its full pages once live, otherwise its register page. */
export function councilPath(id: string): string {
  return liveCouncil(id) ? `/${id}` : `/councils/${id}`;
}

export function councilsIn(nation?: Nation, kind?: CouncilKind): RegisterEntry[] {
  return CURRENT_COUNCILS.filter((c) => (!nation || c.nation === nation) && (!kind || c.kind === kind));
}

const COMBINED = new Map(combined.authorities.flatMap((a) => a.councils.map((id) => [id, a.name] as const)));

/** The combined authority a council is part of today, by name. */
export const combinedAuthorityOf = (id: string): string | null => COMBINED.get(id) ?? null;

/** Where a council stands: here today, still to take over, or gone. */
export type Standing = { is: "current" } | { is: "coming"; from: string; elected: string | null } | { is: "gone"; on: string; to: RegisterEntry[] };

/**
 * A council's standing today. For one that has gone, the day its work passed to others: the register gives either that day
 * or the day before it. Northern Ireland's old councils have no successor in the register, since 11 took over from 26.
 */
export function standingOf(c: RegisterEntry): Standing {
  if (c.current) return { is: "current" };
  if (c.shadow && c.startDate) return { is: "coming", from: c.startDate, elected: REORG_AREAS.find((a) => a.new.some((n) => n.id === c.id))?.shadowElection ?? null };
  const end = c.endDate!;
  return { is: "gone", on: end.endsWith("-03-31") ? `${end.slice(0, 4)}-04-01` : end, to: c.replacedBy.map(registerEntry).filter((x) => x !== undefined) };
}

/** Why the records of a council without full pages aren't here, where we know, and the page a reader can find them on. */
export function whyMissing(id: string): { why: "saidNo" | "websiteSaidNo" | "noAnswer" | "ownSystem"; site: string } | null {
  const held = RECORDS_SITES[id];
  if (held) {
    if (held.system === "other") return { why: "ownSystem", site: held.url };
    // One that answers is about to be switched on.
    if (held.answer !== "open") return { why: held.answer === "no-answer" || held.answer === "faulty" ? "noAnswer" : "saidNo", site: held.url };
    return null;
  }
  const website = platformOf(id)?.website;
  return CLOSED_WEBSITES[id] && website ? { why: "websiteSaidNo", site: website } : null;
}

/** What councils of a kind do. Northern Ireland's districts do less than England's, so a list with both gives both. */
export function kindLines(t: { kindExplain: Record<CouncilKind, string>; districtNI: string }, kind: CouncilKind, nation?: Nation): string {
  if (kind !== "district") return t.kindExplain[kind];
  if (nation) return nation === "Northern Ireland" ? t.districtNI : t.kindExplain.district;
  return `${t.kindExplain.district} ${t.districtNI}`;
}
