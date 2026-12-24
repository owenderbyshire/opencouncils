import type { CouncilKind, Nation } from "../../data/curated/councils";
import type { CensusAreasState } from "../../pipeline/jobs/census-areas";

/** Census day in each nation whose census is read. */
export const CENSUS_DAYS: Partial<Record<Nation, string>> = { England: "2021-03-21", Wales: "2021-03-21", Scotland: "2022-03-20" };

export interface CouncilCensus {
  council: string;
  councilName: string;
  nation: string;
  /** The council's official code as it is now, which for Sheffield and Barnsley is newer than the register's. */
  gss: string;
  censusDay: string;
  /** Shares in per cent, under the same keys as /api/v1/wards. */
  census: Record<string, number>;
  /** The same shares for the whole of England, Wales or Scotland. */
  nationCensus: Record<string, number>;
}

interface Council {
  id: string;
  name: string;
  short: string;
  nation: Nation;
  kind: CouncilKind;
  gss: string | null;
}

const plain = (name: string) => name.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");

/**
 * What the census says about each council's area. A council whose code in the list is newer than the one in our register
 * (Sheffield's and Barnsley's changed when the boundary between them moved) is matched by its name among councils of the
 * same type. County councils are left out, because the list goes by district, and so is Northern Ireland.
 */
export function councilCensus(councils: readonly Council[], held: Pick<CensusAreasState, "councils" | "nations">): CouncilCensus[] {
  const nations = new Map(Object.values(held.nations).map((n) => [n.name, n.figures]));
  return councils.flatMap((c) => {
    const [day, whole] = [CENSUS_DAYS[c.nation], nations.get(c.nation)];
    if (!c.gss || c.kind === "county" || !day || !whole) return [];
    const type = c.gss.slice(0, 3);
    const code = held.councils[c.gss] ? c.gss : Object.keys(held.councils).find((k) => k.startsWith(type) && plain(held.councils[k].name) === plain(c.short));
    return code ? [{ council: c.id, councilName: c.name, nation: c.nation, gss: code, censusDay: day, census: held.councils[code].figures, nationCensus: whole }] : [];
  });
}
