/**
 * The Vale of Glamorgan Council doesn't use ModernGov. Its committees each
 * have a page listing meetings by municipal year, and each meeting has a page
 * with the agenda: numbered items, links to reports, and one minutes PDF.
 * Fixtures: pipeline/fixtures/vale/.
 */
import { parse, type HTMLElement } from "node-html-parser";
import { decisionOf } from "../lib/decided";
import { marksInPlace } from "../lib/text";
import { isProceduralItem } from "./moderngov";

export const VALE_BASE = "https://www.valeofglamorgan.gov.uk";
export const VALE_AGENDAS = `${VALE_BASE}/en/our_council/Council-Structure/minutes,_agendas_and_reports`;

const clean = (s: string | undefined | null) =>
  (s ?? "")
    .replace(/&nbsp;| /g, " ")
    .replace(/&ndash;/g, "–")
    .replace(/&rsquo;/g, "’")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

const abs = (href: string) => new URL(href.replace(/&amp;/g, "&"), VALE_BASE).toString();

const letters = (s: string) => s.replace(/&[a-z]+;|\W/gi, "");

export interface ValeCommitteeLink {
  url: string;
  /** The link's title, used until the committee's own page gives its name. */
  title: string | null;
}

/** Committee pages linked from the minutes, agendas and reports index. */
export function parseValeIndex(html: string): ValeCommitteeLink[] {
  const out = new Map<string, ValeCommitteeLink>();
  for (const a of parse(html).querySelectorAll("a")) {
    const href = a.getAttribute("href") ?? "";
    // Committee pages sit under /agendas/; meeting pages there have a year folder and are left out.
    if (!/^\/en\/our_council\/Council-Structure\/minutes,_agendas_and_reports\/agendas\/.+\.aspx$/i.test(href)) continue;
    if (/\/\d{4}\/[^/]+\.aspx$/i.test(href) || /Historic/i.test(href)) continue;
    const url = abs(href);
    if (!out.has(url)) out.set(url, { url, title: clean(a.getAttribute("title")) || null });
  }
  return [...out.values()];
}

/** A committee page's own name, from its heading. */
export function valeCommitteeName(html: string): string | null {
  return clean(parse(html).querySelector("h1")?.text) || null;
}

export interface ValeMeetingLink {
  /** The meeting page's address, which is also its identity. */
  url: string;
  date: string;
  /** "6.00pm" when a day has several meetings. */
  time: string | null;
  recording: string | null;
  decisionNotice: string | null;
}

/** Meetings linked from a committee page. Dates come from the page names, as yy-mm-dd. */
export function parseValeCommittee(html: string): ValeMeetingLink[] {
  const root = parse(html);
  const out = new Map<string, ValeMeetingLink>();
  for (const a of root.querySelectorAll("a")) {
    const href = a.getAttribute("href") ?? "";
    const m = href.match(/\/agendas\/[^"]+\/(\d{4})\/(\d{2})-(\d{2})-(\d{2})([^/]*)\.aspx$/i);
    if (!m) continue;
    const url = abs(href);
    if (out.has(url)) continue;
    const cell = a.closest("td") ?? a.parentNode;
    const links = cell?.querySelectorAll("a") ?? [];
    const time = to24(m[5]);
    out.set(url, {
      url,
      date: `20${m[2]}-${m[3]}-${m[4]}`,
      time,
      recording: links.map((l) => l.getAttribute("href") ?? "").find((h) => /youtu/.test(h)) ?? null,
      decisionNotice: (() => {
        const h = links.map((l) => l.getAttribute("href") ?? "").find((x) => /\.pdf$/i.test(x));
        return h ? abs(h) : null;
      })(),
    });
  }
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "").localeCompare(b.time ?? ""));
}

interface ValeDocument {
  title: string;
  url: string;
}

export interface ValeItem {
  /** What tells it apart within its meeting: its number, or its number and an application's reference. Its ID is made from this. */
  key: string;
  /** "6", or null for a planning application: the agenda lists those under an item, with no number of their own. */
  number: string | null;
  title: string;
  /** Text under the heading: sub-items, a motion's wording. */
  text: string | null;
  documents: ValeDocument[];
}

export interface ValeMeeting {
  committee: string | null;
  date: string | null;
  time: string | null;
  venue: string | null;
  minutes: string | null;
  urlCy: string | null;
  items: ValeItem[];
  /** Papers for several items at once, such as every planning report in one file. */
  papers: ValeDocument[];
  /** The first item under the notice that the press and public may be asked to leave, by its key. */
  privateFrom: string | null;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** "Monday, 5th October 2026 – 6.00pm" or "THURSDAY 24TH SEPTEMBER 2026 AT 2.00 PM" as date and time. */
export function valeDateTime(s: string): { date: string | null; time: string | null } {
  const t = clean(s);
  const m = t.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+),?\s+(\d{4})/i);
  const i = m ? MONTHS.indexOf(m[2].toLowerCase()) : -1;
  const date = m && i >= 0 ? `${m[3]}-${String(i + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
  return { date, time: to24(t) };
}

/** "6.00pm" or "2.00 PM" as "18:00", the form the rest of the site uses. */
export function to24(s: string): string | null {
  const tm = s.match(/(\d{1,2})[.:](\d{2})\s*([ap])\.?\s*m\b/i);
  if (!tm) return null;
  const h = (Number(tm[1]) % 12) + (tm[3].toLowerCase() === "p" ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${tm[2]}`;
}

