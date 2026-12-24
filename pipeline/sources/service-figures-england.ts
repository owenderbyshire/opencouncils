/**
 * England's council services from the Government's own spreadsheets (data/curated/service-figures-england.ts). Each
 * reader finds its columns by their headings and refuses a file it doesn't recognise, so the figures already held stay.
 * The files mark a gap in several ways ("..", "[x]", "[z]", "[c]"): anything that isn't a plain number is a gap.
 */
import { CURRENT_COUNCILS } from "../../data/curated/councils";
import type { Beside, EnglandNote, Tier } from "../../data/curated/service-figures-england";
import { councilMatcher } from "../lib/council-names";
import type { Sheet } from "./ods";

/** Stops the figure in hand, never the ones after it. */
export class Unread extends Error {}

export interface EnglandValue {
  /** The latest period's figure, then the one before it. Null is a gap. */
  now: number | null;
  then: number | null;
  /** What it is set beside. Null where the publisher advises against setting it beside anything. */
  beside: Beside | null;
  note?: EnglandNote;
  /** For a survey: how many points the true share could be above or below. */
  margin?: number;
  /** For spending: the pounds for each person before fees and other income are taken off. */
  gross?: number;
}

export interface EnglandFigure {
  /** "2024-25" for a year from April, "2024/25" for a school year, "20260630" for a day. */
  period: string;
  before: string | null;
  beside: Partial<Record<Beside, [number | null, number | null]>>;
  /** Every council that runs the service, by id. */
  councils: Record<string, EnglandValue>;
}

/* ---------------------------------------------------------------- Councils */

const ENGLISH = CURRENT_COUNCILS.filter((c) => c.nation === "England");
const KIND = new Map(ENGLISH.map((c) => [c.id, c.kind]));
/** The councils that run a service of the county's or of the district's. */
export const runs = (tier: Tier): string[] => ENGLISH.filter((c) => c.kind !== (tier === "county" ? "district" : "county")).map((c) => c.id).sort();

const BY_GSS = new Map(ENGLISH.filter((c) => c.gss).map((c) => [c.gss!, c.id]));
/** Codes in the files that the register doesn't hold: Barnsley's and Sheffield's since April 2025, and the old county's for Buckinghamshire. */
const OTHER_CODES: Record<string, string> = { E08000038: "barnsley", E08000039: "sheffield", E10000002: "buckinghamshire" };
export const ENGLAND = "E92000001";
export const englishCouncil = (code: string | undefined): string | null => BY_GSS.get((code ?? "").trim()) ?? OTHER_CODES[(code ?? "").trim()] ?? null;

/* ------------------------------------------------------------------ Sheets */

const flat = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
/** A stored number, which can be as "8.2E-2". Anything else is a gap. */
export function plain(cell: string | undefined): number | null {
  const s = flat(cell);
  return /^-?\d+(\.\d+)?(E[+-]?\d+)?$/i.test(s) ? Number(s) : null;
}

function sheetNamed(sheets: Sheet[], name: string): Sheet {
  const s = sheets.find((x) => x.name === name);
  if (!s) throw new Unread(`no sheet "${name}"`);
  return s;
}

/** A sheet from its row of headings down. The row is the first with a cell that is exactly `known`. */
function table(sheets: Sheet[], name: string, known: string): { head: string[]; rows: string[][] } {
  const { rows } = sheetNamed(sheets, name);
  const at = rows.findIndex((r) => r.some((c) => flat(c) === known));
  if (at < 0) throw new Unread(`no heading "${known}" in ${name}`);
  return { head: rows[at].map(flat), rows: rows.slice(at + 1) };
}

function column(head: string[], wanted: string | RegExp, where: string): number {
  const i = head.findIndex((h) => (typeof wanted === "string" ? h === wanted : wanted.test(h)));
  if (i < 0) throw new Unread(`no column "${wanted}" in ${where}`);
  return i;
}

const yearCode = (first: number) => `${first}-${String(first + 1).slice(2)}`;

