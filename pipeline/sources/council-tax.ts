/**
 * What households pay each council, from each nation's own published tables.
 *
 * - England: the Government's "Council tax levels set by local authorities in
 *   England" (a spreadsheet on gov.uk, published each March). Table 9 gives the
 *   whole Band D bill in each billing area; tables 8a to 8c give the part each
 *   council sets itself and how much it rose.
 * - Wales: the Welsh Government's "Council tax levels" spreadsheet, published
 *   each March. Table 1 gives each area's whole Band D bill and its county
 *   council, community council and police parts; table 2 how much it rose.
 * - Northern Ireland has rates, not council tax: the Department of Finance's
 *   table of each council's district rate. It is a different measure and is
 *   never set beside Band D.
 *
 * Figures are kept as published. A cell marked as not applicable or not
 * available stays empty.
 */
import type { Sheet } from "../lib/ods";

/** The statistics page; its address names the year. When the next year's is out, change it here. */
export const ENGLAND_PAGE = "https://www.gov.uk/government/statistics/council-tax-levels-set-by-local-authorities-in-england-2026-to-2027";
export const ENGLAND_API = ENGLAND_PAGE.replace("https://www.gov.uk/", "https://www.gov.uk/api/content/");

/** The spreadsheet of tables 1 to 9, from gov.uk's record of the statistics page. */
export function englandFile(body: unknown): string | null {
  const urls = [...JSON.stringify(body ?? "").matchAll(/https:\/\/assets\.publishing\.service\.gov\.uk\/[^"\\]+?\.ods/g)].map((m) => m[0]);
  return urls.find((u) => /Tables?_1-9/i.test(u)) ?? null;
}

/** "1,697.04" gives 1697.04; "[z]", "[x]" and blanks give null. */
export function amount(cell: string | undefined): number | null {
  const s = (cell ?? "").replace(/[£,\s]/g, "");
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

export interface EnglandRow {
  /** The council's ONS code. */
  code: string;
  name: string;
  /** The whole Band D bill in the council's area, police, fire and parish parts included: billing authorities only. */
  area: number | null;
  /** The Band D amount the council itself sets, without parish precepts. */
  own: number | null;
  /** How much that rose on the year before, in per cent. */
  ownChange: number | null;
}

export interface EnglandCouncilTax {
  /** "2026-27". */
  year: string | null;
  /** England's average area Band D bill for the year, as published (table 7). */
  average: number | null;
  rows: EnglandRow[];
}

const flat = (s: string) => s.replace(/\s+/g, " ").trim();

function table(sheets: Sheet[], name: string): { sheet: Sheet; head: number; cols: string[] } | null {
  const sheet = sheets.find((s) => s.name === name);
  const head = sheet ? sheet.rows.findIndex((r) => r.some((c) => /^ONS Code$/i.test(flat(c)))) : -1;
  return sheet && head >= 0 ? { sheet, head, cols: sheet.rows[head].map(flat) } : null;
}

export function parseEngland(sheets: Sheet[]): EnglandCouncilTax {
  const rows = new Map<string, EnglandRow>();
  const row = (code: string, name: string) => {
    if (!rows.has(code)) rows.set(code, { code, name, area: null, own: null, ownChange: null });
    return rows.get(code)!;
  };
  const t9 = table(sheets, "Table_9");
  if (t9) {
    const code = t9.cols.findIndex((c) => /^ONS Code$/i.test(c));
    const name = t9.cols.findIndex((c) => /^Authority$/i.test(c));
    const d = t9.cols.findIndex((c) => /^Band D$/i.test(c));
    for (const r of t9.sheet.rows.slice(t9.head + 1)) {
      const c = (r[code] ?? "").trim();
      if (/^E\d{8}$/.test(c) && d >= 0) row(c, flat(r[name] ?? "")).area = amount(r[d]);
    }
  }
  // The council's own part: the first "Average council tax for the authority…" column (without parish precepts) and the percentage change that goes with it.
  for (const name of ["Table_8a", "Table_8b", "Table_8c"]) {
    const t = table(sheets, name);
    if (!t) continue;
    const code = t.cols.findIndex((c) => /^ONS Code$/i.test(c));
    const auth = t.cols.findIndex((c) => /^Authority$/i.test(c));
    const own = t.cols.findIndex((c) => /^Average council tax for the authority\b/i.test(c) && !/change/i.test(c));
    // The percentage change sits beside it, straight after or one column on (the districts' table has the change in pounds between).
    const change = t.cols.findIndex((c, i) => i > own && i <= own + 2 && /change/i.test(c) && /%|percentage/i.test(c));
    if (own < 0) continue;
    for (const r of t.sheet.rows.slice(t.head + 1)) {
      const c = (r[code] ?? "").trim();
      if (!/^E\d{8}$/.test(c)) continue;
      const x = row(c, flat(r[auth] ?? ""));
      x.own = amount(r[own]);
      x.ownChange = change >= 0 ? amount(r[change]) : null;
    }
  }
  const title = /(\d{4}) to (\d{4})/.exec(t9?.sheet.rows[0]?.[0] ?? "");
  const t7 = sheets.find((s) => s.name === "Table_7");
  const last = t7 && title ? t7.rows.find((r) => flat(r[0] ?? "").startsWith(`${title[1]} to ${title[2]}`)) : undefined;
  return { year: title ? `${title[1]}-${title[2].slice(2)}` : null, average: last ? amount(last[1]) : null, rows: [...rows.values()] };
}

export const NI_RATES = "https://www.finance-ni.gov.uk/articles/rate-poundages";

export interface RateRow {
  /** The council area as the Department writes it: "Antrim & Newtownabbey". */
  name: string;
  /** The council's own domestic district rate, in pounds per pound of a home's capital value. */
  district: number;
  /** The domestic regional rate the Executive sets, the same everywhere. */
  regional: number;
}

const strip = (s: string) => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;|&#160;/g, " ").replace(/&pound;/g, "£").replace(/\s+/g, " ").trim();

/**
 * The Department of Finance's first table of rate poundages, which is the current year's: one row a council. The year
 * comes from the heading above the table. A table without the domestic columns gives nothing.
 */
export function parseNiRates(html: string): { year: string | null; rows: RateRow[] } {
  const at = html.search(/<table\b/i);
  const tableHtml = at >= 0 ? /<table\b[\s\S]*?<\/table>/i.exec(html.slice(at))?.[0] : undefined;
  if (!tableHtml) return { year: null, rows: [] };
  const trs = [...tableHtml.matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map((m) => [...m[0].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => strip(c[1])));
  const head = trs.find((r) => r.some((c) => /^Council area$/i.test(c)));
  if (!head) return { year: null, rows: [] };
  const district = head.findIndex((c) => /^Domestic district rate/i.test(c));
  const regional = head.findIndex((c) => /^Domestic regional rate/i.test(c));
  if (district < 0 || regional < 0) return { year: null, rows: [] };
  const rows: RateRow[] = [];
  for (const r of trs) {
    const d = amount(r[district]);
    const g = amount(r[regional]);
    if (r === head || !r[0] || d === null || g === null) continue;
    rows.push({ name: r[0], district: d, regional: g });
  }
  // The nearest heading before the table names the year: "Poundages 2026 to 2027".
  const before = [...html.slice(0, at).matchAll(/<h[2-4]\b[^>]*>([\s\S]*?)<\/h[2-4]>/gi)].map((m) => strip(m[1])).reverse();
  const y = before.map((h) => /(\d{4})\s*(?:[-–\/]|to)\s*(\d{2,4})/.exec(h)).find(Boolean);
  return { year: y ? `${y[1]}-${y[2].slice(-2)}` : null, rows };
}

/** The Welsh Government's statistics page for the year. When the next year's is out, change it here. */
export const WALES_PAGE = "https://www.gov.wales/council-tax-levels-april-2026-march-2027";

/** The spreadsheet's address, from the statistics page. */
export function walesFile(html: string): string | null {
  return /https:\/\/(?:www\.)?gov\.wales\/sites\/default\/files\/statistics-and-research\/[^"'<> ]+?\.xlsx/i.exec(html)?.[0] ?? null;
}

export interface WalesRow {
  /** The council as the table writes it: "Isle of Anglesey". */
  name: string;
  /** The whole average Band D bill in the council's area. */
  area: number;
  /** The county or county borough council's own part. */
  own: number | null;
  /** How much the whole bill rose on the year before, in per cent. */
  areaChange: number | null;
}

const num = (cell: string | undefined): number | null => {
  const n = amount(cell);
  return n === null ? null : n;
};

/**
 * Table 1 (the bill and its parts) joined to table 2 (the rise). Figures are kept as the spreadsheet holds them,
 * unrounded. The "Wales average" row gives the average; a row without a Band D figure is left out.
 */
export function parseWales(sheets: Sheet[]): { year: string | null; average: number | null; rows: WalesRow[] } {
  const find = (title: RegExp) => sheets.find((s) => title.test(flat(s.rows[0]?.[0] ?? "")));
  const t1 = find(/^Table 1:/i);
  const head1 = t1 ? t1.rows.findIndex((r) => /^Authority$/i.test(flat(r[0] ?? ""))) : -1;
  if (!t1 || head1 < 0) return { year: null, average: null, rows: [] };
  const cols1 = t1.rows[head1].map(flat);
  const bandD = cols1.findIndex((c) => /^Overall average band D$/i.test(c));
  const county = cols1.findIndex((c) => /^County council element$/i.test(c));
  if (bandD < 0) return { year: null, average: null, rows: [] };
  const year = /(\d{4})-(\d{2})/.exec(t1.rows[0][0])?.[0] ?? null;

  // Table 2 names its Band D columns by year: the rise is taken only when its own figure for the year agrees with table 1.
  const change = new Map<string, number>();
  const t2 = find(/^Table 2:/i);
  const head2 = t2 ? t2.rows.findIndex((r) => /^Authority$/i.test(flat(r[0] ?? ""))) : -1;
  if (t2 && head2 >= 0 && year) {
    const cols2 = t2.rows[head2].map(flat);
    const now = cols2.findIndex((c) => c.startsWith(`Band D ${year}`));
    const pct = cols2.findIndex((c) => /^Overall % increase$/i.test(c));
    if (now >= 0 && pct >= 0)
      for (const r of t2.rows.slice(head2 + 1)) {
        const v = num(r[pct]);
        const d = num(r[now]);
        if (v !== null && d !== null) change.set(flat(r[0] ?? ""), v);
      }
  }

  let average: number | null = null;
  const rows: WalesRow[] = [];
  for (const r of t1.rows.slice(head1 + 1)) {
    const name = flat(r[0] ?? "");
    const area = num(r[bandD]);
    if (!name || area === null) continue;
    if (/^Wales average$/i.test(name)) average = area;
    else rows.push({ name, area, own: county >= 0 ? num(r[county]) : null, areaChange: change.get(name) ?? null });
  }
  return { year, average, rows };
}