/** An item's heading starts with its number, "6. Amendments to …", sometimes split by markup ("1 4.") or typed with two dots. */
const NUMBERED = /^(\d{1,2})\s?(\d)?\s?\.{1,2}\s*(?!\d)(.*)$/;

/** The reference of a planning application: 2025/00668/FUL. */
const REFERENCE = /^\d{4}\/\d{4,5}\/[A-Z0-9]{2,5}$/;

/** What stands above the items that a committee may ask the press and public to leave for. */
const NOTICE = /^THE PUBLIC AND PRESS MAY BE EXCLUDED/i;

/** What stands between items and belongs to none: who reports on the next ones, links to the minutes, page numbers in the reports, the notice about private items. */
const BETWEEN =
  /^(\[?View Minutes?\]?|PART I+\b.*|References?\s*[–-]?|(Reports?|Matters?)\b.*[–-]|Reports? (of|from|referred)\b[^.]*|Page No\.?|\d{1,3}(\s?[–-]\s?\d{1,3})?|THE PUBLIC AND PRESS MAY BE EXCLUDED.*)$/i;

/** Links to papers, which are kept as documents: "[View Appendix 1]". */
const LINKS = /\s*[[(]\s*View\b[^\])]*[\])]/gi;

/** Where an agenda stops: the officer who signs it, then who to ask for help, who sits on the committee and how meetings are recorded. */
function agendaEnd(texts: string[]): number {
  const signed = texts.findIndex((t) => /^(Chief Executive|Managing Director|.{0,60}\bSecretary)$/i.test(t));
  if (signed > 0) {
    // The officer's name is on the line above.
    const name = texts.slice(0, signed).findLastIndex(Boolean);
    return name > 0 && !NUMBERED.test(texts[name]) ? name : signed;
  }
  const end = texts.findIndex((t) =>
    /^(A version of this Agenda|This document is available in Welsh|Local Government \(Access to Information\)|Should you require support|To Members of\b)/i.test(t),
  );
  return end < 0 ? texts.length : end;
}

/**
 * One meeting's page: the details, then numbered agenda items. An item's number and title are in one paragraph, or in
 * two cells of a table, as they have been for planning since September 2025. Planning applications are rows of the
 * same table: a reference, a place and a page number.
 */
