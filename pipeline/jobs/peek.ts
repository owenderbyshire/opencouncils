/**
 * Prints the start of each URL given, to the run's log, so a parser can be written for a source the build
 * environment can't reach. Changes nothing. A spreadsheet (.ods or .xlsx) is printed sheet by sheet: each sheet's name, size and
 * first rows, cells separated by " | ". A zip of text files is printed file by file: each file's name and first lines (--file limits
 * it to the files whose names hold that text).
 *
 *   pnpm pipeline peek --urls https://example.org/a.csv,https://example.org/b.json [--chars 3000] [--rows 12] [--file ward]
 */
import { strFromU8, unzipSync } from "fflate";
import { fetchBytes, fetchText } from "../lib/http";
import type { Job } from "../lib/job";
import { readOds, type Sheet } from "../lib/ods";
import { readXlsx } from "../lib/xlsx";
import { argNumber, argString } from "../lib/util";

export const peekJob: Job = {
  name: "peek",
  description: "Prints the start of the given URLs to the log (no changes)",
  async run(ctx) {
    const urls = (argString(ctx.args, "urls") ?? "").split(/[\s,]+/).map((u) => u.replace(/^["']|["']$/g, "")).filter(Boolean);
    const chars = argNumber(ctx.args, "chars") ?? 3000;
    const rowsShown = argNumber(ctx.args, "rows") ?? 12;
    const only = (argString(ctx.args, "file") ?? "").toLowerCase();
    for (const url of urls) {
      if (/\.zip($|\?)/i.test(url)) {
        const b = await fetchBytes(url, { timeoutMs: 120_000 });
        if (!b.ok) {
          ctx.log(`=== ${url}\nfailed: ${b.error}\n=== end`);
          continue;
        }
        const names: string[] = [];
        const files = unzipSync(b.bytes, {
          filter: (f) => {
            names.push(`${f.name} (${f.originalSize})`);
            return /\.(csv|txt)$/i.test(f.name) && f.name.toLowerCase().includes(only);
          },
        });
        const text = Object.entries(files)
          .map(([name, bytes]) => `--- ${name}\n${strFromU8(bytes.subarray(0, 20_000)).split(/\r?\n/).slice(0, rowsShown).map((l) => l.slice(0, 900)).join("\n")}`)
          .join("\n");
        ctx.log(`=== ${url}\n${b.bytes.length} bytes: ${names.join(", ")}\n${text}\n=== end`);
        continue;
      }
      if (/\.(ods|xlsx)($|\?)/i.test(url)) {
        const b = await fetchBytes(url);
        if (!b.ok) {
          ctx.log(`=== ${url}\nfailed: ${b.error}\n=== end`);
          continue;
        }
        // A site can answer a spreadsheet's address with a web page (a moved file, a robot check): print that instead of stopping.
        let sheets: Sheet[];
        try {
          sheets = /\.xlsx($|\?)/i.test(url) ? readXlsx(b.bytes) : readOds(b.bytes);
        } catch {
          ctx.log(`=== ${url}\nnot a spreadsheet: ${b.bytes.length} bytes\n${new TextDecoder().decode(b.bytes.slice(0, chars))}\n=== end`);
          continue;
        }
        const text = sheets
          .map((s) => `--- sheet "${s.name}": ${s.rows.length} rows\n${s.rows.slice(0, rowsShown).map((r) => r.join(" | ").slice(0, 600)).join("\n")}`)
          .join("\n");
        ctx.log(`=== ${url}\n${b.bytes.length} bytes, ${sheets.length} sheets\n${text}\n=== end`);
        continue;
      }
      const r = await fetchText(url, { retries: 1, timeoutMs: 30_000, fresh: true });
      ctx.log(`=== ${url}\n${r.ok ? `${r.text.length} chars\n${r.text.slice(0, chars)}` : `failed: ${r.error}`}\n=== end`);
    }
  },
};
