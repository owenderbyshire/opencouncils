/**
 * Census 2021 figures for England and Wales, from the statistics office's bulk files:
 *
 * - Wards drawn since the census's own ward tables, which cover the wards of May 2022 (nomis-census.ts). They are added
 *   up from output areas, the smallest places the office counts (about 130 households each), by its list saying which ward
 *   each one belongs to on a newer map. The office adds them up the same way to make figures for wards itself. An output
 *   area goes whole to the ward its people's middle point is in, so a few streets along a ward's edge can be counted with
 *   the ward next door. The office calls this "best fit".
 * - Councils and nations, as the census publishes them. A council created since is the sum of its output areas, which
 *   never cross a council's boundary.
 *
 * Only Nomis's bulk files are read here: its robots file closes the addresses its API answers from. Open Government
 * Licence. As in nomis-census.ts, no table about who people are (ethnic group, religion, country of birth) is read.
 */
import { strFromU8, unzipSync } from "fflate";
import { NOMIS } from "./nomis-census";
import { csvRows } from "./statswales";

/** The office's list of output areas by ward and council. When a newer one is out, change every line. */
export const AREA_LIST = {
  title: "Output Area (2021) to Ward (2026) to LAD (May 2026) Best Fit Lookup in EW",
  /** The day its wards were in force. */
  day: "2026-05-07",
  service: "OA21_WD26_LAD26_EW_LU",
  ward: "WD26CD",
  wardName: "WD26NM",
  council: "LAD26CD",
  councilName: "LAD26NM",
} as const;

/** The nations' official codes, by the letter their areas' codes begin with. */
export const NATION_CODES: Record<string, string> = { E: "E92000001", W: "W92000004", S: "S92000003" };

/** Every output area in England and Wales, fixed until the next census. */
export const AREAS = 188_880;
const PAGE = 32_000;

export const areaListUrl = (offset: number) =>
  `https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/${AREA_LIST.service}/FeatureServer/0/query?where=1%3D1&outFields=OA21CD,${AREA_LIST.ward},${AREA_LIST.wardName},${AREA_LIST.council},${AREA_LIST.councilName}&returnGeometry=false&orderByFields=OA21CD&resultType=standard&resultRecordCount=${PAGE}&resultOffset=${offset}&f=json`;

export interface AreaList {
  /** Output area → the places it is in: its ward, its council and its nation. */
  placesOf: Map<string, string[]>;
  /** Ward or council → its name. */
  names: Map<string, string>;
}

/** Adds one page of the list to what is held so far. Says how many rows it had and whether more follow. */
export function readAreaPage(json: unknown, into: AreaList): { rows: number; more: boolean } {
  const page = json as { features?: { attributes: Record<string, string> }[]; exceededTransferLimit?: boolean };
  if (!Array.isArray(page?.features)) throw new Error("the list of output areas did not come back as rows");
  for (const { attributes: a } of page.features) {
    const [area, ward, council] = [a.OA21CD, a[AREA_LIST.ward], a[AREA_LIST.council]];
    if (!/^[EW]00\d{6}$/.test(area ?? "") || !/^[EW]05\d{6}$/.test(ward ?? "") || !/^[EW]0[6-9]\d{6}$/.test(council ?? "")) throw new Error(`not an output area with its ward and council: ${area}, ${ward}, ${council}`);
    into.placesOf.set(area, [ward, council, NATION_CODES[area[0]]]);
    into.names.set(ward, a[AREA_LIST.wardName]?.trim() || ward);
    into.names.set(council, a[AREA_LIST.councilName]?.trim() || council);
  }
  return { rows: page.features.length, more: !!page.exceededTransferLimit };
}

/** The wards of each council on the list: council → ward → name. */
export function wardsByCouncil(list: AreaList): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const [ward, council] of list.placesOf.values()) (out[council] ??= {})[ward] ??= list.names.get(ward) ?? ward;
  return out;
}