export function parseValeMeeting(html: string): ValeMeeting {
  const root = parse(html);
  // The details come as a table on some pages and as paragraphs on others: read them from the page's text.
  const flat = clean(root.querySelector("body")?.text ?? root.text);
  const head = flat.slice(flat.search(/Notice of Meeting/i));
  const field = (re: RegExp) => clean(head.match(re)?.[1]) || null;
  const committee = field(/Notice of Meeting:?\s*(.+?)\s*Date and time/i);
  const when = valeDateTime(field(/of Meeting:?\s*(.+?)\s*(?:Type\s*\/\s*)?Venue/i) ?? "");
  const venue = field(/(?:Type\s*\/\s*)?Venue:?\s*(.+?)\s*(?:Agenda\b|PART I\b|1\.\s)/i)?.replace(/\.$/, "") ?? null;
  const items: ValeItem[] = [];
  const papers: ValeDocument[] = [];
  let urlCy: string | null = null;
  const main = root.querySelector("#Main-Content-Container") ?? root;
  const paragraphs = main.querySelectorAll("p");
  const texts = paragraphs.map((p) => clean(p.text));
  // Each item links to the same minutes, as "View Minute" on most pages and "Minutes" on some. This meeting's have its
  // date in their address. The agenda's own "2. Minutes." can lead to the last meeting's, under the same word.
  const pdfs = main.querySelectorAll("a").filter((a) => /\.pdf$/i.test(a.getAttribute("href") ?? ""));
  const says = (words: string | undefined) => /^\W*(view )?minutes?\W*$/i.test(clean(words));
  const ours = pdfs.find((a) => when.date && a.getAttribute("href")!.includes(when.date.slice(2)) && (says(a.text) || says(a.getAttribute("title"))));
  const link = ours ?? pdfs.find((a) => says(a.text) && (/view/i.test(a.text) || !/^\d{1,2}\W+minutes\b/i.test(clean(a.closest("p")?.text))));
  const minutes = link ? abs(link.getAttribute("href")!) : null;
  /** The minutes of another meeting, linked where this one approves them, are kept with that meeting. A meeting's own papers have its date in their address. */
  const kept = (url: string) => url !== minutes && !(/minutes[^/]*\.pdf$/i.test(url) && !(when.date && url.includes(when.date.slice(2))));
  const end = agendaEnd(texts);
  let privateFrom: string | null = null;
  let underNotice = false;
  let last = 0;
  /** A number or a reference whose title is in the next cell. */
  let waiting: Pick<ValeItem, "key" | "number"> | null = null;
  const add = (it: Pick<ValeItem, "key" | "number">, title: string, documents: ValeDocument[]) => {
    waiting = null;
    if (!items.some((x) => x.key === it.key)) items.push({ ...it, title, text: null, documents });
    if (underNotice) privateFrom ??= it.key;
  };
  for (const [n, p] of paragraphs.entries()) {
    const links = p.querySelectorAll("a");
    for (const a of links) {
      const href = a.getAttribute("href") ?? "";
      if (!urlCy && /^\/cy\/.*\/agendas\//i.test(href)) urlCy = abs(href);
    }
    if (n >= end) continue;
    // A link to the minutes says nothing about the item it stands beside.
    const text = links.some((a) => abs(a.getAttribute("href") ?? "") === minutes && letters(a.text) === letters(texts[n])) ? "" : texts[n];
    if (NOTICE.test(text)) underNotice = true;
    const held = (url: string) => papers.some((d) => d.url === url) || items.some((i) => i.documents.some((d) => d.url === url));
    const documents = links
      .map((a) => ({ title: clean(a.text).replace(/^View (?=[A-Z])/, ""), url: abs(a.getAttribute("href") ?? "") }))
      .filter((d) => /\.pdf$/i.test(d.url) && kept(d.url) && !held(d.url));
    const m = text.match(NUMBERED);
    // Numbered lists inside an item (a motion's points) restart at 1: items run in sequence.
    if (m && Number(m[1] + (m[2] ?? "")) === last + 1) {
      last++;
      const it = { key: String(last), number: String(last) };
      const title = m[3].replace(LINKS, "").replace(/\s*[–-]\s*$/, "");
      if (title) add(it, title, documents);
      else waiting = it;
      continue;
    }
    if (last && REFERENCE.test(text)) {
      waiting = { key: `${last} ${text}`, number: null };
      continue;
    }
    if (waiting && text && !BETWEEN.test(text)) {
      const title = text.replace(LINKS, "").replace(/\s*[–-]\s*$/, "");
      add(waiting, waiting.number ? title : `${waiting.key.split(" ")[1]}: ${title}`, documents);
      continue;
    }
    // Anything else belongs to the item above it: sub-items and their reports.
    const current = items[items.length - 1];
    if (!current || !text || BETWEEN.test(text)) continue;
    // The planning reports come in one file, linked at the head of the table that lists the items they are for.
    if (documents.length && opensTable(p, texts, paragraphs)) {
      papers.push(...documents);
      continue;
    }
    current.documents.push(...documents);
    const words = text.replace(LINKS, "").trim();
    if (words) current.text = current.text ? `${current.text}\n${words}` : words;
  }
  return { committee, date: when.date, time: when.time, venue, minutes, urlCy, items, papers, privateFrom };
}

/** Whether a paragraph stands in a table of agenda items, above the first of them. */
function opensTable(p: HTMLElement, texts: string[], paragraphs: HTMLElement[]): boolean {
  const table = p.closest("table");
  if (!table) return false;
  const first = paragraphs.findIndex((x, i) => NUMBERED.test(texts[i]) && x.closest("table") === table);
  return first > paragraphs.indexOf(p);
}

export interface ValeMinute {
  /** The Vale's running minute number, which continues across meetings ("270", "C30" in Cabinet, "538a"), a letter ("a"), or nothing. */
  number: string;
  title: string;
  text: string;
}

export interface ValeMinutes {
  /** What stands above the first minute: the meeting's name, when it was held and who was present. */
  top: string;
  list: ValeMinute[];
}

/** What is printed at the top or foot of each page: its number, the file it is kept in, the clerk's initials. */
const FURNITURE = [
  /^\s*(No\.?\s*\d{0,4}|\d{1,4})\s*$/,
  /^\s*(TRIM|Dept\.? ?Democratic)\b/,
  /\bMinutes( and DN| Special\b.{0,12})?\s*\([A-Z/]{2,9}\)\s*$/,
  /^\s*(Minutes\s*[–-]\s*[A-Z]{0,4}|\d{2}-\d{2}-\d{2}\s*\([A-Z/]{2,9}\)|Cabinet \d{4})\s*$/,
  // The raised letters of "12th", which the PDF sets on a line of their own above the number.
  /^\s*((st|nd|rd|th)\s*)+$/,
];

const inCapitals = (s: string) => /[A-Z]/.test(s) && s === s.toUpperCase();
const CLOSED = /[–-]\s*$/;
/** Lines in capitals that end with a dash and say what was decided. They head nothing. */
const DECISION = /^(RESOLVED|RECOMMENDED|AGREED|NOTED|APPROVED|REFUSED|DEFERRED|WITHDRAWN|REASONS?|CONDITIONS?|PART I+|N\.?B)\b/;

type Start = Pick<ValeMinute, "number" | "title">;

/** The minutes cut at each heading. A heading can run over several lines, up to the dash that closes it. */
function cut(lines: string[], start: (line: string, above: string) => Start | null, runsOn: (line: string, title: string) => boolean, accept: (h: Start) => boolean): ValeMinutes {
  const out: ValeMinute[] = [];
  let top = "";
  for (let i = 0; i < lines.length; i++) {
    const h = start(lines[i], lines[i - 1] ?? "");
    if (h) {
      let title = h.title.trim();
      let end = i;
      while (end + 1 < lines.length && lines[end + 1].trim() && runsOn(lines[end + 1].trim(), title)) title += ` ${lines[++end].trim()}`;
      if (accept({ number: h.number, title })) {
        out.push({ number: h.number, title: clean(title.replace(CLOSED, "")), text: "" });
        i = end;
        continue;
      }
    }
    if (out.length) out[out.length - 1].text += `${lines[i]}\n`;
    else top += `${lines[i]}\n`;
  }
  return { top, list: out.map((x) => ({ ...x, text: x.text.replace(/\n{3,}/g, "\n\n").trim() })) };
}

/** The ways the council has headed its minutes. The usual one is a running number and a title in capitals, "270  ANNOUNCEMENT –" ("C30" in Cabinet, "20." in May 2025). */
const HEADINGS: Array<(lines: string[]) => ValeMinutes> = [
  (lines) => {
    let last = -1;
    return cut(
      lines,
      (line) => {
        const m = line.match(/^(\s{0,3})(C?\d{1,4}[a-z]?)(\.?)\s+(\S.*)$/);
        if (!m || !inCapitals(m[4])) return null;
        // A list inside a minute can look like this too, so a number with a full stop, or set in from the edge, has to be the next one.
        if ((m[1] || m[3]) && last >= 0 && Number(m[2].replace(/\D/g, "")) !== last + 1) return null;
        return { number: m[2], title: m[4] };
      },
      (line) => inCapitals(line) && !DECISION.test(line),
      (h) => {
        const number = Number(h.number.replace(/\D/g, ""));
        if (!CLOSED.test(h.title) && number !== last + 1) return false;
        last = number;
        return true;
      },
    );
  },
  // Licensing panels, joint committees and forums: a letter and a title in ordinary type, "(a)  Apologies for Absence –".
  (lines) => {
    let next = 0;
    return cut(
      lines,
      (line) => {
        const m = line.match(/^\s*\(([a-z])\)\s+(\S.*)$/);
        return m && m[1].charCodeAt(0) - 97 === next ? { number: m[1], title: m[2] } : null;
      },
      (_, title) => !CLOSED.test(title) && title.length < 300,
      (h) => {
        if (!CLOSED.test(h.title)) return false;
        next++;
        return true;
      },
    );
  },
  // From November 2024 to May 2025: the title in capitals, with nothing before it.
  (lines) =>
    cut(
      lines,
      (line, above) => (!above.trim() && inCapitals(line) && !/^\s*[\d(]/.test(line) && !DECISION.test(line.trim()) ? { number: "", title: line } : null),
      (line) => inCapitals(line) && !DECISION.test(line),
      (h) => CLOSED.test(h.title),
    ),
];

/** The minutes PDF's text, split at each minute, whichever way they are headed: the way that finds the most. Page headers and footers are dropped. */
export function splitValeMinutes(text: string): ValeMinutes {
  const lines = text
    .replace(/\f/g, "\n")
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => !FURNITURE.some((f) => f.test(l)));
  return HEADINGS.map((read) => read(lines)).reduce((best, found) => (found.list.length > best.list.length ? found : best));
}

/**
 * Whether the minutes a page links to are its own meeting's: the day is in their address or at their head. An agenda links
 * to the last meeting's too. A meeting put off has the first day on its page and the day it went on in the page's address.
 */
export function areValeMinutesOf(m: Pick<ValeMeeting, "date" | "minutes">, top: string, page = ""): boolean {
  const { date } = valeDateTime(top);
  const days = [m.date?.slice(2), page.match(/\/(\d{2}-\d{2}-\d{2})[^/]*$/)?.[1]].filter((d) => d !== undefined);
  return !date || !days.length || days.some((d) => date.endsWith(d) || m.minutes!.includes(d));
}

/** Each application under a planning minute starts with its reference and the day the council received it. */
const RECEIVED = /^(?=\d{4}\/\d{4,5}\/[A-Z0-9]{2,5}\s+Received\b)/m;

/** A permission's numbered conditions, often 20 pages of them, up to the reason for the decision. The minute holds them all. */
const CONDITIONS = /(subject to the following conditions?(?:\(s\))?\s*[:–-]?)\s*\n\s*1\.\s[\s\S]*?(?=^Reasons? for (?:decision|recommendation)|(?![\s\S]))/im;

/** What the committee decided on a planning application, from the line that says so. */
export function applicationDecision(minute: string): string | null {
  const said = minute.match(/^\s*((RESOLVED|APPROVED|REFUSED|DEFERRED|WITHDRAWN|THIS APPLICATION WAS WITHDRAWN|Deemed planning consent)\b[\s\S]*)/m)?.[1];
  return said?.replace(CONDITIONS, "$1\n[…]\n\n").trim() ?? null;
}

/** What was decided, item by item. An item that only lists planning applications has no decision of its own: each of them has. */
export function valeDecisions(items: ValeItem[], minutes: ReadonlyMap<string, string>): Array<{ key: string; text: string }> {
  return items.flatMap((it) => {
    const minute = minutes.get(it.key);
    if (!minute || isProceduralItem(it.title)) return [];
    if (!RECEIVED.test(minute) && items.some((i) => i.key.startsWith(`${it.key} `))) return [];
    const text = it.number === null ? applicationDecision(minute) : decisionOf({ title: it.title, minutes: minute, decision: null });
    return text ? [{ key: it.key, text }] : [];
  });
}

/** The minutes break a line at about 80 letters. A line this long, with the word that came next, was full. */
const FULL_LINE = 68;
/** The start of an entry in a list, or of a line that says what was decided: it stays on a line of its own. */
const OWN_LINE = /^\s*(?:[•·▪*–-]\s|\(?(?:\d{1,3}|[a-z]|[ivx]{1,4})(?:\s?&\s?\d{1,3})?[.)]\s|(?:RESOLVED|RECOMMENDED|AGREED|NOTED|APPROVED|REFUSED|DEFERRED|WITHDRAWN)\b|Reasons? for\b)/;
/** Two or more columns, set out with spaces. The number or bullet of an entry in a list stands apart from its text too. */
const inColumns = (line: string) => /[^\s.)]\s{3,}\S/.test(line.replace(/^\s*[•·▪*–-]\s+/, ""));

