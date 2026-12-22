/**
 * The figures in the Public Services Ombudsman for Wales's annual letter to a
 * council, read by rule from the letter's tables (pdftotext -layout, page by
 * page). Pure, so it is tested without a network or database. Taken from Edau
 * (pipeline/lib/ombudsman-letters.ts there), whose rules were checked against
 * three years of real letters: keep the two alike.
 *
 * Each letter carries appendices whose titles say what they hold; their
 * letters (A, B, C...) move between years, so a table is found by its title:
 *
 *   complaints received   every council's row and the Wales total (from 2024-25 also the population and Code of Conduct complaints)
 *   received by subject   this council's complaints by subject, with a total
 *   interventions         every council's interventions, closures and intervention rate, and the Wales total
 *   outcomes              this council's closed complaints by outcome, with a total
 *   compliance            every council's recommendations made, falling due and the share complied with on time
 *   Code of Conduct       this council's Code of Conduct complaints closed, by outcome, with a total
 *
 * Every number is stored as the letter prints it. Nothing is worked out for
 * readers: the checks below only test that the parts agree (rows add up to the
 * letter's total, a rate agrees with its count and population, the letter's
 * own sentences give the same counts as its tables). A part that fails any
 * check is not kept: it becomes a gap with the reason, and the rest of the
 * letter stands.
 */

import { htmlToText } from "../lib/text";

export type Received = {
  /** Complaints about public services ("MAL") received in the year. */
  complaints: number;
  /** The Ombudsman's own rate: complaints received per 1,000 residents. */
  per1000: number;
  /** The population the Ombudsman used, where the letter prints it (from 2024-25). */
  population: number | null;
  /** Complaints that a member broke the Code of Conduct, received, where the letter prints them (from 2024-25). */
  code: number | null;
  codePer1000: number | null;
  /** Both together, where the letter prints them. */
  total: number | null;
  totalPer1000: number | null;
};

export type Interventions = { interventions: number; closures: number; percent: number };
export type Counted = { label: string; count: number };
export type Recommendations = { made: number; due: number; /** null where the letter prints "n/a" (nothing fell due). */ compliedPercent: number | null };

export type Part<T> = { ok: true; page: number; value: T } | { ok: false; page: number | null; problem: string };

export type LetterFigures = {
  /** The council's name as the letter's tables print it. */
  council: string;
  /** The council's figure is marked with an asterisk: the letter's notes say it includes complaints about another body. */
  marked: boolean;
  /** The notes under the complaints table, as printed ("* inc 11 Rent Smart Wales"). */
  notes: string[];
  received: Part<{
    council: Received;
    wales: Received;
    /**
     * Whether the Wales row's rates are its complaints divided by its
     * population: "agree", "differ" (the 2024-25 letters print the average of
     * the council rates instead) or "unprinted" (no population in the letter).
     * Only an agreeing rate is set beside a council's.
     */
    walesRates: "agree" | "differ" | "unprinted";
  }>;
  subjects: Part<{ rows: Counted[]; total: number }>;
  interventions: Part<{ council: Interventions; wales: Interventions }>;
  outcomes: Part<{ rows: Counted[]; total: number }>;
  recommendations: Part<Recommendations>;
  code: Part<{ rows: Counted[]; total: number }>;
  /** What the letter's own sentences say, used only to check the tables. */
  stated: { received: number | null; closed: number | null; interventionPercent: number | null; made: number | null; due: number | null; compliedPercent: number | null };
  /** The 22 councils' rows in the received and interventions tables, kept to check one letter of a year against the others. */
  all: { received: Record<string, Received>; interventions: Record<string, Interventions> };
};

const NUM = /^(?:\d[\d,]*(?:\.\d+)?%?|n\/a)$/;

/** A number as printed, without its thousands commas or percent sign. */
export const num = (s: string): number => Number(s.replace(/[,%]/g, ""));

