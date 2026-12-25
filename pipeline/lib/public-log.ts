/**
 * What reaches a job's log. This repository is public, so its run logs are too, and so are the notes on each run's page.
 * A job prints counts, councils, dates, record numbers and the addresses of public pages: never a page's words, a title,
 * a row, anyone's name or where someone lives (tests/public-logs.test.ts). `page-outline` shows how a page or a document
 * is laid out, with its words masked. The one exception is the start of a reply that refuses us, which says why.
 */

const EMAIL = /[\w.+'-]+@[\w-]+(?:\.[\w-]+)+/g;
/** With a hyphen too, as an address made into part of a web address has one. */
const POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?[\s-]*\d[ABD-HJLNP-UW-Z]{2}\b/gi;
/** A number as people write one: 0 or +44, then nine or ten figures with spaces, hyphens or brackets among them. */
const PHONE = /(?<![\w./-])(?:\+44[\s-]?\(?0?\)?|\(?0)\d(?:[\s()-]{0,2}\d){8,9}(?![\w/-])/g;

/**
 * The last check on every line, for what a job didn't mean to print: an error can hold the values of the query that
 * failed or the start of a reply that could not be read, and a note can hold a postcode, an email address or a
 * telephone number.
 */
export function publicLine(line: string): string {
  return line
    .replace(/\bparams: [\s\S]*/, "params: left out")
    .replace(/(Unexpected token [^,]*, )[\s\S]*?( is not valid JSON)/g, "$1…$2")
    .replace(EMAIL, "[email address]")
    .replace(POSTCODE, "[postcode]")
    .replace(PHONE, "[telephone number]");
}

/**
 * How often each wording comes up, most often first. One seen fewer than ten times can be about a single case, so those
 * are only counted.
 */
export function commonWordings(said: Iterable<readonly [wording: string, times: number]>, least = 10): string {
  const times = new Map<string, number>();
  for (const [w, n] of said) times.set(w, (times.get(w) ?? 0) + n);
  const shown = [...times].filter(([, n]) => n >= least).sort((a, b) => b[1] - a[1]).map(([w, n]) => `${w}: ${n}`);
  const rare = [...times.values()].filter((n) => n < least);
  if (rare.length) shown.push(`${rare.length} wordings seen fewer than ${least} times each: ${rare.reduce((a, b) => a + b, 0)}`);
  return shown.join("; ") || "none";
}

/** Why something failed. A failed query's message holds the rows it was saving, so only the database's own reason is given, without the value it quotes. */
export function forPublicLog(err: unknown): string {
  if (!(err instanceof Error)) return publicLine(String(err).slice(0, 500));
  if (/^Failed query/.test(err.message)) {
    const cause = err.cause as { code?: string; message?: string } | undefined;
    return publicLine(`Failed query: ${cause?.code ?? "no code"} ${(cause?.message ?? "").replace(/: "[\s\S]*/, ': "…"').slice(0, 200)}`);
  }
  return publicLine(err.stack ?? err.message);
}