/**
 * Sentences that the PDF broke at the edge of its page, joined up again: our pages set their own width, and on a phone
 * every other line ended after a word or two. Short lines, headings, lists and tables stay as they are, and nothing but
 * white space changes. A sentence that ran on over the page goes on too, where its next word has a small letter.
 */
export function joinLines(text: string): string {
  const out: string[] = [];
  let above = "";
  let blank = false;
  for (const line of marksInPlace(text).split("\n")) {
    const words = line.trim();
    if (!words) {
      blank = true;
      continue;
    }
    const last = above.trim();
    const full = above.trimEnd().length + 1 + words.split(/\s/, 1)[0].length >= FULL_LINE;
    const overThePage = /^[a-z]/.test(words) && /[a-z,]$/i.test(last);
    // A heading in capitals ends with its line. So does each drawing in a list of them, which all start with the same number.
    const drawings = last.slice(0, 6) === words.slice(0, 6) && /\d/.test(words.slice(0, 14));
    const apart = drawings || inCapitals(last) !== inCapitals(words);
    if (last && full && (!blank || overThePage) && !apart && !OWN_LINE.test(line) && !inColumns(above) && !inColumns(line)) out[out.length - 1] += ` ${words}`;
    else out.push(...(blank && out.length ? ["", line.trimEnd()] : [line.trimEnd()]));
    above = line;
    blank = false;
  }
  return out.join("\n");
}

