/**
 * Reads an Excel workbook (.xlsx), the format the Welsh and Scottish
 * Governments publish their council tax tables in: each sheet as rows of cell
 * text, the same shape as `readOds` gives. An .xlsx file is a zip: the sheet
 * names are in xl/workbook.xml, their files in xl/_rels/workbook.xml.rels,
 * and text cells point into xl/sharedStrings.xml. Numbers come as stored, so
 * a figure shown as "1,234.50" reads "1234.5".
 */
import { strFromU8, unzipSync } from "fflate";
import type { Sheet } from "./ods";

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, "&");

/** The text of a string item or inline string: its runs joined, without the phonetic guides some files carry. */
const textOf = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join("").trim();

/** "C7" gives 2: the column's place, counted from 0. */
function columnOf(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** A run of blank rows longer than this is padding, not data. */
const MAX_BLANK_ROWS = 50;

/** Every visible sheet in the workbook, in its order, as rows of text. Trailing blank cells and rows are dropped. */
export function readXlsx(bytes: Uint8Array): Sheet[] {
  const files = unzipSync(bytes, { filter: (f) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(f.name) });
  const file = (name: string) => (files[name] ? strFromU8(files[name]) : "");
  const shared = [...file("xl/sharedStrings.xml").matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g)].map((m) => textOf(m[1] ?? ""));
  const targets = new Map([...file("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b([^>]*)\/?>/g)].map((m) => [/\bId="([^"]*)"/.exec(m[1])?.[1] ?? "", /\bTarget="([^"]*)"/.exec(m[1])?.[1] ?? ""]));
  const sheets: Sheet[] = [];
  for (const s of file("xl/workbook.xml").matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const name = decode(/\bname="([^"]*)"/.exec(s[1])?.[1] ?? "");
    const target = targets.get(/\br:id="([^"]*)"/.exec(s[1])?.[1] ?? "");
    if (!target || /\bstate="(hidden|veryHidden)"/.test(s[1])) continue;
    const xml = file(`xl/${target.replace(/^\/?(xl\/)?/, "")}`);
    const rows: string[][] = [];
    for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const at = Number(/\br="(\d+)"/.exec(r[1])?.[1] ?? rows.length + 1) - 1;
      if (at - rows.length > MAX_BLANK_ROWS) break;
      while (rows.length < at) rows.push([]);
      const row: string[] = [];
      for (const c of (r[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = /\br="([A-Z]+\d+)"/.exec(c[1])?.[1];
        const col = ref ? columnOf(ref) : row.length;
        const type = /\bt="([^"]*)"/.exec(c[1])?.[1];
        const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1] ?? "";
        const text = type === "s" ? (shared[Number(v)] ?? "") : type === "inlineStr" ? textOf(c[2] ?? "") : decode(v).trim();
        if (!text) continue;
        while (row.length < col) row.push("");
        row[col] = text;
      }
      rows.push(row);
    }
    while (rows.length && !rows[rows.length - 1].length) rows.pop();
    sheets.push({ name, rows, links: {} });
  }
  return sheets;
}
