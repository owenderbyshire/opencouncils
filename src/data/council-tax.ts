import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { CouncilTaxState } from "../../pipeline/jobs/council-tax";
import { leftOut, one, sql } from "./db";

async function state(): Promise<CouncilTaxState | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const r = await one<{ value: CouncilTaxState }>(sql`select value from pipeline_state where key = 'council-tax'`).catch(leftOut(null));
  return r?.value ?? null;
}

export type CouncilTax =
  | {
      measure: "band-d";
      nation: "England" | "Wales";
      year: string;
      page: string;
      /** The whole Band D bill in the council's area: null for a county, which sends no bills. */
      area: number | null;
      /** The part of a Band D bill the council sets itself, and its rise on the year before in per cent. */
      own: number | null;
      ownChange: number | null;
      /** The rise of the whole bill on the year before in per cent: Wales, whose table gives no rise for the council's part alone. */
      areaChange: number | null;
      /** The nation's published average area bill. */
      average: number | null;
      /** The same figure for every council of the kind: every billing area's bill, or every county's own part. */
      among: number[];
    }
  | {
      measure: "rates";
      year: string | null;
      page: string;
      /** Pounds for each pound of a home's capital value. */
      district: number;
      regional: number;
      /** Every council's district rate. */
      among: number[];
    };

/** What households pay this council this year (pipeline/jobs/council-tax.ts): null when nothing is held for it. */
export async function councilTax(councilId: string): Promise<CouncilTax | null> {
  const s = await state();
  const e = s?.england?.councils[councilId];
  if (s?.england && e) {
    const all = Object.values(s.england.councils);
    const among = e.area !== null ? all.flatMap((c) => (c.area === null ? [] : [c.area])) : all.flatMap((c) => (c.area === null && c.own !== null ? [c.own] : []));
    return { measure: "band-d", nation: "England", areaChange: null, year: s.england.year, page: s.england.page, area: e.area, own: e.own, ownChange: e.ownChange, average: e.area !== null ? s.england.average : null, among };
  }
  const w = s?.wales?.councils[councilId];
  if (s?.wales && w) return { measure: "band-d", nation: "Wales", year: s.wales.year, page: s.wales.page, area: w.area, own: w.own, ownChange: null, areaChange: w.areaChange, average: s.wales.average, among: Object.values(s.wales.councils).map((c) => c.area) };
  const n = s?.ni?.councils[councilId];
  if (s?.ni && n) return { measure: "rates", year: s.ni.year, page: s.ni.page, district: n.district, regional: n.regional, among: Object.values(s.ni.councils).map((c) => c.district) };
  return null;
}

/**
 * The whole Band D bill by council, for the Compare page: only councils that send the bills (England's billing
 * areas and Wales's councils). A nation whose table is for an earlier year than the latest held is left out, so two
 * years are never set side by side. Northern Ireland's rates are a different measure and are never among them.
 */
export async function bandDBills(): Promise<{ year: string | null; bills: Record<string, number> }> {
  const s = await state();
  const held = [s?.england, s?.wales].flatMap((n) => (n ? [n] : []));
  const year = held.map((n) => n.year).sort().at(-1) ?? null;
  const bills: Record<string, number> = {};
  for (const n of held) if (n.year === year) for (const [id, c] of Object.entries(n.councils)) if (c.area !== null) bills[id] = c.area;
  return { year, bills };
}