const STOP = new Set(["the", "of", "to", "and", "a", "an", "for", "in", "on", "from", "by", "with", "any", "receive", "approve", "council", "meeting", "held", "report", "reports", "ref", "mo", "hlds", "dcr"]);
const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .replace(/\([^)]*\)/g, " ")
      .replace(/[^a-z0-9 ]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1 && !STOP.has(w))
      .map((w) => w.replace(/(ies|s)$/, (x) => (x === "ies" ? "y" : ""))),
  );

/** A vote on how the next business is taken: in private, or although it came too late for the agenda. The minutes give it a heading of its own. */
const LEADS_IN = /^(EXCLUSION OF\b.*\b(PRESS|PUBLIC)|MATTERS? WHICH THE\b.*\bDECIDED\b.*\bURGENT)\b/i;

export interface ValeMatches {
  /** Each item's minute, by the item's key. */
  minutes: Map<string, string>;
  /** The votes that led to an item, taken before it: to meet in private, or to hear urgent business. */
  before: Map<string, string>;
  /** Minutes that fit no item. */
  unplaced: ValeMinute[];
}

/**
 * Which agenda item each minute belongs to. A minute is scored against each
 * item by how many of its title's words appear in the item's title, text or
 * reports' titles, or how many of the item's own words appear in the minute's
 * title: either can be the shorter. Minutes follow the agenda's order, so the
 * matching keeps that order (several minutes may share an item) and maximises
 * the total score. A minute that matches nothing well, such as an announcement
 * before the agenda, is left out; any but an announcement is listed as
 * unplaced. A vote on how the next business is taken goes with that business.
 * Planning applications share one minute, which is split between them. The
 * minutes are keyed by `key`.
 */
