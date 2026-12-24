import { CURRENT_COUNCILS, REGISTER, SHADOW_COUNCILS, registerEntry, type CouncilKind, type Nation, type RegisterEntry } from "@data/curated/councils";
import { liveCouncil } from "./councils";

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

/** What councils of a kind do. Northern Ireland's districts do less than England's, so a list with both gives both. */
export function kindLines(t: { kindExplain: Record<CouncilKind, string>; districtNI: string }, kind: CouncilKind, nation?: Nation): string {
  if (kind !== "district") return t.kindExplain[kind];
  if (nation) return nation === "Northern Ireland" ? t.districtNI : t.kindExplain.district;
  return `${t.kindExplain.district} ${t.districtNI}`;
}
