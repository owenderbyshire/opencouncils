/**
 * Planning appeals decided in England, counted by council from the Planning Inspectorate's casework database (Open
 * Government Licence). Only appeals about a refusal or a missed deadline that the inspector allowed or dismissed are
 * counted: ones that were withdrawn or turned away say nothing about the council's decision. Names, addresses and
 * agents in the file are not kept.
 */
import type { Sheet } from "../lib/ods";

/** Allowed, dismissed. A split decision counts as neither. */
export type AppealPair = [allowed: number, dismissed: number];
/** `code` is the authority's official code as the file gives it. Now and then it is blank or mistyped. */
export type CouncilAppeals = { name: string; code: string; homes: AppealPair; others: AppealPair };

/** Excel keeps a date as days since 30 December 1899. */
export const excelDay = (cell: string): string | null => (/^\d{5}(\.\d+)?$/.test(cell) ? new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(cell)) * 86_400_000).toISOString().slice(0, 10) : null);

/** The sheet and row that hold the column names. */
export function appealTable(sheets: Sheet[]): { head: string[]; rows: string[][] } {
  for (const s of sheets) {
    const at = s.rows.slice(0, 10).findIndex((r) => r.includes("LPA Name") && r.includes("Decision Date"));
    if (at >= 0) return { head: s.rows[at], rows: s.rows.slice(at + 1) };
  }
  throw new Error("the casework database has no sheet with LPA Name and Decision Date");
}

export function countAppeals(sheets: Sheet[], from: string, to: string): CouncilAppeals[] {
  const { head, rows } = appealTable(sheets);
  const col = (name: string) => {
    const i = head.indexOf(name);
    if (i < 0) throw new Error(`the casework database has no "${name}" column`);
    return i;
  };
  const c = { kind: col("Type of Casework"), name: col("LPA Name"), code: col("ONS Local Authority Code"), day: col("Decision Date"), decision: col("Decision") };
  const out = new Map<string, CouncilAppeals>();
  for (const r of rows) {
    const kind = r[c.kind] ?? "";
    const homes = /householder/i.test(kind);
    if (!homes && !/^planning appeal/i.test(kind)) continue;
    const day = excelDay(r[c.day] ?? "");
    if (!day || day < from || day > to) continue;
    const said = (r[c.decision] ?? "").trim().toLowerCase();
    const at = /^allowed/.test(said) ? 0 : /^dismissed/.test(said) ? 1 : null;
    if (at === null) continue;
    const name = (r[c.name] ?? "").trim();
    if (!name) continue;
    const code = (r[c.code] ?? "").trim();
    const mine = out.get(name + code) ?? { name, code, homes: [0, 0], others: [0, 0] };
    mine[homes ? "homes" : "others"][at]++;
    out.set(name + code, mine);
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}