export function matchValeMinutes(all: ValeItem[], minutes: ValeMinute[], privateFrom: string | null = null): ValeMatches {
  const items = all.filter((i) => i.number !== null);
  const itemWords = items.map((it) => words(`${it.title} ${it.text ?? ""} ${it.documents.map((d) => d.title).join(" ")}`));
  // Years and amounts are in many titles, so they don't count towards an item's name.
  const names = items.map((it) => [...words(it.title)].filter((w) => !/\d/.test(w)));
  const scores = minutes.map((m) => {
    const want = [...words(m.title)];
    return items.map((it, i) => {
      if (!want.length || (LEADS_IN.test(m.title) && !LEADS_IN.test(it.title))) return 0;
      const found = want.filter((w) => itemWords[i].has(w)).length / want.length;
      const named = names[i].filter((w) => want.includes(w)).length / names[i].length;
      // An item called by one word alone ("Enforcement") has to be what the minute's title starts with.
      const counts = names[i].length > 1 || (/^\W*[a-z]+\W*$/i.test(it.title) && names[i][0] === want[0]);
      const s = counts ? Math.max(found, named) : found;
      return s >= 0.6 ? s : 0;
    });
  });
  const M = minutes.length;
  const N = items.length;
  // best[i][last + 1]: best total for minutes i.. when the previous match was item `last` (-1 for none).
  // A minute may join the previous minute's item, at a small cost, so items with sub-items can hold several.
  const SHARE = 0.25;
  const memo = new Map<number, { total: number; k: number }>();
  const solve = (i: number, last: number): { total: number; k: number } => {
    if (i === M) return { total: 0, k: -1 };
    const key = i * (N + 1) + last + 1;
    const hit = memo.get(key);
    if (hit) return hit;
    let best = { total: solve(i + 1, last).total, k: -1 };
    for (let k = Math.max(last, 0); k < N; k++) {
      const s = scores[i][k] - (k === last ? SHARE : 0);
      if (scores[i][k] <= 0 || s <= 0) continue;
      const total = s + solve(i + 1, k).total;
      if (total > best.total + 1e-9) best = { total, k };
    }
    memo.set(key, best);
    return best;
  };
  const byItem = new Map<number, ValeMinute[]>();
  const itemOf = new Map<number, number>();
  const left: number[] = [];
  let last = -1;
  for (let i = 0; i < M; i++) {
    const { k } = solve(i, last);
    if (k < 0) {
      left.push(i);
      continue;
    }
    byItem.set(k, [...(byItem.get(k) ?? []), minutes[i]]);
    itemOf.set(i, k);
    last = k;
  }
  // Business taken out of turn: a minute left over goes to the item it plainly names, where that has none yet.
  const loose = left.filter((i) => {
    const best = Math.max(...scores[i].map((s, k) => (byItem.has(k) ? 0 : s)));
    if (best < 0.8) return true;
    const k = scores[i].findIndex((s, k) => s === best && !byItem.has(k));
    byItem.set(k, [minutes[i]]);
    itemOf.set(i, k);
    return false;
  });
  const before = new Map<string, string>();
  const unplaced = loose.flatMap((i) => {
    if (/^ANNOUNCEMENT/i.test(minutes[i].title)) return [];
    if (!LEADS_IN.test(minutes[i].title)) return [minutes[i]];
    const next = minutes.findIndex((m, j) => j > i && !LEADS_IN.test(m.title));
    const key = items[itemOf.get(next) ?? -1]?.key ?? (/^EXCLUSION/i.test(minutes[i].title) ? privateFrom : null);
    if (!key) return [minutes[i]];
    before.set(key, [before.get(key), minutes[i].text].filter(Boolean).join("\n\n"));
    return [];
  });
  const out = new Map<string, string>();
  for (const [k, list] of byItem) {
    // One minute: its text. Several: each under its own title.
    const whole = list.length === 1 ? list[0].text : list.map((m) => `${m.title}\n${m.text}`).join("\n\n");
    const kept: string[] = [];
    for (const part of whole.split(RECEIVED)) {
      const key = `${items[k].key} ${part.split(/\s/, 1)[0]}`;
      if (all.some((i) => i.key === key) && !out.has(key)) out.set(key, part.trim());
      else kept.push(part);
    }
    const rest = kept.join("").trim();
    if (rest) out.set(items[k].key, rest);
  }
  return { minutes: out, before, unplaced };
}

export interface ValeCouncillor {
  url: string;
  /** "Anne Asbrey", from the council's "Asbrey, Anne". */
  name: string;
  first: string;
  surname: string;
  party: string | null;
  ward: string | null;
  photoUrl: string | null;
}

