/**
 * The two strategic authorities whose meetings are web pages and PDFs with no data service behind them (31 December 2026):
 * Tees Valley, with a page for each committee and a panel on it for each day, and Hull and East Yorkshire, with a
 * directory of meetings and a page for each.
 */
import { parse, type HTMLElement } from "node-html-parser";
import { asParagraphs, dayIn, readMinutesPaper, timeIn } from "../lib/minutes-paper";
import { sha1 } from "../lib/util";

export interface PaperDocument {
  title: string;
  url: string;
}

export interface PaperMeeting {
  id: number;
  date: string;
  time: string | null;
  location: string | null;
  /** The publisher's word for a meeting that isn't held on that day, as `standingOf` reads it (src/lib/meeting-status.ts). */
  status: string | null;
  documents: PaperDocument[];
  /** The minutes of this meeting: two where two meetings were held on the day. */
  minutes: PaperDocument[];
  agenda: boolean;
  /** Whether what was decided is out in a paper of its own. */
  decisions: boolean;
  recordingUrl: string | null;
}

/** "Cancelled" or "Postponed" where the heading or the details say so, and nothing else of what they say. */
const statusIn = (words: string): string | null => {
  const m = words.match(/\b(cancelled|postponed|withdrawn)\b/i);
  return m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : null;
};

/** A number of our own for something that has none, always the same for the same words. */
export const numberFor = (words: string): number => Number.parseInt(sha1(words).slice(0, 8), 16) % 2_000_000_000 + 1;

const plain = (s: string) => s.replace(/&nbsp;|\u00a0/g, " ").replace(/\s+/g, " ").trim();
/** "2026.11.27 - Executive Board Agenda (153KB)" without its size. */
const withoutSize = (s: string) => plain(s).replace(/\s*\(\s*[\d.]+\s*[km]b\s*\)$/i, "");
const absolute = (url: string, page: string) => new URL(url.trim(), page).href.replace(/^http:/, "https:");
const isRecording = (url: string) => /\/\/(?:www\.)?(?:youtube\.com|youtu\.be)\//i.test(url);