/** Lower case, single spaces, asterisks, curly quotes and the "County Borough" style breaks evened out, for comparing names. */
export const fold = (s: string) =>
  s
    .replace(/[*]/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** Splits a printed line into its text and the run of numbers that ends it. */
export function splitRow(line: string): { name: string; nums: string[] } {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  let i = tokens.length;
  while (i > 0 && NUM.test(tokens[i - 1])) i--;
  return { name: tokens.slice(0, i).join(" "), nums: tokens.slice(i) };
}

const TITLES = {
  received: /appendix [a-z]\s*[-–]\s*complaints received(?!\s*\(by)/i,
  subjects: /appendix [a-z]\s*[-–]\s*(received by subject|complaints received \(by organisation\))/i,
  interventions: /appendix [a-z]\s*[-–]\s*cases with psow intervention/i,
  outcomes: /appendix [a-z]\s*[-–]\s*complaint outcomes/i,
  compliance: /appendix [a-z]\s*[-–]\s*compliance performance/i,
  // One year's letters print a bare "Appendix F" over this table.
  code: /^appendix [a-z]\s*[-–]?\s*code of conduct(?! complaints closed related)/i,
} as const;

/** The first lines of a page with words on them. */
const head = (page: string, n = 4) =>
  page
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, n)
    .join(" ");

/** A table's pages: the page whose heading carries the title and the pages after it that start no new appendix. Page numbers count from 1. */
export function tablePages(pages: string[], title: RegExp): { page: number; text: string } | null {
  const at = pages.findIndex((p) => title.test(head(p)));
  if (at < 0) return null;
  let text = pages[at];
  for (let i = at + 1; i < pages.length && !/appendix [a-z]\s*[-–]/i.test(head(pages[i])) && !/^information sheet/i.test(head(pages[i], 1)); i++) text += `\n${pages[i]}`;
  return { page: at + 1, text };
}

const isPageFoot = (l: string) => /^page \d+ of \d+$/i.test(l.trim());

/**
 * The rows of a table that lists bodies, one a row, with names that may wrap
 * onto the line before their numbers. Returns the text before each row's
 * numbers (with any wrapped words before it) and the numbers.
 */
function bodyRows(text: string): { name: string; nums: string[] }[] {
  const out: { name: string; nums: string[] }[] = [];
  let pending = "";
  for (const raw of text.split("\n")) {
    if (!raw.trim() || isPageFoot(raw)) continue;
    const { name, nums } = splitRow(raw);
    if (nums.length === 0) {
      pending = `${pending} ${name}`.trim();
      continue;
    }
    out.push({ name: `${pending} ${name}`.trim(), nums });
    pending = "";
  }
  return out;
}

/** The row for one body: the row whose words end with its name, asterisks aside, and are not a part of it ("Cardiff Council - Rent Smart Wales"). */
function rowFor(rows: { name: string; nums: string[] }[], council: string): { name: string; nums: string[] }[] {
  const want = fold(council);
  return rows.filter((r) => {
    const n = fold(r.name);
    return n === want || n.endsWith(` ${want}`);
  });
}

/** The rows of a table that lists outcomes or subjects for one body: a label, a count, perhaps a share. A label that wraps continues on a line that starts in lower case or closes a bracket. */
function labelRows(text: string): { label: string; count: number; total: boolean }[] {
  const out: { label: string; count: number; total: boolean }[] = [];
  let pending = "";
  for (const raw of text.split("\n")) {
    if (!raw.trim() || isPageFoot(raw)) continue;
    const { name, nums } = splitRow(raw);
    if (nums.length === 0) {
      pending = name;
      continue;
    }
    const joins = pending && (/^[a-z(]/.test(name) || (pending.split("(").length > pending.split(")").length));
    const label = (joins ? `${pending} ${name}` : name).replace(/\s*\*$/, "").trim();
    pending = "";
    if (!label || nums.length > 2 || nums.some((n) => n === "n/a")) continue;
    if (nums.length === 2 && !nums[1].endsWith("%")) continue;
    if (nums[0].endsWith("%")) continue;
    out.push({ label, count: num(nums[0]), total: /^total$/i.test(label) });
  }
  return out;
}

const COUNCILS_TABLE_MIN = 22;

type PartResult<T> = Part<T>;
const fail = <T>(page: number | null, problem: string): PartResult<T> => ({ ok: false, page, problem });

/** The complaints received table: every council's row and the Wales total. */
function readReceived(pages: string[], council: string): { part: LetterFigures["received"]; all: Record<string, Received>; marked: boolean; notes: string[] } {
  const t = tablePages(pages, TITLES.received);
  if (!t) return { part: fail(null, "no complaints received table"), all: {}, marked: false, notes: [] };
  const rows = bodyRows(t.text);
  const asReceived = (nums: string[]): Received | null => {
    if (nums.length === 2) return { complaints: num(nums[0]), per1000: num(nums[1]), population: null, code: null, codePer1000: null, total: null, totalPer1000: null };
    if (nums.length === 9) {
      const [m, pop, mr, c, pop2, cr, tt, pop3, tr] = nums.map(num);
      if (pop !== pop2 || pop !== pop3) return null;
      return { complaints: m, per1000: mr, population: pop, code: c, codePer1000: cr, total: tt, totalPer1000: tr };
    }
    return null;
  };
  const all: Record<string, Received> = {};
  for (const r of rows) {
    const v = asReceived(r.nums);
    if (!v) continue;
    // A wrapped name carries the header words before it; keep the words from the last "Local Authority" or "residents" on.
    const name = r.name.replace(/^.*\b(local authority|residents)\b\s*/i, "").replace(/\*+$/, "").trim();
    if (name) all[name] = v;
  }
  const notes = t.text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /^\*+\s*inc\b/i.test(l));
  const hits = rowFor(rows, council);
  const totals = rows.filter((r) => /^total$/i.test(fold(r.name).split(" ").pop() ?? "") && /\btotal$/i.test(r.name));
  if (hits.length !== 1) return { part: fail(t.page, `${hits.length} rows for the council in the complaints received table`), all, marked: false, notes };
  if (totals.length !== 1) return { part: fail(t.page, `${totals.length} total rows in the complaints received table`), all, marked: false, notes };
  const mine = asReceived(hits[0].nums);
  const wales = asReceived(totals[0].nums);
  const marked = /\*/.test(hits[0].name);
  if (!mine || !wales) return { part: fail(t.page, "the complaints received rows are not in a layout read here"), all, marked, notes };
  const problems: string[] = [];
  const councils = Object.entries(all).filter(([k]) => !/^total$/i.test(k));
  if (councils.length < COUNCILS_TABLE_MIN) problems.push(`only ${councils.length} council rows read in the complaints received table`);
  else {
    const sum = (f: (r: Received) => number | null) => councils.reduce((a, [, r]) => a + (f(r) ?? 0), 0);
    if (sum((r) => r.complaints) !== wales.complaints) problems.push(`council rows add up to ${sum((r) => r.complaints)}, the total row says ${wales.complaints}`);
    if (wales.code !== null && sum((r) => r.code) !== wales.code) problems.push(`Code of Conduct rows add up to ${sum((r) => r.code)}, the total row says ${wales.code}`);
    if (wales.population !== null && sum((r) => r.population) !== wales.population) problems.push(`populations add up to ${sum((r) => r.population)}, the total row says ${wales.population}`);
  }
  /** The rates that are not the row's complaints divided by its population, to two places. */
  const rateFaults = (r: Received) => {
    if (r.population === null) return [];
    const out: string[] = [];
    for (const [n, rate] of [[r.complaints, r.per1000], [r.code, r.codePer1000], [r.total, r.totalPer1000]] as const) {
      if (n === null || rate === null) continue;
      if (Math.abs((n / r.population!) * 1000 - rate) > 0.0051) out.push(`${n} complaints in a population of ${r.population} is not ${rate} per 1,000`);
    }
    return out;
  };
  for (const [label, r] of [["council", mine], ["Wales", wales]] as const) {
    if (r.total !== null && r.code !== null && r.complaints + r.code !== r.total) problems.push(`${label}: ${r.complaints} and ${r.code} do not make the total ${r.total}`);
  }
  // A council's rate that is not its count over its population means the row was misread.
  problems.push(...rateFaults(mine).map((f) => `council: ${f}`));
  for (const [name, r] of councils) for (const f of rateFaults(r)) problems.push(`${name}: ${f}`);
  if (problems.length) return { part: fail(t.page, problems.join("; ")), all, marked, notes };
  const walesRates = wales.population === null ? "unprinted" : rateFaults(wales).length ? "differ" : "agree";
  return { part: { ok: true, page: t.page, value: { council: mine, wales, walesRates } }, all, marked, notes };
}

/** The interventions table: every council's row and the Wales total. */
function readInterventions(pages: string[], council: string): { part: Part<{ council: Interventions; wales: Interventions }>; all: Record<string, Interventions> } {
  const t = tablePages(pages, TITLES.interventions);
  if (!t) return { part: fail(null, "no interventions table"), all: {} };
  const rows = bodyRows(t.text).filter((r) => r.nums.length === 3 && r.nums[2].endsWith("%"));
  const as = (nums: string[]): Interventions => ({ interventions: num(nums[0]), closures: num(nums[1]), percent: num(nums[2]) });
  const all: Record<string, Interventions> = {};
  for (const r of rows) {
    const name = r.name.replace(/^.*\binterventions\b\s*/i, "").replace(/\*+$/, "").trim();
    if (name) all[name] = as(r.nums);
  }
  const hits = rowFor(rows, council);
  const totals = rows.filter((r) => /\btotal$/i.test(r.name));
  if (hits.length !== 1) return { part: fail(t.page, `${hits.length} rows for the council in the interventions table`), all };
  if (totals.length !== 1) return { part: fail(t.page, `${totals.length} total rows in the interventions table`), all };
  const mine = as(hits[0].nums);
  const wales = as(totals[0].nums);
  const problems: string[] = [];
  const rest = Object.entries(all).filter(([k]) => !/^total$/i.test(k));
  const sum = (f: (r: Interventions) => number) => rest.reduce((a, [, r]) => a + f(r), 0);
  if (rest.length < COUNCILS_TABLE_MIN) problems.push(`only ${rest.length} rows read in the interventions table`);
  else {
    if (sum((r) => r.interventions) !== wales.interventions) problems.push(`interventions add up to ${sum((r) => r.interventions)}, the total row says ${wales.interventions}`);
    if (sum((r) => r.closures) !== wales.closures) problems.push(`closures add up to ${sum((r) => r.closures)}, the total row says ${wales.closures}`);
  }
  for (const [label, r] of [["council", mine], ["Wales", wales]] as const) {
    const expect = r.closures === 0 ? 0 : (r.interventions / r.closures) * 100;
    if (Math.abs(expect - r.percent) > 0.51) problems.push(`${label}: ${r.interventions} of ${r.closures} is not ${r.percent}%`);
  }
  if (problems.length) return { part: fail(t.page, problems.join("; ")), all };
  return { part: { ok: true, page: t.page, value: { council: mine, wales } }, all };
}

/** A table of one body's counts by label, checked against its total row. */
function readCounts(pages: string[], title: RegExp, what: string): Part<{ rows: Counted[]; total: number }> {
  const t = tablePages(pages, title);
  if (!t) return fail(null, `no ${what} table`);
  const rows = labelRows(t.text);
  const totals = rows.filter((r) => r.total);
  if (totals.length !== 1) return fail(t.page, `${totals.length} total rows in the ${what} table`);
  const items = rows.filter((r) => !r.total && !/^investigations$/i.test(r.label));
  const sum = items.reduce((a, r) => a + r.count, 0);
  if (items.length === 0) return fail(t.page, `no rows read in the ${what} table`);
  if (sum !== totals[0].count) return fail(t.page, `the ${what} rows add up to ${sum}, the total row says ${totals[0].count}`);
  return { ok: true, page: t.page, value: { rows: items.map(({ label, count }) => ({ label, count })), total: totals[0].count } };
}

/**
 * The compliance table, whose names wrap before their numbers in some years
 * and after them in others: the council's name is looked for word by word in
 * the table's text with its three figures between any two of its words or
 * after the last. Exactly one place must fit.
 */
function readRecommendations(pages: string[], council: string): Part<Recommendations> {
  const t = tablePages(pages, TITLES.compliance);
  if (!t) return fail(null, "no compliance table");
  const text = ` ${t.text
    .split("\n")
    .filter((l) => !isPageFoot(l))
    .join(" ")
    .replace(/\s+/g, " ")} `;
  const words = council.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const triple = String.raw`(\d+)\s+(\d+)\s+(\d+%|n/a)`;
  const found: Recommendations[] = [];
  for (let k = 1; k <= words.length; k++) {
    const before = words.slice(0, k).join(String.raw`\s+`);
    const after = words.slice(k).join(String.raw`\s+`);
    const pattern = new RegExp(String.raw`\s${before}\**\s+${triple}${after ? String.raw`\s+${after}` : ""}\**\s`, "gi");
    for (const m of text.matchAll(pattern)) found.push({ made: Number(m[1]), due: Number(m[2]), compliedPercent: m[3] === "n/a" ? null : num(m[3]) });
  }
  if (found.length !== 1) return fail(t.page, `${found.length} places for the council in the compliance table`);
  const r = found[0];
  if ((r.due === 0) !== (r.compliedPercent === null)) return fail(t.page, `${r.due} recommendations falling due does not fit "${r.compliedPercent ?? "n/a"}"`);
  return { ok: true, page: t.page, value: r };
}

/** What the letter's own sentences say about the council, for checking the tables. */
export function statedFigures(pages: string[], council: string): LetterFigures["stated"] {
  const text = pages.slice(0, 6).join(" ").replace(/\s+/g, " ").replace(/[‘’]/g, "'");
  const name = council.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const who = String.raw`(?:your (?:Authority|organisation|council)|${name})`;
  const n = (re: RegExp) => {
    const m = re.exec(text);
    return m ? num(m[1]) : null;
  };
  const rc = new RegExp(String.raw`[Ww]e received ([\d,]+) complaints about ${who}(?: in \d{4}[/-]\d{2})? and closed ([\d,]+)`).exec(text);
  return {
    received: rc ? num(rc[1]) : null,
    closed: rc ? num(rc[2]) : null,
    interventionPercent: n(new RegExp(String.raw`${name}'s intervention rate was (\d+)%`)) ?? n(new RegExp(String.raw`[Ww]e intervened in (\d+)% of the complaints we closed about ${who}`)),
    made: n(new RegExp(String.raw`[Ww]e made (\d+) (?:new )?recommendation(?:\(s\)|s)? to ${who}`)),
    due: n(/(\d+) recommendations? (?:were|was) due/) ?? n(/There (?:were|was) (\d+) recommendation(?:\(s\)|s)? that fell due/),
    compliedPercent: n(/(\d+)% (?:were complied with|of the recommendations due was complied)/) ?? n(/complied with (\d+)% of these/),
  };
}

/** Reads one council's letter. `pages` is pdftotext's text, page by page; `council` is the name the tables print. */
export function readLetter(pages: string[], council: string): LetterFigures {
  const received = readReceived(pages, council);
  const interventions = readInterventions(pages, council);
  let subjects = readCounts(pages, TITLES.subjects, "subjects");
  let outcomes = readCounts(pages, TITLES.outcomes, "outcomes");
  let recommendations = readRecommendations(pages, council);
  const code = readCounts(pages, TITLES.code, "Code of Conduct");
  const stated = statedFigures(pages, council);
  let receivedPart = received.part;
  let interventionsPart = interventions.part;

  // The tables agree with each other and with the letter's own sentences, or the part that disagrees is a gap.
  if (receivedPart.ok && subjects.ok && subjects.value.total !== receivedPart.value.council.complaints) {
    subjects = fail(subjects.page, `the subjects add up to ${subjects.value.total}, the complaints received table says ${receivedPart.value.council.complaints}`);
  }
  if (interventionsPart.ok && outcomes.ok && outcomes.value.total !== interventionsPart.value.council.closures) {
    outcomes = fail(outcomes.page, `the outcomes add up to ${outcomes.value.total}, the interventions table says ${interventionsPart.value.council.closures} closed`);
  }
  if (receivedPart.ok && stated.received !== null && stated.received !== receivedPart.value.council.complaints) {
    receivedPart = fail(receivedPart.page, `the letter says ${stated.received} complaints were received, its table says ${receivedPart.value.council.complaints}`);
  }
  if (interventionsPart.ok) {
    const c = interventionsPart.value.council;
    if (stated.closed !== null && stated.closed !== c.closures) interventionsPart = fail(interventionsPart.page, `the letter says ${stated.closed} were closed, its table says ${c.closures}`);
    else if (stated.interventionPercent !== null && stated.interventionPercent !== c.percent) interventionsPart = fail(interventionsPart.page, `the letter says an intervention rate of ${stated.interventionPercent}%, its table says ${c.percent}%`);
  }
  if (recommendations.ok) {
    const r = recommendations.value;
    const clash = (said: number | null, table: number | null, what: string) => (said !== null && said !== table ? `the letter says ${said} ${what}, its table says ${table ?? "n/a"}` : null);
    const problem = clash(stated.made, r.made, "recommendations made") ?? clash(stated.due, r.due, "falling due") ?? clash(stated.compliedPercent, r.compliedPercent, "per cent complied with");
    if (problem) recommendations = fail(recommendations.page, problem);
  }
  return {
    council,
    marked: received.marked,
    notes: received.notes,
    received: receivedPart,
    subjects,
    interventions: interventionsPart,
    outcomes,
    recommendations,
    code,
    stated,
    all: { received: received.all, interventions: interventions.all },
  };
}

/** The parts of a letter, by name, for listing gaps. */
export const PARTS = ["received", "subjects", "interventions", "outcomes", "recommendations", "code"] as const;
export type PartName = (typeof PARTS)[number];

/**
 * One year's letters checked against each other: every letter prints the
 * same complaints received and interventions tables, so a council's row read
 * from its own letter must match the same row in every other letter of the
 * year. Returns, for each letter (by its index), the parts that disagree.
 */
export function crossCheck(letters: { year: string; figures: LetterFigures }[]): Map<number, { part: PartName; problem: string }[]> {
  const out = new Map<number, { part: PartName; problem: string }[]>();
  const byYear = new Map<string, number[]>();
  letters.forEach((l, i) => byYear.set(l.year, [...(byYear.get(l.year) ?? []), i]));
  for (const ids of byYear.values()) {
    for (const i of ids) {
      const me = letters[i].figures;
      const key = fold(me.council);
      for (const [part, table] of [["received", "received"], ["interventions", "interventions"]] as const) {
        const mine = me[part];
        if (!mine.ok) continue;
        const own = JSON.stringify(mine.value.council);
        const others = ids
          .filter((j) => j !== i)
          .map((j) => {
            const all = letters[j].figures.all[table] as Record<string, unknown>;
            const hit = Object.entries(all).find(([k]) => fold(k) === key);
            return hit ? JSON.stringify(hit[1]) : null;
          })
          .filter((v): v is string => v !== null);
        const differ = others.filter((o) => o !== own).length;
        if (differ) out.set(i, [...(out.get(i) ?? []), { part, problem: `${differ} of the year's other ${others.length} letters print a different ${part} row for the council` }]);
      }
    }
  }
  return out;
}

export interface LetterLink {
  url: string;
  /** The council as the link names it: "Cardiff Council". */
  council: string;
  /** "2025-26". */
  year: string;
}

/** The annual letters listed on the Ombudsman's page, from the links' own words ("Go to Cardiff Council Annual Letter 2025-26"). */
export function parseLetterLinks(html: string): LetterLink[] {
  const out: LetterLink[] = [];
  for (const [, url, words] of html.matchAll(/<a\b[^>]*?\bhref="([^"]+\.pdf)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const m = /^Go to (.+?) Annual Letter (\d{4})[-/](\d{2})$/i.exec(htmlToText(words).replace(/\s+/g, " ").trim());
    if (m && url.startsWith("https://www.ombudsman.wales/") && !out.some((l) => l.url === url)) out.push({ url, council: m[1], year: `${m[2]}-${m[3]}` });
  }
  return out;
}