/** The councillor cards on the Vale's councillors page: name, party, ward and photo. */
export function parseValeCouncillors(html: string): ValeCouncillor[] {
  const out: ValeCouncillor[] = [];
  for (const card of parse(html).querySelectorAll(".councillor-item")) {
    const a = card.querySelector("a");
    const href = a?.getAttribute("href");
    const listed = clean(card.querySelector("h3")?.text);
    if (!href || !listed) continue;
    // Usually "Surname, First"; a few cards leave out the comma ("Brooks Bronwen").
    const [surnameRaw, firstRaw] = listed.includes(",")
      ? listed.split(",").map((x) => x.trim())
      : [listed.split(" ").slice(0, -1).join(" "), listed.split(" ").slice(-1)[0]];
    const first = firstRaw.split(" ")[0];
    const ps = card.querySelectorAll("p").map((p) => clean(p.text));
    const img = card.querySelector("img")?.getAttribute("src");
    out.push({
      url: abs(href),
      name: `${firstRaw} ${surnameRaw}`.replace(/\s+/g, " ").trim(),
      first,
      surname: surnameRaw,
      party: ps[0] || null,
      ward: ps[1] || null,
      photoUrl: img ? abs(img) : null,
    });
  }
  return out;
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b(dr|mr|mrs|ms|miss|prof)\b\.?/g, " ")
    .replace(/[^a-z' -]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export interface ValeAttendee {
  /** As printed: "N.C. Thomas", or "Neil Thomas" in the Council's own minutes. */
  name: string;
  status: "present" | "substitute" | "in_attendance" | "apologies";
  /** "Chair" or "Vice-Chair", where the minutes say so. */
  role: string | null;
}

/** Someone from another council, or a lay member: never matched to a councillor who has the same surname and initial. */
const OUTSIDER = /\b(Town|Community|City|County|Borough)\b.*\bCouncil\b|\b(lay|independent|co-?opted)\b/i;

/** Posts that only a councillor holds, as the minutes give them after a name. A forum of the public has a chair too. */
const EXECUTIVE = /\b(Leader|Cabinet Member|Mayor)\b/i;
const MEMBER = /^((Vice-?\s?)?Chair(man|woman|person)?$|Substitute\b)|\b(Leader|Cabinet Member|Mayor)\b/i;
const TITLE = /\b(Mr|Mrs|Ms|Miss|Messrs|Rev|Revd|Reverend|Prof|Professor)\b/;

/**
 * The councillors in a list such as "Councillor A. Jones (Chair); Councillors: B. Evans, C. Rees and D. Pugh; and
 * Mr. E. Lloyd (Lay Member)". What stands in brackets after a name says who chaired and who isn't one of the council's.
 */
function councillorsIn(list: string, status: ValeAttendee["status"]): ValeAttendee[] {
  const notes: string[] = [];
  const flat = list.replace(/\(([^)]*)\)/g, (_, note: string) => `<${notes.push(note.trim()) - 1}>`).replace(/\s+/g, " ");
  const noteOf = (x: string) => notes[Number(x.match(/<(\d+)>/)?.[1] ?? -1)] ?? "";
  let listed = false;
  return flat.split(";").flatMap((g) => {
    const titled = /\bCouncillor/.test(g);
    const people = g
      .replace(titled ? /^.*?(?=\b((Town|Community)\S* )*Councillor)/ : "", "")
      .split(/,|\band\b|(?=\b(?:Town|Community)[^,]* Councillor)/)
      .filter((x) => !/^\s*(Town|Community)\b/.test(x));
    // Officers, lay members and the public are listed without the title, in groups of their own. So are councillors, after
    // the first of them or with a post that only a councillor holds.
    const others = !titled && people.some((x) => TITLE.test(x) || (noteOf(x) && !MEMBER.test(noteOf(x))));
    const known = titled || (listed && !others);
    listed ||= titled;
    return people.flatMap((x) => {
      const note = noteOf(x);
      const name = x.replace(/<\d+>|\bCouncillors?\b:?|\.\s*$/g, " ").replace(/\s+/g, " ").trim();
      if (!/[A-Za-z]{2}/.test(name) || OUTSIDER.test(note) || !(known || (EXECUTIVE.test(note) && !TITLE.test(x)))) return [];
      const role = note.match(/^(Vice-?\s?)?Chair(man|woman|person)?\b/i)?.[0] ?? null;
      return [{ name, status: /^Substitute/i.test(note) ? ("substitute" as const) : status, role }];
    });
  });
}

/** Each list at the top of the minutes, with the words before it. A list ends with its paragraph, or where the next one starts. */
const LISTS = /(Also present|Present|Representing\b[^:–]*)\s*[:–]([\s\S]*?)(?=(?:Also present|Representing\b[^:–]*)\s*[:–]|\n\s*\n|(?![\s\S]))/gi;

/**
 * The council's own councillors listed above the first minute: "Present:", then "Also present:" for those who don't
 * sit on the committee. A committee shared with others lists them by who they represent, and only its own are taken.
 */
export function valePresent(top: string): ValeAttendee[] {
  return [...top.matchAll(LISTS)].flatMap(([, label, list]) => {
    if (/^Representing/i.test(label) && !/Vale of Glamorgan/i.test(label)) return [];
    return councillorsIn(list, /^Also/i.test(label) ? "in_attendance" : "present");
  });
}

/** Councillors in the minute recording apologies ("This was received from Councillor N.J. Wood."). */
export function valeApologies(minutes: ValeMinute[]): ValeAttendee[] {
  const m = minutes.find((x) => /^APOLOG/i.test(x.title));
  if (!m || /\bnone\b|no apologies/i.test(m.text)) return [];
  // Up to the full stop that ends the sentence, past those after initials and titles.
  return councillorsIn(m.text.match(/received from\s+((?:\b(?:Mrs?|Ms|Dr|Prof|Rev)\.|\b[A-Z]\.|[^.])*)/)?.[1] ?? "", "apologies");
}

