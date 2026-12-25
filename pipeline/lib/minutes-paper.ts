/**
 * Minutes that a council publishes only as a document: the words of a PDF (pipeline/lib/pdf.ts), cut into the minute of
 * each item. Written for Norwich and Warwick, whose minutes are papers of a later meeting, the one that agrees them.
 *
 * Each minute has a number and a title on a line of its own: "47.  Treasury report". The numbers run on through the
 * year, so they aren't the agenda's. A list within a minute can look the same, so the headings are the run of numbers,
 * each one more than the last, whose titles are most like the agenda's.
 */
import { joinLines } from "../sources/vale";

export interface PaperMinute {
  number: string;
  title: string;
  text: string;
}

/** What stands above the names of those present: the committee, the day and the time. */
export interface MinutesHead {
  words: string;
  date: string | null;
  /** When the meeting started, as "18:30". */
  time: string | null;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** The first day named in some text: "Wednesday, 14 October 2026", "9th December 2026". */
export function dayIn(text: string): string | null {
  for (const m of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+),?\s+(20\d{2})\b/g)) {
    const month = MONTHS.findIndex((n) => n === m[2].toLowerCase() || n.slice(0, 3) === m[2].toLowerCase());
    if (month >= 0) return `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return null;
}

/** The first time of day in some text: "18:30 to 19:45", "at 6.00pm". */
export function timeIn(text: string): string | null {
  const m = text.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?m\b|\b([01]?\d|2[0-3]):([0-5]\d)\b/i);
  if (!m) return null;
  if (m[4]) return `${m[4].padStart(2, "0")}:${m[5]}`;
  const hour = (Number(m[1]) % 12) + (m[3].toLowerCase() === "p" ? 12 : 0);
  return `${String(hour).padStart(2, "0")}:${m[2] ?? "00"}`;
}

export function minutesHead(text: string): MinutesHead {
  const first = text.split("\n").filter((l) => l.trim());
  const present = first.findIndex((l) => /^\s*present\b/i.test(l));
  const words = first
    .slice(0, present > 0 && present < 12 ? present : 6)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return { words, date: dayIn(words), time: timeIn(words) };
}

/** What is printed at the head or foot of a page. */
const FURNITURE = [
  /^\s*(?:page )?\d{1,3}(?: of \d{1,3})?\s*$/i,
  /^\s*(?:agenda )?item \d{1,2}[a-z]?\s*\/\s*page \d+\s*$/i,
  // Norwich: "Cabinet: 14 October 2026", or "MINUTES", at the right of the page.
  /^\s{20,}(?:[A-Z][\w ,&'’()-]{2,70}: \d{1,2} [A-Z][a-z]+ \d{4}|MINUTES)\s*$/,
  /\bminutes \(continued\)\s*$/i,
];
/** Between items: the part of the meeting that starts here, and what the part is for. */
export const PART = /^\s*(?:part\s+(?:\d|[a-z]|i{1,3})\b.{0,60}|\(items? (?:up)?on which\b.*)$/i;
/** After the last minute: when the meeting ended, then a line for the chair's name. Questions and answers can follow, which belong to no item. */
const END = /^\s*(?:\(?\s*the (?:meeting|committee|panel) (?:ended|closed|finished|concluded|rose)\b.*|(?:deputy |vice[- ])?(?:chair(?:man|woman|person)?|(?:lord )?mayor|sheriff))\s*$/i;

/** Where the lines of a page end, from its left edge. */
const PAGE_EDGE = 82;

/**
 * A page's words are read without the margin that all its lines share, so a page of recommendations alone, which are set
 * in, stands further left than the rest. It goes back to where it was: `joinLines` tells a full line by where it ends.
 */
function toTheRight(page: string[]): string[] {
  const ends = page.flatMap((l) => (l.trim() ? [l.length] : [])).sort((a, b) => a - b);
  const edge = ends[Math.floor(ends.length * 0.9)] ?? 0;
  const running = ends.length > 9 && edge >= 44 && edge < PAGE_EDGE - 10 && ends.filter((e) => e > edge - 9).length * 3 > ends.length;
  return running ? page.map((l) => (l ? " ".repeat(PAGE_EDGE - edge) + l : l)) : page;
}

const foldDigits = (line: string) => line.trim().replace(/\d+/g, "#");

/** The lines of every page without what is printed at its head and foot: a few set forms, and any line that opens or closes three pages or more. */
function body(text: string): string[] {
  const pages = text.split("\f").map((p) => toTheRight(p.split("\n").map((l) => l.trimEnd())));
  const edges = pages.map((p) => {
    const full = p.flatMap((l, n) => (l.trim() ? [n] : []));
    return new Set([full[0], full.at(-1)].filter((n) => n !== undefined));
  });
  const seen = new Map<string, number>();
  pages.forEach((p, i) => edges[i].forEach((n) => seen.set(foldDigits(p[n]), (seen.get(foldDigits(p[n])) ?? 0) + 1)));
  return pages.flatMap((p, i) => [...p.filter((l, n) => !FURNITURE.some((f) => f.test(l)) && !(edges[i].has(n) && l.length < 90 && seen.get(foldDigits(l))! > 2)), ""]);
}

const SMALL_WORDS = new Set(["the", "of", "to", "and", "a", "an", "for", "in", "on", "from", "by", "with", "any"]);
const wordsOf = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9/ ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 && !SMALL_WORDS.has(w)));

/** How many of a title's words are in the one of these texts that has most of them, from 0 to 1. */
export function likeness(title: string, texts: string[]): number {
  const words = [...wordsOf(title)];
  if (!words.length) return 0;
  return Math.max(0, ...texts.map((t) => ((has) => words.filter((w) => has.has(w)).length / words.length)(wordsOf(t))));
}

interface Heading {
  line: number;
  number: number;
  words: string;
  score: number;
}

/** The headings among the numbered lines: the run of numbers that scores most. A number missed out costs more than a line gives. */
function chain(all: Heading[]): Heading[] {
  const best: Array<{ total: number; from: number }> = [];
  for (const [i, h] of all.entries()) {
    best[i] = { total: h.score, from: -1 };
    for (let j = 0; j < i; j++) {
      const step = h.number - all[j].number;
      if (step !== 1 && step !== 2) continue;
      const total = best[j].total + h.score - (step === 2 ? 2 : 0);
      if (total > best[i].total) best[i] = { total, from: j };
    }
  }
  const out: Heading[] = [];
  for (let i = best.reduce((top, b, n) => (b.total > (best[top]?.total ?? 0) ? n : top), -1); i >= 0; i = best[i].from) out.unshift(all[i]);
  return out;
}

const NUMBERED = /^\s*(\d{1,3})\.\s+(\S.*)$/;
/** A numbered paragraph: "47.1 The Leader introduced the report." */
const PARAGRAPH = /^\s*\d{1,3}\.\d{1,3}\.?\s/;
/** A line that comes close to the right of the page, so that what it says can go on below. */
const LONG = /^.{50,}$/;

/** The minute of each item. `titles` are the agenda's, which tell a heading from an entry in a list. */
export function readMinutesPaper(text: string, titles: string[]): PaperMinute[] {
  const lines = body(text);
  const numbered = lines.flatMap((l, line): Heading[] => {
    const m = l.match(NUMBERED);
    if (!m || PARAGRAPH.test(l)) return [];
    const near = likeness(m[2], titles);
    const score = 1 + (near >= 0.6 ? 3 * near : 0) + (lines[line - 1]?.trim() ? 0 : 0.5) + (/^\s{0,3}\d/.test(l) ? 0.5 : 0) - (/^[a-z(]/.test(m[2]) ? 1 : 0);
    return [{ line, number: Number(m[1]), words: m[2], score }];
  });
  const headings = chain(numbered);
  return headings.map((h, n) => {
    const own = lines.slice(h.line + 1, headings[n + 1]?.line ?? lines.length);
    // A long title runs on for a line or two, up to a blank one.
    const over = LONG.test(lines[h.line]) ? own.slice(0, 4).findIndex((l) => !l.trim() || PARAGRAPH.test(l)) : 0;
    // Warwick marks a planning application's title: "**Major Application**".
    const title = [h.words, ...own.splice(0, Math.max(over, 0))].join(" ").replace(/\*\*[^*]*\*\*/g, " ");
    const end = n === headings.length - 1 ? own.findIndex((l) => END.test(l)) : -1;
    return { number: String(h.number), title: title.replace(/\s+/g, " ").trim(), text: asParagraphs(end < 0 ? own : own.slice(0, end)) };
  });
}

/** The words of a minute or an item: sentences joined where the page broke them, and no space at the start of a line. */
export function asParagraphs(own: string[]): string {
  // The gap after a paragraph's number would pass for one between columns. It goes to the front, so that the line ends where it did.
  const together = own.filter((l) => !PART.test(l)).map((l) => l.replace(/^(\s*)(\d{1,3}(?:\.\d{1,3}){1,2})(\s)(\s+)(?=\S)/, "$1$4$2$3"));
  return joinLines(together.join("\n"))
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** A line at the end of a minute that belongs to the council's own filing: whose job the item is, and the number of the notice given of it. */
const FILING = /^\(?(?:the portfolio holders? for this item\b.*|forward plan (?:reference|ref\.?)\b.*)$/i;
/** A planning permission's numbered conditions, each with its reason, often for pages, up to a second part of the decision. The minute holds them all. */
const CONDITIONS = /(\bsubject to (?:the )?(?:following )?(?:[a-z]+ )?conditions?\b[^\n]{0,80}:)\s*\n(?:\s*No\.?\s+Conditions?\s*\n)?\s*\(?1[.)]\s[\s\S]*?(?=\n\s*[b-h]\)\s|(?![\s\S]))/i;

/**
 * What was decided, from the first line that starts "Recommended to Council" or "Resolved", for Warwick: planning
 * decisions there say "Resolved W/26/0999 be granted", which no other council's minutes do.
 */
export function resolvedPart(minute: string): string | null {
  const kept = minute.split("\n").filter((l) => !FILING.test(l.trim()));
  const at = kept.findIndex((l) => /^(?:Recommended to (?:the )?(?:Council|Cabinet|Executive)\b|Resolved\b(?! by\b))/i.test(l.trim()));
  if (at < 0) return null;
  const text = kept.slice(at).join("\n").replace(CONDITIONS, "$1\n[…]\n").replace(/\n{3,}/g, "\n\n").trim();
  return text.length >= 12 ? text : null;
}

export interface PublishedDecision {
  title: string;
  text: string;
}

/** Said of the items whose decision is left for the minutes: "These will be recorded in the minutes." */
const IN_THE_MINUTES = /\bbe [a-z]+(?: out)? in the (?:full |formal )?minutes\b/i;

/**
 * What a council says was decided before its minutes are out, in a paper of its own. Norwich's Cabinet has a notice,
 * out within days: "Item 7.", the title, then "RESOLVED to:" and what was, up to the purpose of the report and the
 * reasons. Warwick's committees have a summary, out the next day: numbered as the agenda is, with a sentence or two
 * under each title.
 */
export function readDecisionPaper(text: string, titles: string[]): PublishedDecision[] {
  const lines = body(text);
  const starts = lines.flatMap((l, n) => (/^\s*item\s+\d{1,2}[a-z]?\.?\s*$/i.test(l) ? [n] : []));
  if (!starts.length)
    return readMinutesPaper(text, titles).flatMap(({ title, text: decided }) => (decided.length >= 12 && !IN_THE_MINUTES.test(`${title} ${decided}`) ? [{ title, text: decided }] : []));
  return starts.flatMap((start, i) => {
    const own = lines.slice(start + 1, starts[i + 1] ?? lines.length);
    const from = own.findIndex((l) => /^\s*resolved\b/i.test(l));
    if (from < 0) return [];
    const until = own.findIndex((l, n) => n > from && /^\s*(?:purpose|reasons? for (?:the )?decisions?|(?:alternative|other) options?\b[^:]*|declarations? of interests?)\s*:/i.test(l));
    const title = own
      .slice(0, from)
      .map((l) => l.trim())
      .filter((l) => l && !/^(?:key|non-key|exempt) decision$/i.test(l))
      .join(" ")
      .replace(/\s+/g, " ");
    const decided = asParagraphs(own.slice(from, until < 0 ? undefined : until));
    return title && decided.length >= 12 ? [{ title, text: decided }] : [];
  });
}