/**
 * Puts a figure together: every council that runs the service is there, one with no row as a gap. Too few with a
 * figure, or none for England, and it isn't the table we know.
 */
function together(tier: Tier, least: number, f: Omit<EnglandFigure, "councils">, values: Map<string, EnglandValue>): EnglandFigure {
  const councils = Object.fromEntries(runs(tier).map((id) => [id, values.get(id) ?? { now: null, then: null, beside: null }]));
  const got = Object.values(councils).filter((v) => v.now !== null).length;
  if (got < least) throw new Unread(`only ${got} councils have a figure`);
  if (!Object.values(f.beside).some(([now]) => now !== null)) throw new Unread("nothing to set the councils beside");
  return { ...f, councils };
}

/* -------------------------------------------------------- Finding the files */

export interface GovukFile {
  title: string;
  url: string;
}

/** The files on a GOV.UK page, from its own record of the page. A file's address changes when it is corrected, so none is written down here. */
export function govukFiles(body: unknown): GovukFile[] {
  const list = (body as { details?: { attachments?: { attachment_type?: string; title?: string; url?: string }[] } } | null)?.details?.attachments;
  return (Array.isArray(list) ? list : []).flatMap((a) => (a.attachment_type === "file" && a.url && /^https:\/\/assets\.publishing\.service\.gov\.uk\/\S+$/.test(a.url) ? [{ title: a.title ?? "", url: a.url }] : []));
}

/** The newest edition of an ONS dataset and its one spreadsheet, from what "<page>/data" answers for the dataset and then for the edition. */
export const onsEdition = (landing: unknown): string | null => (landing as { datasets?: { uri?: string }[] } | null)?.datasets?.[0]?.uri ?? null;
export function onsFile(edition: unknown): string | null {
  const files = ((edition as { downloads?: { file?: string }[] } | null)?.downloads ?? []).map((d) => d.file ?? "").filter((f) => /^[\w.-]+\.xlsx$/i.test(f));
  return files.length === 1 ? files[0] : null;
}

/* ----------------------------------------------------------------- Schools */

/**
 * One of the ONS's local statistics: a line for each area and year. The latest year with a figure for England, and the
 * one straight before it. Exams and attendance weren't counted in some years, so there can be none.
 */
export function localStatistic(csv: string): EnglandFigure {
  const [head, ...lines] = csv.trim().split(/\r?\n/);
  if (head !== "areacd,areanm,period,value") throw new Unread(`unknown headings: "${head.slice(0, 80)}"`);
  const years = new Map<number, Map<string, number>>();
  for (const line of lines) {
    const m = /^([A-Z]\d{8}),(?:"[^"]*"|[^",]*),(\d{4})-0[89]-01\/P1Y,(.*)$/.exec(line);
    const value = plain(m?.[3]);
    if (!m || value === null) continue;
    const id = m[1] === ENGLAND ? ENGLAND : englishCouncil(m[1]);
    if (id) years.set(Number(m[2]), (years.get(Number(m[2])) ?? new Map<string, number>()).set(id, value));
  }
  const first = Math.max(...[...years].filter(([, v]) => v.has(ENGLAND)).map(([y]) => y));
  const [now, then] = [years.get(first), years.get(first - 1)];
  if (!now) throw new Unread("no year with a figure for England");
  const school = (y: number) => `${y}/${String(y + 1).slice(2)}`;
  const before = then?.has(ENGLAND) ? then : undefined;
  const values = new Map([...now].filter(([id]) => id !== ENGLAND).map(([id, v]): [string, EnglandValue] => [id, { now: v, then: before?.get(id) ?? null, beside: "england" }]));
  return together("county", 130, { period: school(first), before: before ? school(first - 1) : null, beside: { england: [now.get(ENGLAND)!, before?.get(ENGLAND) ?? null] } }, values);
}

/* ------------------------------------------------------------------- Roads */