/** The council's own councillors the minutes name as there or sending apologies. */
export function valeAttendance({ top, list }: ValeMinutes): ValeAttendee[] {
  // Where members are listed council by council, the apologies don't say whose they are.
  const shared = /^\s*Representing\b[^:–]*\bCouncil\s*[:–]/m.test(top);
  return [...valePresent(top), ...(shared ? [] : valeApologies(list))];
}

/** Short names in the minutes that start with another letter than the name on the council's list. */
const SHORT_NAMES: Record<string, string> = { millie: "amelia", bill: "william", bob: "robert", ted: "edward", tony: "anthony", peggy: "margaret" };

/**
 * Which councillor a name in the minutes is: the full name when it matches
 * exactly, otherwise surname and first initial ("N.J. Wood"), and only when
 * that points to one councillor.
 */
export function matchValeName<T extends { name: string; first: string; surname: string }>(name: string, list: T[]): T | null {
  const n = fold(name);
  const exact = list.filter((c) => fold(c.name) === n || fold(`${c.first} ${c.surname}`) === n);
  if (exact.length === 1) return exact[0];
  const words = n.split(" ");
  const surname = words[words.length - 1];
  const bySurname = list.filter((c) => fold(c.surname).split(" ").pop() === surname || fold(c.surname) === words.slice(1).join(" "));
  // A surname is enough only where the minutes give no more: a former councillor or a guest can share it.
  const fits = words.length > 1 ? bySurname.filter((c) => fold(c.first)[0] === (SHORT_NAMES[words[0]] ?? words[0])[0]) : bySurname;
  return fits.length === 1 ? fits[0] : null;
}

export interface ValeProfile {
  email: string | null;
  phone: string | null;
  /** The "Council Roles" list, as the council words it ("Planning Committee"), with any end date it gives ("Until 13 July"). */
  roles: Array<{ name: string; until: string | null }>;
  /** The council's own attendance table for the current municipal year. */
  attendance: {
    /** "from the Annual Meeting on 13 May 2026 to the Annual Meeting on 24 May 2027" */
    period: string | null;
    rows: Array<{ name: string; url: string | null; held: number | null; attended: number | null; apologies: number | null }>;
  } | null;
}

/** A councillor's own page on the Vale's site: contact details, roles and the council's attendance record. */
export function parseValeProfile(html: string): ValeProfile {
  const root = parse(html);
  const email = root.querySelector(".sys_Contact-icons-email a[href^='mailto:']")?.getAttribute("href")?.slice(7).trim() || null;
  const phoneRaw = clean(root.querySelector(".sys_Contact-icons-telephone")?.text);
  const phone = /\d{4}/.test(phoneRaw) ? phoneRaw : null;

  const roles: ValeProfile["roles"] = [];
  const rolesHead = root.querySelectorAll("h3").find((h) => /^council roles$/i.test(clean(h.text)));
  for (let el = rolesHead?.nextElementSibling; el && el.tagName === "P"; el = el.nextElementSibling) {
    const text = clean(el.text);
    if (!text || text.startsWith("*")) continue;
    const until = text.match(/\(until\s+([^)*]+)\**\)\s*$/i)?.[1].trim() ?? null;
    roles.push({ name: text.replace(/\s*\(until[^)]*\)\s*$/i, "").trim(), until });
  }

  let attendance: ValeProfile["attendance"] = null;
  const attHead = root.querySelectorAll("h3").find((h) => /^attendance at meetings$/i.test(clean(h.text)));
  const table = attHead?.parentNode?.querySelector("table");
  if (attHead && table) {
    const periodP = attHead.nextElementSibling;
    const period = periodP && /^\(.*\)$/.test(clean(periodP.text)) ? clean(periodP.text).slice(1, -1).trim() : null;
    const num = (s: string | undefined) => {
      const t = clean(s);
      return /^\d+$/.test(t) ? Number(t) : null;
    };
    const rows = table
      .querySelectorAll("tr")
      .map((tr) => tr.querySelectorAll("td"))
      .filter((tds) => tds.length >= 5)
      .map((tds) => {
        const a = tds[0].querySelector("a");
        return {
          name: clean(tds[0].text),
          url: a?.getAttribute("href") ? abs(a.getAttribute("href")!) : null,
          held: num(tds[1].text),
          attended: num(tds[2].text),
          apologies: num(tds[4].text),
        };
      })
      .filter((r) => r.name);
    attendance = { period, rows };
  }
  return { email, phone, roles, attendance };
}

/** A committee name reduced to its words, so "Scrutiny (Place)" and "Place Scrutiny Committee" match. */
export function valeCommitteeKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && !["committee", "the", "of", "and", "including", "annual", "meeting"].includes(w))
    .sort()
    .join(" ");
}
