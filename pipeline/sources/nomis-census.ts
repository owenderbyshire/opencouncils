/**
 * Census 2021 figures for every ward in England and Wales (2022 wards), from
 * the ONS's Nomis service (www.nomisweb.co.uk), under the Open Government
 * Licence. Each figure is a share worked out from Nomis's published counts:
 * the people or households in the categories named, out of the table's
 * total, so nothing is estimated. Shown with the table's name and the census
 * date.
 *
 * Left out on purpose: ethnic group, religion, country of birth and any
 * other table about who people are rather than how they live. These pages
 * are read by campaigners and must never invite targeting by identity.
 *
 * Scotland's census is published separately (Scotland's Census) and is not
 * read yet; Scottish wards have no census figures here.
 */
import { fetchText } from "../lib/http";
import { csvRecords } from "./statswales";

export const NOMIS = "https://www.nomisweb.co.uk";

export interface CensusMeasure {
  key: string;
  /** The census table, as ONS names it. */
  table: string;
  dataset: string;
  /** The table's category dimension, as Nomis names its column ("c2021_tenure_9"). */
  dim: string;
  /** Categories counted. */
  codes: string[];
  /** Count everything but these categories (households deprived in at least one way = all but "not deprived"). */
  others?: boolean;
  /** Only Welsh wards (W05). */
  walesOnly?: boolean;
}

export const CENSUS_MEASURES: readonly CensusMeasure[] = [
  { key: "aged16to24", table: "TS007B Age by broad age bands", dataset: "NM_2018_1", dim: "c2021_age_12a", codes: ["_4", "_5"] },
  { key: "aged65plus", table: "TS007B Age by broad age bands", dataset: "NM_2018_1", dim: "c2021_age_12a", codes: ["_9", "_10", "_11"] },
  { key: "owned", table: "TS054 Tenure", dataset: "NM_2072_1", dim: "c2021_tenure_9", codes: ["1001"] },
  { key: "socialRented", table: "TS054 Tenure", dataset: "NM_2072_1", dim: "c2021_tenure_9", codes: ["1003"] },
  { key: "privateRented", table: "TS054 Tenure", dataset: "NM_2072_1", dim: "c2021_tenure_9", codes: ["1004"] },
  { key: "deprived", table: "TS011 Households by deprivation dimensions", dataset: "NM_2031_1", dim: "c2021_dep_6", codes: ["1"], others: true },
  { key: "unemployed", table: "TS066 Economic activity status", dataset: "NM_2083_1", dim: "c2021_eastat_20", codes: ["7"] },
  { key: "retired", table: "TS066 Economic activity status", dataset: "NM_2083_1", dim: "c2021_eastat_20", codes: ["15"] },
  { key: "degree", table: "TS067 Highest level of qualification", dataset: "NM_2084_1", dim: "c2021_hiqual_8", codes: ["6"] },
  { key: "noQualifications", table: "TS067 Highest level of qualification", dataset: "NM_2084_1", dim: "c2021_hiqual_8", codes: ["1"] },
  { key: "speaksWelsh", table: "TS032 Welsh language skills (detailed)", dataset: "NM_2050_1", dim: "c2021_wlang_9", codes: ["2", "3", "4", "8"], walesOnly: true },
];

/** Nomis answers at most 25,000 rows a call. */
const PAGE = 25_000;

/** The counts of one table for every 2022 ward: ward → category → count, with each ward's name. */
export async function readTable(dataset: string, dim: string, codes: string[]): Promise<{ ok: true; counts: Map<string, Map<string, number>>; names: Map<string, string> } | { ok: false; error: string }> {
  const counts = new Map<string, Map<string, number>>();
  const names = new Map<string, string>();
  const cats = ["0", ...codes].join(",");
  for (let offset = 0; offset < 1_000_000; offset += PAGE) {
    const url = `${NOMIS}/api/v01/dataset/${dataset}.data.csv?geography=TYPE153&measures=20100&${dim}=${cats}&select=geography_code,geography_name,${dim},obs_value&recordlimit=${PAGE}&recordoffset=${offset}`;
    const r = await fetchText(url, { fresh: true });
    if (!r.ok) return { ok: false, error: r.error };
    const rows = csvRecords(r.text);
    const col = Object.keys(rows[0] ?? {}).find((k) => k.toLowerCase() === dim) ?? dim.toUpperCase();
    for (const row of rows) {
      const ward = row.GEOGRAPHY_CODE;
      const n = Number(row.OBS_VALUE);
      if (!ward || !Number.isFinite(n)) continue;
      names.set(ward, row.GEOGRAPHY_NAME);
      let m = counts.get(ward);
      if (!m) counts.set(ward, (m = new Map()));
      m.set(row[col], n);
    }
    if (rows.length < PAGE) break;
  }
  return { ok: true, counts, names };
}

/** A share in per cent, to one decimal place; null without a total. */
export function share(m: Map<string, number> | undefined, measure: Pick<CensusMeasure, "codes" | "others">): number | null {
  const total = m?.get("0");
  if (!m || !total) return null;
  let part = 0;
  for (const c of measure.codes) {
    const v = m.get(c);
    if (v === undefined) return null;
    part += v;
  }
  const n = measure.others ? total - part : part;
  return Math.round((n / total) * 1000) / 10;
}