/** "[8] applies to T7, U7 and V7" gives the columns T, U and V, counted from 0, for note 8. */
export function noteColumns(cell: string | undefined, note: string): number[] {
  const list = new RegExp(`\\[${note}\\] applies to ([^[]*)`).exec(flat(cell))?.[1] ?? "";
  return [...list.matchAll(/\b([A-Z]{1,2})\d+\b/g)].map((m) => [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1);
}

/**
 * The share of a kind of road that was worn enough for repairs to be thought about, for each council and England. On A,
 * B and C roads the Government asks for one method. Where a council used another, its figure stands alone: the
 * Government advises against setting it beside other councils' or its own from another year.
 */
export function roadCondition(sheets: Sheet[], name: string): EnglandFigure {
  const t = table(sheets, name, "ONS Area Code");
  const year = (h: string) => Number(/^FYE (\d{4})$/.exec(h)?.[1] ?? NaN);
  const last = t.head.findLastIndex((h) => !Number.isNaN(year(h)));
  if (last < 1 || year(t.head[last - 1]) !== year(t.head[last]) - 1) throw new Unread(`the years in ${name} aren't in order`);
  const notes = column(t.head, "Notes", name);
  const otherWay = sheets.find((s) => s.name === "Notes")?.rows.map((r) => (/using alternative methods/i.test(flat(r[1])) ? /^note (\d+)$/.exec(flat(r[0]))?.[1] : undefined)).find(Boolean);
  let england: [number | null, number | null] = [null, null];
  const values = new Map<string, EnglandValue>();
  for (const r of t.rows) {
    if (flat(r[0]) === ENGLAND) england = [plain(r[last]), plain(r[last - 1])];
    const id = englishCouncil(r[0]);
    if (!id) continue;
    const other = otherWay === undefined ? [] : noteColumns(r[notes], otherWay);
    const now = plain(r[last]);
    if (other.includes(last)) values.set(id, { now, then: null, beside: null, note: "other-method" });
    else if (other.includes(last - 1)) values.set(id, { now, then: null, beside: "england", note: "other-method-before" });
    else values.set(id, { now, then: plain(r[last - 1]), beside: "england" });
  }
  const first = year(t.head[last]) - 1;
  return together("county", 130, { period: yearCode(first), before: yearCode(first - 1), beside: { england } }, values);
}

/* ------------------------------------------------------------------- Waste */

/** Councils that send one figure between two of them, by how the file names them. */
const TOGETHER: [RegExp, string[], EnglandNote][] = [
  [/^Cambridge City and South Cambs/i, ["cambridge", "south-cambridgeshire"], "with-cambridge"],
  [/^Mid Suffolk and Babergh/i, ["mid-suffolk", "babergh"], "with-babergh"],
];

interface Waste {
  tonnes: number;
  recycled: number;
  left: number;
  homes: number;
}

/**
 * The share of household waste recycled, or the kilograms left over for each home. England's own figure counts
 * recycling centres. A council that only collects waste, and leaves the rest to its county or a joint authority, has a
 * figure without them, so it is set beside the councils of its kind that do the same, added up from the tonnages.
 */
export function householdWaste(sheets: Sheet[], what: "recycled" | "left"): EnglandFigure {
  const name = "Table_3";
  const t = table(sheets, name, "Authority type");
  const [year, region, code, council, type] = ["Year", "Region", "ONS code", "Authority", "Authority type"].map((h) => column(t.head, h, name));
  const share = column(t.head, /^Percentage of household waste sent for reuse, recycling or composting/, name);
  const kilos = column(t.head, /^Residual household waste per household/, name);
  const read = (r: string[]) => {
    const v = plain(r[what === "recycled" ? share : kilos]);
    return v === null ? null : what === "recycled" ? 100 * v : v;
  };
  const total = new Map(t.rows.filter((r) => flat(r[region]) === "Total England").map((r) => [flat(r[year]), read(r)]));
  const years = [...total.keys()].sort();
  const [before, period] = years.slice(-2);
  if (!period || Number(period.slice(0, 4)) !== Number(before.slice(0, 4)) + 1) throw new Unread(`no two years for England in ${name}`);

  const rowsOf = (y: string) => t.rows.filter((r) => flat(r[year]) === y);
  const idsOf = (r: string[]): { ids: string[]; note?: EnglandNote } => {
    const both = TOGETHER.find(([named]) => named.test(flat(r[council])));
    if (both) return { ids: both[1], note: both[2] };
    const id = englishCouncil(r[code]);
    return { ids: id ? [id] : [] };
  };
  const then = new Map(rowsOf(before).flatMap((r) => idsOf(r).ids.map((id) => [id, read(r)] as const)));

  // What each kind of collecting council collected and recycled, from the table of tonnages.
  const tonnes = "Table_1";
  const w = table(sheets, tonnes, "JPP order");
  const [wYear, wName, wAll, wRecycled, wLeft] = ["Financial Year", "Local Authority", "Household - total waste (tonnes)", "Household - waste sent for recycling-composting-reuse (tonnes)", "Household - waste not sent for recycling (tonnes)"].map((h) => column(w.head, h, tonnes));
  const group = (id: string): Beside => (KIND.get(id) === "district" ? "district" : KIND.get(id) === "metropolitan" ? "metropolitan-shared" : "london-borough-shared");
  const sums = (y: string) => {
    const kinds = new Map(rowsOf(y).filter((r) => flat(r[type]) === "Collection" && idsOf(r).ids.length).map((r) => [flat(r[council]), { group: group(idsOf(r).ids[0]), kilos: plain(r[kilos]) }]));
    const out = new Map<Beside, Waste>();
    for (const r of w.rows) {
      const k = flat(r[wYear]) === y ? kinds.get(flat(r[wName])) : undefined;
      const [all, recycled, left] = [plain(r[wAll]), plain(r[wRecycled]), plain(r[wLeft])];
      if (!k || !k.kilos || all === null || recycled === null || left === null) continue;
      const s = out.get(k.group) ?? { tonnes: 0, recycled: 0, left: 0, homes: 0 };
      // The file gives no count of homes, but it is what was left over divided by what was left for each home.
      out.set(k.group, { tonnes: s.tonnes + all, recycled: s.recycled + recycled, left: s.left + left, homes: s.homes + (1000 * left) / k.kilos });
    }
    return out;
  };
  const [now, was] = [sums(period), sums(before)];
  const of = (s: Waste | undefined) => (!s ? null : what === "recycled" ? (100 * s.recycled) / s.tonnes : (1000 * s.left) / s.homes);
  const beside: EnglandFigure["beside"] = { england: [total.get(period) ?? null, total.get(before) ?? null] };
  for (const k of now.keys()) beside[k] = [of(now.get(k)), of(was.get(k))];

  const values = new Map<string, EnglandValue>();
  for (const r of rowsOf(period)) {
    const { ids, note } = idsOf(r);
    const collects = flat(r[type]) === "Collection";
    for (const id of ids) values.set(id, { now: read(r), then: then.get(id) ?? null, beside: collects ? group(id) : "england", ...(note ? { note } : collects ? { note: "own-collection" } : {}) });
  }
  return together("district", 280, { period, before, beside }, values);
}

/* ------------------------------------------------------------ Homelessness */

/** A table with one row an area and its headings over several rows above England's. */
function areas(sheets: Sheet[], name: string): { heads: string[][]; rows: string[][] } {
  const { rows } = sheetNamed(sheets, name);
  const at = rows.findIndex((r) => flat(r[0]) === ENGLAND);
  if (at < 0) throw new Unread(`no row for England in ${name}`);
  return { heads: rows.slice(0, at).map((r) => r.map(flat)), rows: rows.slice(at) };
}

/** The first column headed so in any of the rows above. */
function columnIn(heads: string[][], wanted: RegExp, name: string): number {
  const found = heads.map((h) => h.findIndex((c) => wanted.test(c))).filter((i) => i > 0);
  if (!found.length) throw new Unread(`no column "${wanted.source}" in ${name}`);
  return Math.min(...found);
}

/** Fewer households than this, and one of them would move the share by five points or more. */
const FEW = 20;

function endings(sheets: Sheet[], name: "P1" | "R1"): Map<string, number | null> {
  const t = areas(sheets, name);
  const duty = name === "P1" ? "prevention" : "relief";
  const all = columnIn(t.heads, new RegExp(`^(Total number of )?households (whose|where) ${duty} duty ended`, "i"), name);
  const housed = columnIn(t.heads, /secured accommodation for 6(\+| or more) months/i, name);
  return new Map(
    t.rows.flatMap((r): [string, number | null][] => {
      const id = flat(r[0]) === ENGLAND ? ENGLAND : englishCouncil(r[0]);
      const [n, of] = [plain(r[housed]), plain(r[all])];
      return id ? [[id, n === null || of === null || of < FEW ? null : (100 * n) / of]] : [];
    }),
  );
}

/** How many of every 100 households the council had to help were found, or kept, a home, in the year and the one before. */
export function homelessnessEnded(now: Sheet[], then: Sheet[] | null, name: "P1" | "R1", period: string, before: string | null): EnglandFigure {
  const [a, b] = [endings(now, name), then ? endings(then, name) : null];
  const values = new Map([...a].filter(([id]) => id !== ENGLAND).map(([id, v]): [string, EnglandValue] => [id, { now: v, then: b?.get(id) ?? null, beside: "england" }]));
  return together("district", 230, { period, before: b ? before : null, beside: { england: [a.get(ENGLAND) ?? null, b?.get(ENGLAND) ?? null] } }, values);
}

function inTemporary(sheets: Sheet[]): Map<string, number | null> {
  const t = areas(sheets, "TA1");
  const rate = columnIn(t.heads, /households in TA\b.*\(?per \(?(thousand|000s)\)?/i, "TA1");
  return new Map(
    t.rows.flatMap((r): [string, number | null][] => {
      const id = flat(r[0]) === ENGLAND ? ENGLAND : englishCouncil(r[0]);
      return id ? [[id, plain(r[rate])]] : [];
    }),
  );
}

/** Households in temporary housing for every 1,000 in the area, on the last day of a quarter and a year before. */
export function temporaryHousing(now: Sheet[], then: Sheet[] | null, period: string, before: string | null): EnglandFigure {
  const [a, b] = [inTemporary(now), then ? inTemporary(then) : null];
  const values = new Map([...a].filter(([id]) => id !== ENGLAND).map(([id, v]): [string, EnglandValue] => [id, { now: v, then: b?.get(id) ?? null, beside: "england" }]));
  return together("district", 230, { period, before: b ? before : null, beside: { england: [a.get(ENGLAND) ?? null, b?.get(ENGLAND) ?? null] } }, values);
}

const QUARTER_ENDS: Record<string, string> = { March: "0331", June: "0630", September: "0930", December: "1231" };

/** The council tables on the homelessness page: the newest year and quarter, each with the one a year before it. A table is listed again when it is revised, and in an accessible layout. */
export function homelessnessFiles(files: GovukFile[]): Record<"year" | "yearBefore" | "quarter" | "quarterBefore", { url: string; period: string } | null> {
  const found = files.flatMap((f): { kind: "year" | "quarter"; period: string; url: string }[] => {
    const about = /^Detailed local authority level tables: (.*)$/i.exec(flat(f.title))?.[1] ?? "";
    const year = /^financial year (\d{4})-(\d{2})\b/i.exec(about);
    const quarter = /^[A-Z][a-z]+ to ([A-Z][a-z]+) (\d{4})\b/.exec(about);
    if (year) return [{ kind: "year", period: `${year[1]}-${year[2]}`, url: f.url }];
    return quarter && QUARTER_ENDS[quarter[1]] ? [{ kind: "quarter", period: `${quarter[2]}${QUARTER_ENDS[quarter[1]]}`, url: f.url }] : [];
  });
  const newest = (kind: "year" | "quarter") => found.filter((f) => f.kind === kind).sort((a, b) => b.period.localeCompare(a.period))[0] ?? null;
  const earlier = (f: (typeof found)[number] | null) => {
    if (!f) return null;
    const first = Number(f.period.slice(0, 4)) - 1;
    const period = f.kind === "year" ? yearCode(first) : `${first}${f.period.slice(4)}`;
    return found.find((x) => x.kind === f.kind && x.period === period) ?? null;
  };
  const [year, quarter] = [newest("year"), newest("quarter")];
  return { year, yearBefore: earlier(year), quarter, quarterBefore: earlier(quarter) };
}

/* ---------------------------------------------- What people who use it said */

/** One measure of the adult social care outcomes over time: how satisfied people were, with how far out each council's figure could be. */
export function careSatisfaction(sheets: Sheet[], name: "Table_1d" | "Table_1e"): EnglandFigure {
  const t = table(sheets, name, "ONS area code");
  const title = flat(sheetNamed(sheets, name).rows[0]?.[0]);
  if (!/overall satisfaction/i.test(title)) throw new Unread(`${name} isn't about satisfaction: "${title.slice(0, 80)}"`);
  const code = column(t.head, "ONS area code", name);
  const england = t.rows.find((r) => flat(r[code]) === ENGLAND);
  // The carers' survey is every two years, so the years in between hold no figure.
  const years = t.head.flatMap((h, i) => {
    const y = /^(\d{4}) to \d{4} - outcome$/.exec(h);
    return y && plain(england?.[i]) !== null ? [{ first: Number(y[1]), at: i }] : [];
  });
  const [was, now] = years.sort((a, b) => a.first - b.first).slice(-2);
  if (!now) throw new Unread(`no two years for England in ${name}`);
  const margin = column(t.head, `${now.first} to ${now.first + 1} - margin of error`, name);
  const values = new Map<string, EnglandValue>();
  for (const r of t.rows) {
    const id = englishCouncil(r[code]);
    if (!id) continue;
    const out = plain(r[margin]);
    values.set(id, { now: plain(r[now.at]), then: plain(r[was.at]), beside: "england", ...(out === null ? {} : { margin: out }) });
  }
  return together("county", 130, { period: yearCode(now.first), before: yearCode(was.first), beside: { england: [plain(england?.[now.at]), plain(england?.[was.at])] } }, values);
}

const middle = (list: number[]): number | null => {
  const s = [...list].sort((a, b) => a - b);
  return s.length ? (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2 : null;
};

/**
 * The Regulator of Social Housing's figures for councils that own 1,000 homes or more: how many tenants are satisfied,
 * or how many homes fall short of the Decent Homes Standard. Set beside the council landlord in the middle, which is
 * the regulator's own way of giving them. A council that isn't on the list isn't here either.
 */
export function landlords(sheets: Sheet[], what: "satisfied" | "not-decent", period: string): EnglandFigure & { unmatched: string[] } {
  const name = what === "satisfied" ? "TSM26_LCRA_Perception" : "TSM26_Management_Info";
  const t = table(sheets, name, "Landlord name");
  const type = column(t.head, "Landlord type", name);
  const at = column(t.head, what === "satisfied" ? /satisfied with the overall service provided by their landlord \(TP01\)$/ : /do not meet the Decent Homes Standard \(RP01\)/, name);
  const margin = what === "satisfied" ? column(t.head, /^Estimated margin of error/, name) : -1;
  const find = councilMatcher(ENGLISH.filter((c) => c.kind !== "county"));
  const councils: Record<string, EnglandValue> = {};
  const unmatched: string[] = [];
  for (const r of t.rows) {
    if (flat(r[type]) !== "LA") continue;
    const id = find(flat(r[0]))?.id;
    if (!id) {
      unmatched.push(flat(r[0]));
      continue;
    }
    const out = margin < 0 ? null : plain(r[margin]);
    councils[id] = { now: plain(r[at]), then: null, beside: "landlord", ...(out === null ? {} : { margin: out }) };
  }
  const shares = Object.values(councils).flatMap((v) => (v.now === null ? [] : [v.now]));
  if (shares.length < 120) throw new Unread(`only ${shares.length} councils have a figure`);
  return { period, before: null, beside: { landlord: [middle(shares), null] }, councils, unmatched };
}

/* ---------------------------------------------------------------- Spending */

/** People living in each council's area, by council, from the ONS's estimates. */
export function population(sheets: Sheet[]): Map<string, number> {
  const sheet = sheets.find((s) => /^MYE2 - Persons$/i.test(s.name));
  if (!sheet) throw new Unread("no sheet of people by area");
  const t = table([sheet], sheet.name, "Code");
  const all = column(t.head, "All ages", sheet.name);
  const people = new Map(t.rows.flatMap((r): [string, number][] => {
    const id = englishCouncil(r[0]);
    const n = plain(r[all]);
    return id && n ? [[id, n]] : [];
  }));
  if (people.size < ENGLISH.length) throw new Unread(`only ${people.size} councils have a population`);
  return people;
}

/**
 * Pounds spent for each person on some lines of a yearly return, beside all the councils of the same kind that sent
 * theirs in. A return that hadn't arrived is a gap, and so is a council with nothing at all on any of the lines.
 */
export function spendingPerPerson(sheet: Sheet, tier: Tier, lines: string[], people: Map<string, number>): EnglandFigure {
  const t = table([sheet], sheet.name, "ONS Code");
  const code = column(t.head, "ONS Code", sheet.name);
  const first = /_(\d{4})(\d{2})$/.exec(sheet.name);
  if (!first) throw new Unread(`no year in the name "${sheet.name}"`);
  /** One kind of column added up over the lines. A line left blank is a gap in the whole sum. */
  const sum = (what: string) => {
    const at = lines.map((line) => column(t.head, new RegExp(`^${line.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} ?-? ?${what}`), sheet.name));
    return (r: string[]) => at.reduce<number | null>((all, i) => (all === null || plain(r[i]) === null ? null : all + plain(r[i])!), 0);
  };
  const [after, before] = [sum("Net Current Expenditure"), sum("Total Expenditure")];
  const spent = new Map<string, { net: number; gross: number }>();
  /** Every one of these councils does this work, so a return with nothing in it is a gap and not a spending of nothing. */
  const empty = new Set<string>();
  for (const r of t.rows) {
    const id = englishCouncil(r[code]);
    if (!id || spent.has(id)) continue;
    const [net, gross] = [after(r), before(r)];
    if (net === 0 && gross === 0) empty.add(id);
    else if (net !== null && gross !== null) spent.set(id, { net, gross });
  }
  const mine = runs(tier);
  const kinds = new Map<Beside, { pounds: number; people: number }>();
  // The City of London is far smaller and richer than the boroughs, so it is no part of their figure.
  for (const id of mine) {
    const n = spent.get(id);
    const kind = KIND.get(id) as Beside;
    if (!n || kind === "city-corporation") continue;
    const s = kinds.get(kind) ?? { pounds: 0, people: 0 };
    kinds.set(kind, { pounds: s.pounds + 1000 * n.net, people: s.people + people.get(id)! });
  }
  const beside: EnglandFigure["beside"] = {};
  for (const [kind, s] of kinds) beside[kind] = [s.pounds / s.people, null];
  if (beside["london-borough"]) beside["city-corporation"] = beside["london-borough"];
  const values = new Map(mine.map((id): [string, EnglandValue] => {
    const n = spent.get(id);
    const each = (thousands: number) => (1000 * thousands) / people.get(id)!;
    const beside = KIND.get(id) as Beside;
    return [id, n ? { now: each(n.net), then: null, beside, gross: each(n.gross) } : { now: null, then: null, beside, ...(empty.has(id) ? { note: "nothing-entered" } : {}) }];
  }));
  return together(tier, tier === "county" ? 130 : 270, { period: `${first[1]}-${first[2]}`, before: null, beside }, values);
}
