/**
 * The Local Government and Social Care Ombudsman's yearly figures for each council in England, from its public page about
 * that council: complaints dealt with, investigated and upheld, and whether the council did what it was told to. Its
 * spreadsheets sit in a folder its robots file closes (/assets/attach/), so they are never read. Its copyright page
 * allows reuse, reproduced accurately, with the source named.
 *
 * Scotland's ombudsman answers with a bot check, so nothing is read from it. Northern Ireland's map of complaints counts
 * them by where the person complaining lives, not by the council complained about, so it is not used. Wales's figures
 * come from its ombudsman's letters (pipeline/sources/ombudsman-letters.ts).
 */
import { htmlToText } from "../lib/text";

export const LGO = "https://www.lgo.org.uk";
/** The names the ombudsman's own map of councils uses. */
export const LGO_COUNCILS = `${LGO}/js/councils.js`;

export interface OmbudsmanFigures {
  /** The year the figures cover, as dates. */
  from: string;
  to: string;
  /** Every complaint and enquiry dealt with, then the three things that happened to them. They add up. */
  dealtWith: number;
  notForUs: number;
  closed: number;
  investigated: number;
  /** Of those investigated, how many the ombudsman upheld. */
  upheld: number;
  /** The share upheld at councils of the same type, in per cent, as the ombudsman gives it. */
  similarUpheld: number | null;
  /** Upheld cases where the council had agreed to put things right and the ombudsman recorded whether it did. */
  followedUp: { cases: number; done: number } | null;
}

/** The council names listed in the ombudsman's map script. */
export function parseCouncilNames(js: string): string[] {
  return [...js.matchAll(/Councils:\s*\[([\s\S]*?)\]/g)].flatMap((m) => [...m[1].matchAll(/"([^"\n]+)"/g)].map((n) => n[1].trim()));
}

/**
 * The addresses to try for a council's page of figures: its name with everything but letters and digits as hyphens. The
 * list gives most London boroughs by their short names ("Camden"), but their pages use the full one.
 */
export function councilPages(name: string, london: boolean): string[] {
  const short = name.replace(/ Council$/, "");
  const names = london && !/^(Royal Borough|City of|Westminster)/.test(name) ? [`London Borough of ${short}`, name] : [name];
  return names.map((n) => `${LGO}/your-councils-performance/${n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}/statistics`);
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
function day(s: string): string | null {
  const m = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(s.trim());
  const month = m ? MONTHS.indexOf(m[2].toLowerCase()) + 1 : 0;
  return m && month ? `${m[3]}-${String(month).padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
}

const num = (s: string | undefined) => (s === undefined ? null : /^no$/i.test(s) ? 0 : Number(s.replace(/,/g, "")));
const N = "([\\d,]+|no)";

/** The heading of a council's page: whose figures these are. */
export function pageCouncil(html: string): string | null {
  const m = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  return m ? htmlToText(m[1]).trim() || null : null;
}

/** One council's figures, or null when the page does not give them whole: figures that do not add up are not used. */
export function parseFigures(html: string): OmbudsmanFigures | null {
  const text = htmlToText(html).replace(/\s+/g, " ");
  const all = new RegExp(
    `Between (\\d{1,2} \\w+ \\d{4}) (?:to|and) (\\d{1,2} \\w+ \\d{4}), we dealt with ${N} complaints?\\. Of these, ${N} (?:was|were) not for us or not ready for us to investigate\\. We assessed and closed ${N} complaints?\\. We investigated ${N} complaints?\\.`,
    "i",
  ).exec(text);
  if (!all) return null;
  const from = day(all[1]);
  const to = day(all[2]);
  const [dealtWith, notForUs, closed, investigated] = all.slice(3, 7).map((s) => num(s)!);
  if (!from || !to || dealtWith !== notForUs + closed + investigated) return null;
  const up = new RegExp(`We investigated ${N} complaints? and upheld ${N} ?\\.`, "i").exec(text);
  const upheld = investigated === 0 ? 0 : num(up?.[2]);
  if (upheld === null || upheld > investigated || (up && num(up[1]) !== investigated)) return null;
  const similar = /of complaints we investigated were upheld\. This compares to an average of ([\d.]+)% in similar/i.exec(text);
  const followed = new RegExp(`We recorded compliance outcomes in ${N} cases?\\. In ${N} cases? we were satisfied with the actions taken`, "i").exec(text);
  const cases = num(followed?.[1]);
  const done = num(followed?.[2]);
  return {
    from,
    to,
    dealtWith,
    notForUs,
    closed,
    investigated,
    upheld,
    similarUpheld: similar ? Number(similar[1]) : null,
    followedUp: cases && done !== null && done <= cases ? { cases, done } : null,
  };
}