/** Links to papers in part of a page. */
function links(el: HTMLElement, page: string): PaperDocument[] {
  return el.querySelectorAll("a[href]").flatMap((a) => {
    const title = withoutSize(a.text);
    const href = a.getAttribute("href") ?? "";
    return title && !/^(?:mailto|tel|#|javascript)/i.test(href) ? [{ title, url: absolute(href, page) }] : [];
  });
}

/** Another meeting's minutes, which a meeting's papers have among them: "2026.07.17 minutes" under 2 September. */
const ofAnotherDay = (l: PaperDocument, date: string) => /minutes/i.test(l.title) && ((day) => day !== null && day !== date)(dottedDay(l.title) ?? dayIn(l.title));

/* Tees Valley */

/** The committees that Tees Valley's page of meetings links to. */
export function teesValleyCommittees(html: string, page: string): Array<{ slug: string; url: string }> {
  const out = new Map<string, string>();
  for (const a of parse(html).querySelectorAll("a[href]")) {
    const url = absolute(a.getAttribute("href")!, page);
    const slug = url.startsWith(page) ? url.slice(page.length).replace(/\/$/, "") : "";
    if (/^[a-z0-9-]+$/.test(slug) && !slug.startsWith("archive")) out.set(slug, url);
  }
  return [...out].map(([slug, url]) => ({ slug, url }));
}

/** A committee's name from its page's address, because the pages' own headings say "Cabinet Meetings and Papers" and the like. */
export function teesValleyName(slug: string): string {
  const words = slug
    .replace(/-meetings-and-papers$/, "")
    .replace(/-stdc$/, "-(South Tees Development Corporation)")
    .replace(/^audit-governance/, "audit-and-governance")
    .replace(/-audit-governance-/, "-audit-and-governance-")
    .replace(/^overview-scrutiny/, "overview-and-scrutiny")
    .split("-");
  return words.map((w) => (w === "and" ? w : w.replace(/^\(?[a-z]/, (c) => c.toUpperCase()))).join(" ");
}

export function teesValleyMeetings(html: string, page: string, committee: number): PaperMeeting[] {
  const out = new Map<string, PaperMeeting>();
  for (const panel of parse(html).querySelectorAll(".accordion__item")) {
    const heading = plain(panel.querySelector(".accordion__item-title")?.text ?? "");
    const date = dayIn(heading);
    if (!date) continue;
    const found = links(panel, page).filter((l) => l.url !== page);
    // The papers for a meeting have the last one's minutes among them, which that meeting's panel has too: "Minutes for Meeting 13 November 2026".
    const documents = found.filter((l) => !isRecording(l.url) && !ofAnotherDay(l, date));
    const minutes = documents.filter((l) => /\bminutes\b/i.test(l.title) && /\.pdf$/i.test(l.url));
    const held = out.get(date);
    const meeting: PaperMeeting = {
      id: numberFor(`tees-valley:${committee}:${date}`),
      date,
      time: timeIn(heading),
      location: null,
      status: statusIn(heading),
      documents: [...(held?.documents ?? []), ...documents],
      minutes: [...(held?.minutes ?? []), ...minutes],
      agenda: Boolean(held?.agenda) || documents.some((l) => /\bagenda\b/i.test(l.title)),
      decisions: Boolean(held?.decisions) || documents.some((l) => /\bdecision (?:record|notice)/i.test(l.title)),
      recordingUrl: held?.recordingUrl ?? found.find((l) => isRecording(l.url))?.url ?? null,
    };
    out.set(date, meeting);
  }
  return [...out.values()];
}

/* Hull and East Yorkshire */

const YEAR = /^20\d\d\s*\/\s*\d\d(?:\d\d)?$/;

export interface Shelf {
  /** Shelves within this one: a group of committees, a committee, or a year. */
  shelves: Array<{ id: number; title: string; url: string; year: boolean }>;
  records: Array<{ id: number; title: string; url: string; date: string | null }>;
}

/** A page of the directory: what is filed on it. */
export function hullShelf(html: string, page: string): Shelf {
  const out: Shelf = { shelves: [], records: [] };
  for (const a of parse(html).querySelectorAll("a[href]")) {
    const url = absolute(a.getAttribute("href")!, page);
    const title = plain(a.text);
    const shelf = url.match(/\/directory\/1\/[^/]+\/category\/(\d+)$/);
    const record = url.match(/\/directory-record\/(\d+)\//);
    if (shelf && url !== page && !out.shelves.some((s) => s.url === url)) out.shelves.push({ id: Number(shelf[1]), title, url, year: YEAR.test(title) });
    if (record && !out.records.some((r) => r.url === url)) out.records.push({ id: Number(record[1]), title, url, date: dottedDay(title) });
  }
  return out;
}

/** "2026.11.27" as "2026-11-27". */
export function dottedDay(text: string): string | null {
  const m = text.match(/\b(20\d\d)[.\s/-]+(\d{1,2})[.\s/-]+(\d{1,2})\b/);
  return m && Number(m[2]) <= 12 && Number(m[3]) <= 31 ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : null;
}

const DECISION_SHEET = /\bdecisions? sheet\b/i;

export function hullMeeting(html: string, page: string, id: number): (PaperMeeting & { committee: string }) | null {
  const parts = new Map<string, HTMLElement>();
  for (const dt of parse(html).querySelectorAll("dt")) {
    const dd = dt.nextElementSibling;
    if (dd?.tagName === "DD") parts.set(plain(dt.text).toLowerCase(), dd);
  }
  const words = (name: string) => plain(parts.get(name)?.text ?? "");
  const papers = (name: string) => (parts.has(name) ? links(parts.get(name)!, page) : []);
  const date = dottedDay(words("date")) ?? dayIn(words("date"));
  if (!date) return null;
  const [agenda, minutes, notice, rest] = [papers("agenda"), papers("minutes"), papers("notice of decisions"), papers("documents")];
  const documents = [...agenda, ...rest, ...notice, ...minutes].filter((l) => !isRecording(l.url));
  return {
    id,
    date,
    time: timeIn(words("time")),
    location: words("venue") || null,
    status: statusIn(`${words("date")} ${words("time")} ${words("venue")}`),
    documents,
    // A sheet of decisions is a table of four columns, which would be read as minutes and wrongly.
    minutes: minutes.filter((l) => !isRecording(l.url) && !ofAnotherDay(l, date) && !DECISION_SHEET.test(l.title)),
    agenda: agenda.length > 0,
    decisions: notice.length > 0 || minutes.some((l) => DECISION_SHEET.test(l.title)),
    recordingUrl: [...agenda, ...rest, ...notice, ...minutes].find((l) => isRecording(l.url))?.url ?? null,
    committee: words("committee"),
  };
}

/* Minutes */

export interface PaperItem {
  number: string;
  title: string;
  minutes: string;
}

/** What is printed on every page: "Anything is possible   2", "OFFICIAL", the head of Hull's columns. */
const PRINTED = /^\s*(?:anything is possible\s*\d*|official|this document was classi\S*ed as:.*|minute\s+description\/decision(?:\s+action)?|no\.(?:\s+by\/deadline)?)\s*$/i;
/** Tees Valley's Cabinet: "TVCA   APOLOGIES FOR ABSENCE", with the minute's number below, "55/26". Its scrutiny committee breaks that number over two lines, "10/26-" and "27". */
const ABOVE = /^\s*[A-Z]{2,8}\s{2,}(\S.*)$/;
const NUMBER_BELOW = /^\s*(\d{1,3}\/(?:20)?\d{2})(?:(-)\s*)?(?:\s{2,}(\S.*))?$/;
/** Its audit committee, "AGC 18/26   APOLOGIES FOR ABSENCE", a long title going on in capitals below, and Hull's, "15/26   APOLOGIES FOR ABSENCE". */
const BESIDE = /^\s*(?:([A-Z]{2,8})\s+)?(\d{1,3}\/(?:20)?\d{2})\s{2,}(\S.*)$/;
const NUMBER_ALONE = /^\s*\d{1,3}\/(?:20)?\d{2}(?=\s)/;
const CAPITALS = /^\s*(?=.*[A-Z\d])[^a-z]+$/;

/**
 * Where the last column of Hull's minutes starts, in points across the page: "Action by/Deadline", who is to do what. Its
 * words stand so close to the decision beside them that the text ran them together ("supports the proposal in Interim
 * principle"), so the minutes are read without it. Null for a document with no such column. `places` is `pdfText`'s.
 */
export function actionColumn(places: string): number | null {
  const words = [...places.matchAll(/<word xMin="([\d.]+)" yMin="[\d.]+" xMax="([\d.]+)"[^>]*>([^<]*)<\/word>/g)].map((m) => ({ from: Number(m[1]), to: Number(m[2]), word: m[3] }));
  const middle = words.find((w) => /^description\/decision$/i.test(w.word));
  const head = middle && words.find((w) => /^by\/deadline$/i.test(w.word) && w.from > middle.from);
  if (!head) return null;
  // The heading is in the middle of its column. The column starts where many words do and few run across, a little to the left.
  const score = (x: number) => words.filter((w) => Math.abs(w.from - x) < 1).length - words.filter((w) => w.from < x - 1 && w.to > x + 1).length;
  const start = Array.from({ length: 31 }, (_, n) => head.from - n).reduce((best, x) => (score(x) > score(best) ? x : best));
  return start - 1;
}

/** The minute of each item, or none where the document isn't set out in a way we know. Nothing is guessed. */
export function paperItems(text: string): PaperItem[] {
  const lines = text.split("\n").filter((l) => !PRINTED.test(l));
  const numberBelow = (n: number) => (lines[n]?.match(ABOVE) ? (lines[n + 1]?.match(NUMBER_BELOW) ?? null) : null);
  const starts = lines.flatMap((l, n) => {
    const below = numberBelow(n);
    if (below) {
      const title = l.match(ABOVE)![1];
      // Beside the number is the rest of a title in capitals, or the first words of the minute.
      const more = below[3] && CAPITALS.test(title) && CAPITALS.test(below[3]) ? below[3] : "";
      return [{ line: n, body: more || !below[3] ? n + 2 : n + 1, number: below[1], title: plain(`${title} ${more}`), broken: Boolean(below[2]) }];
    }
    const beside = numberBelow(n - 1) ? null : l.match(BESIDE);
    if (!beside || !(beside[1] || CAPITALS.test(beside[3]))) return [];
    const over = lines.slice(n + 1, n + 4).findIndex((x) => !CAPITALS.test(x));
    const more = CAPITALS.test(beside[3]) ? lines.slice(n + 1, n + 1 + Math.max(over, 0)) : [];
    return [{ line: n, body: n + 1 + more.length, number: beside[2], title: plain([beside[3], ...more].join(" ")), broken: false }];
  });
  // Printed at the foot of the last minute, and no part of it.
  while (lines.length && (!lines[lines.length - 1].trim() || /^\s*CHAIR CLOSED THE MEETING\b/.test(lines[lines.length - 1]))) lines.pop();
  // Hull's notice of when decisions take effect, printed across the page under the table, is no part of the last minute.
  const notice = lines.findIndex((l) => /^\s*The above (?:executive )?decisions will come into (?:force|effect)\b/i.test(l));
  if (notice > (starts.at(-1)?.line ?? 0)) lines.length = notice;
  if (starts.length >= 3)
    return starts.flatMap((s, i) => {
      const own = lines.slice(s.body, starts[i + 1]?.line ?? lines.length);
      if (s.body === s.line + 1 && own[0]) own[0] = own[0].replace(NUMBER_ALONE, (n) => " ".repeat(n.length));
      if (s.broken && own[0]) own[0] = own[0].replace(/^(\s*)(\d{2})(?=\s|$)/, "$1  ");
      const minutes = asParagraphs(own);
      return minutes ? [{ number: s.number, title: s.title, minutes }] : [];
    });
  const numbered = readMinutesPaper(lines.join("\n"), []);
  if (numbered.length < 3) return [];
  // A list inside one minute could pass for the minutes. Headings in capitals tell them apart, or short ones, each with
  // words under it, that hold most of what the document says.
  const capitals = numbered.filter((m) => CAPITALS.test(m.title)).length >= numbered.length * 0.8;
  const letters = (t: string) => t.replace(/\s+/g, "").length;
  const whole = numbered.length >= 5 && numbered.every((m) => m.text && m.title.length <= 90 && !/[.;:]$/.test(m.title)) && letters(numbered.map((m) => m.text).join("")) > letters(text) * 0.6;
  return capitals || whole ? numbered.filter((m) => m.text).map((m) => ({ number: m.number, title: m.title, minutes: m.text })) : [];
}
