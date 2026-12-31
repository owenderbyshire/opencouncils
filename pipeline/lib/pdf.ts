/**
 * Text from a PDF, laid out as on the page, using poppler's `pdftotext`
 * (installed on the pipeline's runners; `apt-get install poppler-utils`).
 */
import { spawn } from "node:child_process";
import { readableDigits } from "../../src/lib/readable-digits";

/** The longest that reading one document may take. */
const MOST_MS = 120_000;
/** The most text that one may come to. A drawing is set out with blanks: a made-up one, a single page with 5,000 small labels, came to 93 MB. */
const MOST_BYTES = 100_000_000;

/**
 * `within`: only what is printed in the first so many points across the page, for a table whose last column would otherwise
 * run into the one before it. `places`: every word with where it is on its page, in place of the text.
 */
export function pdfText(bytes: Uint8Array, opts: { layout?: boolean; within?: number; places?: boolean } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    // Layout keeps table columns apart; without it, two-column prose reads in order.
    const p = spawn("pdftotext", [...(opts.places ? ["-bbox"] : opts.layout === false ? [] : ["-layout"]), ...(opts.within ? ["-x", "0", "-y", "0", "-W", String(Math.floor(opts.within)), "-H", "5000"] : []), "-enc", "UTF-8", "-", "-"], { timeout: MOST_MS, killSignal: "SIGKILL" });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let size = 0;
    p.stdout.on("data", (d: Buffer) => {
      size += d.length;
      if (size > MOST_BYTES) p.kill("SIGKILL");
      else out.push(d);
    });
    p.stderr.on("data", (d: Buffer) => err.push(d));
    // It was stopped before it had taken in the whole file. How it ended says so.
    p.stdin.on("error", () => {});
    p.on("error", (e) =>
      reject(new Error(`pdftotext unavailable: ${e.message}`)),
    );
    p.on("close", (code, signal) =>
      code === 0
        ? resolve(readableDigits(Buffer.concat(out).toString("utf8")))
        : reject(
            new Error(
              signal
                ? `pdftotext was stopped after ${size} bytes of text (${signal})`
                : `pdftotext exited ${code}: ${Buffer.concat(err).toString().slice(0, 200)}`,
            ),
          ),
    );
    p.stdin.end(Buffer.from(bytes));
  });
}

/**
 * A document's text without the blanks at the ends of its lines. Goes through each line once, from its end. `-layout` sets out a page with
 * blanks, and on a drawing or a map tens of thousands of them can stand in front of a single word: a rule such as /[ \t]+\n/ starts again
 * from each, and one such document could keep a run busy for minutes.
 */
export function withoutTrailingBlanks(text: string): string {
  const lines = text.split("\n");
  // Nothing ends the last one, so it stays as it is.
  for (let i = 0; i < lines.length - 1; i++) {
    const line = lines[i];
    let end = line.length;
    while (end > 0 && (line[end - 1] === " " || line[end - 1] === "\t")) end--;
    if (end < line.length) lines[i] = line.slice(0, end);
  }
  return lines.join("\n");
}