/** The bulk files read, and how each one's column headings begin. `only`: the nation whose output areas it covers. */
export const AREA_TABLES: readonly { file: string; name: string; begins: string; only?: "W" }[] = [
  { file: "ts007a", name: "TS007A Age by five-year age bands", begins: "Age: " },
  { file: "ts011", name: "TS011 Households by deprivation dimensions", begins: "Household deprivation: " },
  { file: "ts054", name: "TS054 Tenure", begins: "Tenure of household: " },
  { file: "ts066", name: "TS066 Economic activity status", begins: "Economic activity status: " },
  { file: "ts067", name: "TS067 Highest level of qualification", begins: "Highest level of qualification: " },
  { file: "ts032", name: "TS032 Welsh language skills (detailed)", begins: "Welsh language skills: ", only: "W" },
];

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
  {
    key: "speaksWelsh",
    total: "Welsh language skills: Total: All usual residents aged 3 years and over",
    add: ["Can speak, read and write Welsh", "Can speak but cannot read or write Welsh", "Can speak and read but cannot write Welsh", "Can speak and other combinations of skills in Welsh"].map((s) => `Welsh language skills: ${s}`),
  },
];

const headings = (m: AreaMeasure) => [m.total, ...m.add, ...(m.less ?? [])];
/** The columns one table is read for. */
export const columnsOf = (begins: string) => [...new Set(AREA_MEASURES.flatMap(headings))].filter((h) => h.startsWith(begins));
/** The tables a measure is worked out from, by name. */
export const tablesOf = (m: AreaMeasure) => AREA_TABLES.filter((t) => headings(m).some((h) => h.startsWith(t.begins))).map((t) => t.name).join("; ");

/** Place → column heading → count. */
export type PlaceCounts = Map<string, Map<string, number>>;

/** A table's rows: each place's code, with its counts in the columns asked for, in their order. */
function* rowsOf(csv: string, columns: string[]): Generator<[place: string, counts: number[]]> {
  const rows = csvRows(csv);
  const header = (rows.next().value ?? []).map((h: string) => h.trim());
  const find = (h: string) => {
    const i = header.indexOf(h);
    if (i < 0) throw new Error(`no column "${h}"`);
    return i;
  };
  const code = find("geography code");
  const at = columns.map(find);
  for (const r of rows) {
    const counts = at.map((i, n) => {
      if (!/^\d+$/.test(r[i] ?? "")) throw new Error(`${r[code]}: "${columns[n]}" is not a count (${r[i] ?? "missing"})`);
      return Number(r[i]);
    });
    yield [r[code], counts];
  }
}

/** Adds a table's columns up for every place its output areas are in. Throws unless each area given is there. */
export function addAreas(csv: string, placesOf: Map<string, string[]>, columns: string[], into: PlaceCounts): void {
  const left = new Set(placesOf.keys());
  for (const [area, counts] of rowsOf(csv, columns)) {
    if (!left.delete(area)) continue;
    for (const place of placesOf.get(area)!) {
      const sums = into.get(place) ?? new Map<string, number>();
      into.set(place, sums);
      columns.forEach((c, i) => sums.set(c, (sums.get(c) ?? 0) + counts[i]));
    }
  }
  if (left.size) throw new Error(`${left.size} output areas are not in the table with "${columns[0]}"`);
}

/**
 * Puts the census's own counts in place of the sums, for the councils or nations in one of its tables. The office changes
 * small counts slightly to protect people, so a sum can be a tenth of a point away from the published figure.
 */
export function putOwnCounts(csv: string, columns: string[], into: PlaceCounts): void {
  for (const [place, counts] of rowsOf(csv, columns)) {
    const sums = into.get(place);
    if (sums) columns.forEach((c, i) => sums.set(c, counts[i]));
  }
}

/** Several places' counts added together. */
export function together(places: Map<string, number>[]): Map<string, number> {
  const sums = new Map<string, number>();
  for (const counts of places) for (const [column, n] of counts) sums.set(column, (sums.get(column) ?? 0) + n);
  return sums;
}

/** One table out of its zip: by output area ("oa"), council ("ltla") or nation ("ctry"). */
export function tableCsv(zip: Uint8Array, level: "oa" | "ltla" | "ctry"): string {
  const bytes = Object.values(unzipSync(zip, { filter: (f) => f.name.endsWith(`-${level}.csv`) }))[0];
  if (!bytes) throw new Error(`no "${level}" table in the file`);
  return strFromU8(bytes);
}

/** A place's shares in per cent, to one decimal place. A share without a total stays out. */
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
