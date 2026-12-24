/**
 * Council services from the Welsh Government's tables (data/curated/service-figures.ts), each read as one value for
 * each council and period. A table that has changed shape is refused rather than guessed at, so the figures already
 * held stay.
 */
import { CURRENT_COUNCILS } from "../../data/curated/councils";
import type { ServicePeriod, Table } from "../../data/curated/service-figures";
import type { CsvRecord } from "./statswales";

/** Stands for the whole of Wales beside the councils' ids. */
export const WALES = "wales";

/** StatsWales's own numbers for the councils, in the tables that don't carry official area codes. */
export const STATSWALES_AREAS: Record<string, string> = {
  "512": "anglesey",
  "514": "gwynedd",
  "516": "conwy",
  "518": "denbighshire",
  "520": "flintshire",
  "522": "wrexham",
  "524": "powys",
  "526": "ceredigion",
  "528": "pembrokeshire",
  "530": "carmarthenshire",
  "532": "swansea",
  "534": "neath-port-talbot",
  "536": "bridgend",
  "538": "vale-of-glamorgan",
  "540": "rhondda-cynon-taf",
  "542": "merthyr-tydfil",
  "544": "caerphilly",
  "545": "blaenau-gwent",
  "546": "torfaen",
  "548": "monmouthshire",
  "550": "newport",
  "552": "cardiff",
};
/** Wales as a whole, or all 22 councils together. */
const WHOLE = new Set(["W92000004", "596", "600"]);
const BY_GSS = new Map(CURRENT_COUNCILS.filter((c) => c.nation === "Wales" && c.gss).map((c) => [c.gss!, c.id]));

/** A council's id, "wales", or null for anything else in the table, such as a region or a police force. */
export function welshArea(code: string, wales?: string): string | null {
  if (wales ? code === wales : WHOLE.has(code)) return WALES;
  return BY_GSS.get(code) ?? STATSWALES_AREAS[code] ?? null;
}

/** Area, then period, then value. */
export type Values = Map<string, Map<string, number>>;

/** Reads a table. Two rows for one area and period mean a breakdown has come in, so nothing in it can be trusted. */
export function readTable(rows: CsvRecord[], table: Pick<Table, "area" | "period" | "wales">): { ok: true; values: Values } | { ok: false; error: string } {
  const period = `${table.period}_reference`;
  const area = table.area === null ? null : `${table.area}_reference`;
  const missing = [period, area, "Data values"].filter((c): c is string => c !== null && !(c in (rows[0] ?? {})));
  if (missing.length) return { ok: false, error: rows.length ? `no column "${missing[0]}"` : "no rows" };
  const values: Values = new Map();
  for (const r of rows) {
    const id = area === null ? WALES : welshArea(r[area], table.wales);
    // Not every cell is a number: some say why there is none.
    if (!id || !/^-?\d+(\.\d+)?$/.test(r["Data values"].trim())) continue;
    const mine = values.get(id) ?? values.set(id, new Map()).get(id)!;
    if (mine.has(r[period])) return { ok: false, error: `two rows for ${id} in ${r[period]}` };
    mine.set(r[period], Number(r["Data values"]));
  }
  return { ok: true, values };
}

/** A new table worked out from another, one value at a time. Null leaves the place empty. */
function workOut(from: Values, value: (area: string, period: string, v: number) => number | null): Values {
  const out: Values = new Map();
  for (const [area, mine] of from) for (const [period, v] of mine) {
    const got = value(area, period, v);
    if (got !== null) (out.get(area) ?? out.set(area, new Map()).get(area)!).set(period, got);
  }
  return out;
}

/** One count out of every 100 of another. */
export const shareOf = (some: Values, all: Values): Values =>
  workOut(all, (area, period, n) => {
    const part = some.get(area)?.get(period);
    return part === undefined || n <= 0 ? null : (100 * part) / n;
  });

/** Tables added together. A place or period missing from one is missing from the sum, which would otherwise be short without saying so. */
export const addTables = ([first, ...rest]: Values[]): Values =>
  workOut(first, (area, period, n) =>
    rest.reduce<number | null>((sum, t) => {
      const more = t.get(area)?.get(period);
      return sum === null || more === undefined ? null : sum + more;
    }, n),
  );

/** A count for every `per` people living there, by the estimate for the year the period begins in, or the latest before it. */
export const forEvery = (per: number, counts: Values, population: Values): Values =>
  workOut(counts, (area, period, n) => {
    const estimate = [...(population.get(area) ?? [])].filter(([year]) => year <= period.slice(0, 4)).sort(([a], [b]) => b.localeCompare(a))[0];
    return estimate ? (per * n) / estimate[1] : null;
  });

/** The code of the same period a year earlier: "2025/26" gives "2024/25", "202425" gives "202324", "20260930" gives "20250930". */
export function yearBefore(period: string, kind: ServicePeriod): string {
  const back = (y: string) => String(Number(y) - 1).padStart(y.length, "0");
  if (kind === "day") return back(period.slice(0, 4)) + period.slice(4);
  const m = /^(\d{4})(\D?)(\d{2})$/.exec(period);
  return m ? `${back(m[1])}${m[2]}${back(m[3])}` : "";
}

/** Fewer councils than this in the latest period, and it is still being filled in. */
const ENOUGH = 15;

export interface HeldFigure {
  /** The latest period, by its code in the table. */
  period: string;
  /** The period a year earlier. Null where the table has no figure for Wales then, as with attendance from 2019 to 2022. */
  before: string | null;
  /** This period's figure, then the one a year earlier. Null is a gap. */
  wales: [number | null, number | null];
  councils: Record<string, [number | null, number | null]>;
}

/** The latest period Wales has a figure for, and the one a year before it. Every council is there: one with no figure has a gap, never an older figure. */
export function latestFigure(values: Values, kind: ServicePeriod): HeldFigure | null {
  const wales = values.get(WALES);
  const councils = [...BY_GSS.values()].sort();
  const period = [...(wales?.keys() ?? [])].sort().reverse().find((p) => councils.filter((id) => values.get(id)?.has(p)).length >= ENOUGH);
  if (!wales || !period) return null;
  const earlier = yearBefore(period, kind);
  const before = wales.has(earlier) ? earlier : null;
  const pair = (id: string): [number | null, number | null] => [values.get(id)?.get(period) ?? null, before ? (values.get(id)?.get(before) ?? null) : null];
  return { period, before, wales: pair(WALES), councils: Object.fromEntries(councils.map((id) => [id, pair(id)])) };
}
