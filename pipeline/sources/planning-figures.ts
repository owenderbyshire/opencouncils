/**
 * Each nation's own count of planning decisions by planning authority, for the planning guide: England's PS2 open data
 * (quarterly, the latest four quarters), the Welsh Government's quarterly survey, and the Department for
 * Infrastructure's yearly dataset for Northern Ireland, one row an application, from OpenDataNI. All under the Open
 * Government Licence. Scotland's figures sit behind a bot check, so Scotland is a gap. The nations count different
 * things over different years: never set one nation's figures beside another's.
 */
import { parseCsv } from "./statswales";
import type { Sheet } from "./ods";

/** Approved, refused. */
export type Pair = [number, number];
export type AuthorityFigures = {
  name: string;
  /** Our id for the council, or one made from the name for a national park or development corporation. */
  id?: string;
  /** Every kind of application. */
  all: Pair;
  /** Home extensions and alterations. */
  hh: Pair;
  /** Schemes of one to nine homes. Northern Ireland: new homes other than major schemes. */
  nh: Pair;
  /** Schemes of ten homes or more. Northern Ireland: major housing schemes. */
  mj: Pair;
  /** Changes of use. Wales doesn't count them apart. */
  cu?: Pair;
  /** Decisions within the legal limit, within a longer one agreed with the applicant, and late. */
  time?: [number, number, number];
};

const total = (cells: (string | undefined)[]): number | null =>
  cells.reduce<number | null>((n, c) => (n === null || !/^[\d,]+$/.test((c ?? "").trim()) ? null : n + Number(c!.replace(/,/g, ""))), 0);

function group<T>(rows: T[], by: (r: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) (out.get(by(r)) ?? out.set(by(r), []).get(by(r))!).push(r);
  return out;
}

/** Only authorities with all four quarters: a year with a quarter missing would read as a quieter council. */
export function parsePs2(text: string): { period: string; authorities: AuthorityFigures[]; gaps: string[] } {
  const all = parseCsv(text);
  const at = all.findIndex((r) => r[1] === "LPANM");
  if (at < 0) return { period: "", authorities: [], gaps: [] };
  const head = all[at];
  const authorities: AuthorityFigures[] = [];
  const gaps: string[] = [];
  for (const [name, rows] of group(all.slice(at + 1).filter((r) => r[1] && r[3]), (r) => r[1].trim())) {
    const sum = (col: string) => (head.includes(col) ? total(rows.map((r) => r[head.indexOf(col)])) : null);
    const pair = (kind: string): Pair | null => {
      const [a, b] = [sum(`Total granted; ${kind} (all)`), sum(`Total refused; ${kind} (all)`)];
      return a === null || b === null ? null : [a, b];
    };
    const [every, hh, nh, mj, cu] = ["grand total", "(other) householder developments", "minor dwellings", "major dwellings", "(other) change of use"].map(pair);
    const [made, soon, agreed, met] = ["Total decisions; grand total (excluding PAs)", "Total decisions in time; grand total (excluding PAs)", "Total decisions; grand total (PAs only)", "Total decisions in time; grand total (PAs only)"].map(sum);
    if (rows.length !== 4 || !every || !hh || !nh || !mj || !cu || made === null || soon === null || agreed === null || met === null) gaps.push(name);
    else authorities.push({ name, all: every, hh, nh, mj, cu, time: [soon, met, made - soon + agreed - met] });
  }
  return { period: all[at - 1]?.[0] ?? "", authorities, gaps };
}

/** The four quarters of `year` ("2025-26") from a release's "Data" sheet. */
export function parseWelshSurvey(sheets: Sheet[], year: string): { authorities: AuthorityFigures[]; gaps: string[] } {
  const data = sheets.find((s) => s.name.toLowerCase() === "data");
  const authorities: AuthorityFigures[] = [];
  const gaps: string[] = [];
  if (!data) return { authorities, gaps };
  const head = data.rows[0].map((h) => h.trim());
  const at = (r: string[], c: string) => r[head.indexOf(c)];
  for (const [name, every] of group(data.rows.slice(1).filter((r) => at(r, "Authority")?.trim() && /^Q[1-4]$/.test(at(r, "Quarter") ?? "")), (r) => at(r, "Authority").trim())) {
    const rows = every.filter((r) => at(r, "Year") === year);
    const pair = (kind: string): Pair | null => {
      const [a, b] = [total(rows.map((r) => at(r, `Appd${kind}`))), total(rows.map((r) => at(r, `Refd${kind}`)))];
      return a === null || b === null ? null : [a, b];
    };
    const [t, hh, nh, mj] = ["Tot", "MinHou", "MinDw", "MajDw"].map(pair);
    if (rows.length !== 4 || !t || !hh || !nh || !mj || !t[0]) gaps.push(name);
    else authorities.push({ name, all: t, hh, nh, mj });
  }
  return { authorities, gaps };
}

/** Decisions the 11 councils made in the year, counted from the yearly dataset. */
export function parseNiDataset(text: string): AuthorityFigures[] {
  const [head, ...rows] = parseCsv(text);
  const col = (r: string[], c: string) => (r[head.findIndex((h) => h.replace(/^\uFEFF/, "").trim() === c)] ?? "").trim();
  const out: AuthorityFigures[] = [];
  for (const [name, mine] of group(rows.filter((r) => /^N\d+$/.test(col(r, "LPA19CD")) && !/strategic planning/i.test(col(r, "Authority"))), (r) => col(r, "Authority"))) {
    const pair = (f: (r: string[]) => boolean): Pair => {
      const these = mine.filter(f);
      return [these.filter((r) => col(r, "Decision_Withdrawal") === "Approved").length, these.filter((r) => col(r, "Decision_Withdrawal") === "Refused").length];
    };
    const homes = (r: string[]) => /single (urban|rural) dwellings|housing developments/i.test(col(r, "HousingType"));
    out.push({
      name,
      all: pair(() => true),
      hh: pair((r) => /extensions and alterations/i.test(col(r, "HousingType"))),
      nh: pair((r) => homes(r) && col(r, "Classification") !== "Major"),
      mj: pair((r) => homes(r) && col(r, "Classification") === "Major"),
      cu: pair((r) => /^change of use$/i.test(col(r, "StatsCategory"))),
    });
  }
  return out;
}

/** The nation's own total: the sum of its authorities. */
export function addUp(list: AuthorityFigures[]): Omit<AuthorityFigures, "name"> {
  const pair = (k: "all" | "hh" | "nh" | "mj"): Pair => [list.reduce((n, a) => n + a[k][0], 0), list.reduce((n, a) => n + a[k][1], 0)];
  const out: Omit<AuthorityFigures, "name"> = { all: pair("all"), hh: pair("hh"), nh: pair("nh"), mj: pair("mj") };
  if (list.length && list.every((a) => a.cu)) out.cu = [list.reduce((n, a) => n + a.cu![0], 0), list.reduce((n, a) => n + a.cu![1], 0)];
  if (list.length && list.every((a) => a.time)) out.time = [0, 1, 2].map((i) => list.reduce((n, a) => n + a.time![i], 0)) as [number, number, number];
  return out;
}
