/**
 * Census 2021 figures for wards drawn since the census's own ward tables, which cover the wards of May 2022
 * (nomis-census.ts). The statistics office publishes the same tables for output areas, the smallest places it counts
 * (about 130 households each), and a list saying which ward each one belongs to on a newer map. A ward's figures are
 * its output areas' published counts added up, which is how the office makes figures for wards itself.
 *
 * An output area goes whole to the ward its people's middle point is in, so a few streets along a ward's edge can be
 * counted with the ward next door. The office calls this "best fit".
 *
 * Only Nomis's bulk files are read here: its robots file closes the addresses its API answers from. Open Government
 * Licence. As in nomis-census.ts, no table about who people are (ethnic group, religion, country of birth) is read.
 */
import { strFromU8, unzipSync } from "fflate";
import { NOMIS } from "./nomis-census";
import { csvRows } from "./statswales";

/** The office's list of output areas by ward. When a newer one is out, change every line. */
export const AREA_LIST = {
  title: "Output Area (2021) to Ward (2026) to LAD (May 2026) Best Fit Lookup in EW",
  /** The day its wards were in force. */
  day: "2026-05-07",
  service: "OA21_WD26_LAD26_EW_LU",
  ward: "WD26CD",
  name: "WD26NM",
} as const;

/** Every output area in England and Wales, fixed until the next census. */
export const AREAS = 188_880;
const PAGE = 32_000;

export const areaListUrl = (offset: number) =>
  `https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/${AREA_LIST.service}/FeatureServer/0/query?where=1%3D1&outFields=OA21CD,${AREA_LIST.ward},${AREA_LIST.name}&returnGeometry=false&orderByFields=OA21CD&resultType=standard&resultRecordCount=${PAGE}&resultOffset=${offset}&f=json`;

export interface AreaList {
  /** Output area → ward. */
  wardOf: Map<string, string>;
  /** Ward → its name. */
  names: Map<string, string>;
}

/** Adds one page of the list to what is held so far. Says how many rows it had and whether more follow. */
export function readAreaPage(json: unknown, into: AreaList): { rows: number; more: boolean } {
  const page = json as { features?: { attributes: Record<string, string> }[]; exceededTransferLimit?: boolean };
  if (!Array.isArray(page?.features)) throw new Error("the list of output areas did not come back as rows");
  for (const { attributes: a } of page.features) {
    const [area, ward] = [a.OA21CD, a[AREA_LIST.ward]];
    if (!/^[EW]00\d{6}$/.test(area ?? "") || !/^[EW]05\d{6}$/.test(ward ?? "")) throw new Error(`not an output area and its ward: ${area}, ${ward}`);
    into.wardOf.set(area, ward);
    into.names.set(ward, a[AREA_LIST.name]?.trim() || ward);
  }
  return { rows: page.features.length, more: !!page.exceededTransferLimit };
}

/** The bulk files read, and how each one's column headings begin. */
export const AREA_TABLES = [
  { file: "ts007a", name: "TS007A Age by five-year age bands", begins: "Age: " },
  { file: "ts011", name: "TS011 Households by deprivation dimensions", begins: "Household deprivation: " },
  { file: "ts054", name: "TS054 Tenure", begins: "Tenure of household: " },
  { file: "ts066", name: "TS066 Economic activity status", begins: "Economic activity status: " },
  { file: "ts067", name: "TS067 Highest level of qualification", begins: "Highest level of qualification: " },
] as const;

export const areaTableUrl = (file: string) => `${NOMIS}/output/census/2021/census2021-${file}.zip`;

export interface AreaMeasure {
  /** The same keys as nomis-census.ts. */
  key: string;
  /** The column holding everyone or every household counted. */
  total: string;
  /** Columns added together. */
  add: string[];
  /** Columns then taken away. */
  less?: string[];
}

const PEOPLE = "Age: Total";
const HOUSEHOLDS = "Household deprivation: Total: All households; measures: Value";
const HOMES = "Tenure of household: Total: All households";
const ADULTS = "Economic activity status: Total: All usual residents aged 16 years and over";
const LEARNERS = "Highest level of qualification: Total: All usual residents aged 16 years and over";
/** The five-year bands from this age up. */
const agedFrom = (age: number) => Array.from({ length: (85 - age) / 5 + 1 }, (_, i) => age + i * 5).map((a) => (a === 85 ? "Age: Aged 85 years and over" : `Age: Aged ${a} to ${a + 4} years`));

