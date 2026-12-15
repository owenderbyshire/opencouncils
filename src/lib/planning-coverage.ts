import { coveredRegister } from "@data/curated/planning-coverage";
import { planningAuthority } from "@data/curated/planning-authorities";
import type { Locale } from "@/i18n/config";
import { councilConfig, councilName, liveCouncil } from "@/lib/councils";

export type PlanningNation = "wales" | "england";

export interface AuthorityInfo {
  id: string;
  name: string;
  nation: PlanningNation;
  /** Its list of applications here. */
  path: string;
  /** The authority's own public register. */
  register: string | null;
}

/** A planning authority's name, nation, page and register, whether it is one of Wales's 25 or a council read directly. */
export function authorityInfo(locale: Locale, id: string): AuthorityInfo | null {
  const covered = coveredRegister(id);
  if (covered) {
    const c = councilConfig(id);
    if (!c) return null;
    return { id, name: councilName(locale, c), nation: covered.nation, path: liveCouncil(id) ? `/${id}/planning` : `/planning/${id}`, register: covered.register };
  }
  const a = planningAuthority(id);
  if (!a) return null;
  return {
    id,
    name: locale === "cy" ? a.nameCy : a.nameEn,
    nation: "wales",
    path: a.councilId && liveCouncil(a.councilId) ? `/${a.councilId}/planning` : `/planning/${id}`,
    register: a.portal,
  };
}
