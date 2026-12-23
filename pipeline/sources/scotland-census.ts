/**
 * Census 2022 figures for every council ward in Scotland, from National
 * Records of Scotland's open files (Open Government Licence): the topic
 * tables by output area (scotlandscensus.gov.uk) and the census index, which
 * says which ward each output area is in (nrscotland.gov.uk).
 *
 * Scotland's Census publishes no ward file we can read, so a ward's counts
 * are the sum of its output areas' published counts. Small counts are altered
 * a little before publication to protect people, so a sum can differ slightly
 * from the census's own ward table. Shares are worked out from those sums.
 *
 * Scotland has no table matching England and Wales's "households deprived in
 * at least one way", so `deprived` is left out. As in nomis-census.ts, tables
 * about who people are (ethnic group, religion, country of birth) are never
 * read, although the same zip holds them.
 */
import { strFromU8, unzipSync } from "fflate";
import { parseCsv } from "./statswales";

export const SCOTLAND_CENSUS_DAY = "2022-03-20";
export const SCOTLAND_TABLES_URL = "https://www.scotlandscensus.gov.uk/media/zz85kfinmf97whklasd98gfkadft5hj4f_Topic2H_20241120_1747/Census-2022-Output-Area-v1.zip";
export const SCOTLAND_INDEX_URL = "https://www.nrscotland.gov.uk/media/utrbt5ze/census_2022_index.zip";

export interface ScottishMeasure {
  key: string;
  /** The table's name, as the census gives it: "UV404 - Household tenure - Households". */
  table: string;
  /** The column holding everyone or every household counted. */
  total: string;
  /** Columns counted, by their exact headings. */
  columns: string[];
}

const AGE = "UV102b - Age (20) by sex";
const TENURE = "UV404 - Household tenure - Households";
const WORK = "UV601 - Economic activity";
const SCHOOLING = "UV501 - Highest level of qualification";
const HOUSEHOLDS = "All occupied households";
const ADULTS = "All people aged 16 and over";

/** The same measures as England and Wales's, under the same keys, from the matching columns. */
export const SCOTTISH_MEASURES: readonly ScottishMeasure[] = [
  { key: "aged16to24", table: AGE, total: "All people", columns: ["16 - 17", "18 - 19", "20 - 24"] },
  { key: "aged65plus", table: AGE, total: "All people", columns: ["65 - 69", "70 - 74", "75 - 79", "80 - 84", "85 and over"] },
  // England and Wales count shared ownership apart from "owned", so it is left out here too.
  { key: "owned", table: TENURE, total: HOUSEHOLDS, columns: ["Owned: Owned outright", "Owned: Owned with a mortgage or loan"] },
  { key: "socialRented", table: TENURE, total: HOUSEHOLDS, columns: ["Social Rented: Council (LA) or Housing Association/ Registered Social Landlord"] },
  { key: "privateRented", table: TENURE, total: HOUSEHOLDS, columns: ["Private rented: Total"] },
  { key: "unemployed", table: WORK, total: ADULTS, columns: ["Economically Active (excluding full-time students) - Unemployed - Available for work"] },
  { key: "retired", table: WORK, total: ADULTS, columns: ["Economically inactive - Retired"] },
  { key: "degree", table: SCHOOLING, total: ADULTS, columns: ["Degree level qualifications or above"] },
  { key: "noQualifications", table: SCHOOLING, total: ADULTS, columns: ["No qualifications"] },
];

/** A published count: "-" is a nought. Anything else that is not a number is null. */
export function countOf(cell: string | undefined): number | null {
  const s = (cell ?? "").trim().replace(/,/g, "");
  if (s === "-") return 0;
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Which ward each output area is in: "S00135307" → "S13002835". */
export function wardOfArea(csv: string): Map<string, string> {
  const [header, ...rows] = parseCsv(csv);
  const area = header?.indexOf("OA2022") ?? -1;
  const ward = header?.indexOf("EW2022") ?? -1;
  if (area < 0 || ward < 0) throw new Error("the census index no longer has the columns OA2022 and EW2022");
  return new Map(rows.filter((r) => /^S13\d{6}$/.test(r[ward] ?? "")).map((r) => [r[area], r[ward]]));
}

/**
 * One table's columns added up by ward: ward → column heading → count. The heading row is the last before the
 * first area. A heading that repeats (the age table gives all people, then women, then men) means its first
 * column, which is all people.
 */
export function sumByWard(csv: string, wards: Map<string, string>, columns: string[]): Map<string, Map<string, number>> {
  const rows = parseCsv(csv);
  const first = rows.findIndex((r) => /^S00\d{6}$/.test(r[0]));
  const header = (rows[first - 1] ?? []).map((h) => h.trim());
  const at = columns.map((c) => {
    const i = header.indexOf(c);
    if (i < 0) throw new Error(`no column "${c}"`);
    return [c, i] as const;
  });
  const out = new Map<string, Map<string, number>>();
  for (const r of rows.slice(first)) {
    const ward = wards.get(r[0]);
    if (!ward) continue;
    let sums = out.get(ward);
    if (!sums) out.set(ward, (sums = new Map()));
    for (const [c, i] of at) {
      const n = countOf(r[i]);
      if (n === null) throw new Error(`${r[0]}: "${c}" is not a count (${r[i] ?? "missing"})`);
      sums.set(c, (sums.get(c) ?? 0) + n);
    }
  }
  return out;
}

export interface ScottishWard {
  name: string;
  figures: Record<string, number>;
}

/** Every ward's shares from the two zips, by GSS code. Throws when a file or column is missing. */
export function scottishWards(tablesZip: Uint8Array, indexZip: Uint8Array): Record<string, ScottishWard> {
  const index = unzipSync(indexZip, { filter: (f) => /(OA_TO_HIGHER_AREAS|Electoral Ward 2022 Lookup)\.csv$/.test(f.name) });
  const file = (end: string) => {
    const name = Object.keys(index).find((n) => n.endsWith(end));
    if (!name) throw new Error(`no ${end} in the census index`);
    return strFromU8(index[name]).replace(/^\uFEFF/, "");
  };
  const wards = wardOfArea(file("OA_TO_HIGHER_AREAS.csv"));
  const names = new Map(parseCsv(file("Electoral Ward 2022 Lookup.csv")).slice(1).map((r) => [r[0], r[1]?.trim() ?? r[0]]));
  const out: Record<string, ScottishWard> = {};
  for (const table of new Set(SCOTTISH_MEASURES.map((m) => m.table))) {
    const measures = SCOTTISH_MEASURES.filter((m) => m.table === table);
    const files = unzipSync(tablesZip, { filter: (f) => f.name.endsWith(`${table}.csv`) });
    const bytes = Object.values(files)[0];
    if (!bytes) throw new Error(`no table "${table}" in the census file`);
    const sums = sumByWard(strFromU8(bytes).replace(/^\uFEFF/, ""), wards, [...new Set(measures.flatMap((m) => [m.total, ...m.columns]))]);
    for (const [ward, counts] of sums) {
      const w = (out[ward] ??= { name: names.get(ward) ?? ward, figures: {} });
      for (const m of measures) {
        const total = counts.get(m.total) ?? 0;
        if (!total) continue;
        const part = m.columns.reduce((n, c) => n + (counts.get(c) ?? 0), 0);
        w.figures[m.key] = Math.round((part / total) * 1000) / 10;
      }
    }
  }
  return out;
}
