/**
 * Reads an OpenDocument spreadsheet (.ods), the format gov.uk publishes its
 * statistics tables in: each sheet as rows of cell text. An .ods file is a zip
 * with the sheets in content.xml. Repeated empty cells and rows, which pad a
 * sheet out to its full width and height, are cut short.
 */
import { strFromU8, unzipSync } from "fflate";

export interface Sheet {
  name: string;
  rows: string[][];
}

/** A run of repeated blank cells or rows longer than this is padding, not data. */
const MAX_BLANK_REPEAT = 50;

const decode = (s: string) =>
  s
    .replace(/<text:s(?: text:c="(\d+)")?\/>/g, (_, n) => " ".repeat(Number(n ?? 1)))
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();

function cells(row: string): string[] {
  const out: string[] = [];
  for (const m of row.matchAll(/<table:(?:covered-)?table-cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g)) {
    const repeat = Number(/table:number-columns-repeated="(\d+)"/.exec(m[1])?.[1] ?? 1);
    // A cell's text is its paragraphs; a number with no text falls back to its stored value.
    const paragraphs = [...(m[2] ?? "").matchAll(/<text:p\b[^>]*>([\s\S]*?)<\/text:p>/g)].map((p) => decode(p[1]));
    const text = paragraphs.join("\n") || /office:value="([^"]*)"/.exec(m[1])?.[1] || "";
    const n = text ? repeat : Math.min(repeat, MAX_BLANK_REPEAT);
    for (let i = 0; i < n; i += 1) out.push(text);
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}

/** Every sheet in the file, as rows of text. Trailing blank cells and rows are dropped. */
export function readOds(bytes: Uint8Array): Sheet[] {
  const files = unzipSync(bytes, { filter: (f) => f.name === "content.xml" });
  const xml = files["content.xml"] ? strFromU8(files["content.xml"]) : "";
  const sheets: Sheet[] = [];
  for (const t of xml.matchAll(/<table:table\b([^>]*)>([\s\S]*?)<\/table:table>/g)) {
    const name = decode(/table:name="([^"]*)"/.exec(t[1])?.[1] ?? "");
    const rows: string[][] = [];
    for (const r of t[2].matchAll(/<table:table-row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/table:table-row>)/g)) {
      const repeat = Number(/table:number-rows-repeated="(\d+)"/.exec(r[1])?.[1] ?? 1);
      const row = cells(r[2] ?? "");
      const n = row.length ? repeat : Math.min(repeat, MAX_BLANK_REPEAT);
      for (let i = 0; i < n; i += 1) rows.push(row);
    }
    while (rows.length && !rows[rows.length - 1].length) rows.pop();
    sheets.push({ name, rows });
  }
  return sheets;
}