export const AREA_MEASURES: readonly AreaMeasure[] = [
  // No table by output area parts people of 15 from people of 16, so this is everyone aged 16 and over without those of 25 and over.
  { key: "aged16to24", total: PEOPLE, add: [ADULTS], less: agedFrom(25) },
  { key: "aged65plus", total: PEOPLE, add: agedFrom(65) },
  { key: "owned", total: HOMES, add: ["Tenure of household: Owned"] },
  { key: "socialRented", total: HOMES, add: ["Tenure of household: Social rented"] },
  { key: "privateRented", total: HOMES, add: ["Tenure of household: Private rented"] },
  { key: "deprived", total: HOUSEHOLDS, add: [HOUSEHOLDS], less: ["Household deprivation: Household is not deprived in any dimension; measures: Value"] },
  { key: "unemployed", total: ADULTS, add: ["Economic activity status: Economically active (excluding full-time students): Unemployed"] },
  { key: "retired", total: ADULTS, add: ["Economic activity status: Economically inactive: Retired"] },
  { key: "degree", total: LEARNERS, add: ["Highest level of qualification: Level 4 qualifications and above"] },
  { key: "noQualifications", total: LEARNERS, add: ["Highest level of qualification: No qualifications"] },
];

const headings = (m: AreaMeasure) => [m.total, ...m.add, ...(m.less ?? [])];
/** The columns one table is read for. */
export const columnsOf = (begins: string) => [...new Set(AREA_MEASURES.flatMap(headings))].filter((h) => h.startsWith(begins));
/** The tables a measure is worked out from, by name. */
export const tablesOf = (m: AreaMeasure) => AREA_TABLES.filter((t) => headings(m).some((h) => h.startsWith(t.begins))).map((t) => t.name).join("; ");

/** Ward → column heading → count. */
export type WardCounts = Map<string, Map<string, number>>;

/** Adds a table's columns up by ward. Throws unless every output area in the list is there with a count in each column. */
export function addAreas(csv: string, wardOf: Map<string, string>, columns: string[], into: WardCounts): void {
  const rows = csvRows(csv);
  const header = (rows.next().value ?? []).map((h: string) => h.trim());
  const place = (h: string) => {
    const i = header.indexOf(h);
    if (i < 0) throw new Error(`no column "${h}"`);
    return i;
  };
  const code = place("geography code");
  const at = columns.map((c) => [c, place(c)] as const);
  const left = new Set(wardOf.keys());
  for (const r of rows) {
    const area = r[code];
    if (!left.delete(area)) continue;
    const ward = wardOf.get(area)!;
    let sums = into.get(ward);
    if (!sums) into.set(ward, (sums = new Map()));
    for (const [c, i] of at) {
      if (!/^\d+$/.test(r[i] ?? "")) throw new Error(`${area}: "${c}" is not a count (${r[i] ?? "missing"})`);
      sums.set(c, (sums.get(c) ?? 0) + Number(r[i]));
    }
  }
  if (left.size) throw new Error(`${left.size} output areas are not in the table with "${columns[0]}"`);
}

/** The table by output area, out of its zip. */
export function areaCsv(zip: Uint8Array): string {
  const bytes = Object.values(unzipSync(zip, { filter: (f) => f.name.endsWith("-oa.csv") }))[0];
  if (!bytes) throw new Error("no table by output area in the file");
  return strFromU8(bytes);
}

/** A ward's shares in per cent, to one decimal place. A share without a total stays out. */
export function sharesOf(counts: Map<string, number>): Record<string, number> {
  const sum = (hs: string[]) => hs.reduce((n, h) => n + (counts.get(h) ?? NaN), 0);
  const out: Record<string, number> = {};
  for (const m of AREA_MEASURES) {
    const part = sum(m.add) - sum(m.less ?? []);
    const total = sum([m.total]);
    if (total > 0 && part >= 0) out[m.key] = Math.round((part / total) * 1000) / 10;
  }
  return out;
}

export interface Gap {
  key: string;
  /** Wards on both lists. */
  wards: number;
  /** The difference in percentage points for the middle ward, for 99 in every 100, and the largest. */
  middle: number;
  most: number;
  largest: number;
}

/** How far these sums are from the census's own ward figures, measure by measure, for the wards on both lists. */
export function gapsFrom(census: Record<string, { figures: Record<string, number> }>, ours: Record<string, Record<string, number>>): Gap[] {
  return AREA_MEASURES.map(({ key }) => {
    const gaps = Object.entries(ours)
      .flatMap(([ward, f]) => (key in f && census[ward]?.figures[key] !== undefined ? [Math.abs(f[key] - census[ward].figures[key])] : []))
      .sort((a, b) => a - b);
    const at = (share: number) => Math.round((gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * share))] ?? NaN) * 10) / 10;
    return { key, wards: gaps.length, middle: at(0.5), most: at(0.99), largest: at(1) };
  });
}
