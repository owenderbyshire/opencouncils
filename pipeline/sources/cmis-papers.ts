/**
 * A meeting's own page on CMIS (Civica's committee system): what is on its agenda, its papers and who came. Read from
 * Norwich's and Warwick's pages on 25 December 2026. Norwich types each agenda into the system, item by item, with the
 * papers under each. Warwick puts up documents alone, so its items come from the agenda, which is a PDF
 * (`agendaItems`), and each paper goes to the item its title names (`placePapers`).
 */
import { parse, type HTMLElement } from "node-html-parser";
import { asParagraphs, PART } from "../lib/minutes-paper";
import { decodeEntities } from "../lib/text";
import { parseCmisWhen } from "./cmis";

export interface CmisPaper {
  title: string;
  url: string;
  /** What names the document in its address. The rest of the address says how to show it. */
  key: string;
}

/** A paper with the appendices listed under it. */
export interface CmisPaperGroup extends CmisPaper {
  appendices: CmisPaper[];
}

export interface CmisItem {
  /** As the council numbers it: "7", or "16a" for one of several motions. Null where the agenda gives it no number. */
  number: string | null;
  title: string;
  /** What stands under the title: what the item is for, or that its report is not published. */
  text: string | null;
  papers: CmisPaper[];
}

export interface CmisAttendee {
  /** The councillor's own number. */
  id: number;
  status: "present" | "in_attendance" | "apologies" | "absent";
}

export interface CmisMeetingPage {
  committee: string;
  date: string | null;
  time: string | null;
  items: CmisItem[];
  /** The papers for the whole meeting, and those that no item has claimed. */
  papers: CmisPaperGroup[];
  attendance: CmisAttendee[];
  /** The later pages of the lists of who came, 25 names to a page. */
  more: Array<{ status: CmisAttendee["status"]; page: number; url: string }>;
}

const oneLine = (s: string) => decodeEntities(s).replace(/\s+/g, " ").trim();
/** An element's words as lines, one for each paragraph or entry in a list. */
const lines = (el: HTMLElement | null) =>
  (el?.innerHTML ?? "")
    .replace(/<br\b[^>]*>|<\/(?:p|li|div|h\d|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .split("\n")
    .map(oneLine)
    .filter(Boolean);

/** The minutes of the part of a meeting held in private. They are never published. */
const PRIVATE_MINUTES = /\b(?:exempt|confidential|private)\b.*\bminutes\b/i;

/** A document's title without what the council's filing adds to it: "Appendix_A.pdf". */
const paperTitle = (s: string) =>
  oneLine(s)
    .replace(/\.(?:pdf|docx?|xlsx?)$/i, "")
    .replace(/_+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** What names a document in its address: the first thing after the "?". */
export const paperKey = (url: string): string => [...new URL(url).searchParams][0]?.[1] || url;

function paper(a: HTMLElement | null, pageUrl: string): CmisPaper | null {
  const href = decodeEntities(a?.getAttribute("href") ?? "");
  if (!a || !/\/Document\.ashx\?/i.test(href)) return null;
  try {
    const url = new URL(href, pageUrl).toString();
    return { title: paperTitle(a.innerHTML.replace(/<[^>]+>/g, " ")) || "Paper", url, key: paperKey(url) };
  } catch {
    return null;
  }
}

/** The papers in a list, each with its appendices. One not published has a title and no link, and is passed over. */
function papersIn(el: HTMLElement | null, pageUrl: string): CmisPaperGroup[] {
  return (el?.querySelectorAll("li.DocumentListItem") ?? []).flatMap((li) => {
    const [main, ...rest] = li.querySelectorAll("a.TitleLink").map((a) => ({ paper: paper(a, pageUrl), appendix: a.closest("li.Appendix") !== null }));
    if (!main?.paper) return [];
    const appendices = rest.flatMap((r) => (r.paper ? [r.paper] : []));
    // The report itself is private and an appendix is not: the appendix stands alone.
    if (main.appendix) return [main.paper, ...appendices].map((p) => ({ ...p, appendices: [] }));
    return [{ ...main.paper, appendices }];
  });
}

const LISTS: Array<[grid: string, status: CmisAttendee["status"]]> = [
  ["gridAttended", "present"],
  ["gridOthersAttended", "in_attendance"],
  ["gridApology", "apologies"],
  ["gridAbsent", "absent"],
];

/** Who came, from the lists on a page. A later page of one list is read the same way. */
export function parseCmisAttendance(html: string, pageUrl: string): Pick<CmisMeetingPage, "attendance" | "more"> {
  const tables = parse(html).querySelectorAll("table.rgMasterTable");
  const attendance = new Map<number, CmisAttendee>();
  const more = new Map<string, CmisMeetingPage["more"][number]>();
  for (const [grid, status] of LISTS) {
    const table = tables.find((t) => new RegExp(`_${grid}_ctl\\d+$`).test(t.getAttribute("id") ?? ""));
    for (const a of table?.querySelectorAll("a") ?? []) {
      const href = decodeEntities(a.getAttribute("href") ?? "");
      const id = Number(href.match(/ViewCMIS_Person\/.*?\/id\/(\d+)\//i)?.[1]);
      const page = Number(href.match(/ChangePage=(\d+)/i)?.[1]);
      if (id && !attendance.has(id)) attendance.set(id, { id, status });
      if (page > 1) more.set(`${grid} ${page}`, { status, page, url: new URL(href, pageUrl).toString() });
    }
  }
  return { attendance: [...attendance.values()], more: [...more.values()] };
}

/** One item of an agenda typed into the system. */
function readItem(el: HTMLElement, pageUrl: string): CmisItem & { linked: CmisPaper | null } {
  const title = el.querySelector(".Title");
  const number = oneLine(title?.querySelector(".Number")?.text ?? "").replace(/[*.\s]+/g, "").toLowerCase() || null;
  const link = title?.querySelector("a") ?? null;
  const words = link ?? title;
  for (const extra of words?.querySelectorAll(".Number, .FileSize") ?? []) extra.remove();
  const own = paper(link, pageUrl);
  const papers = papersIn(el.querySelector(".Reports"), pageUrl).flatMap(({ appendices, ...p }) => [p, ...appendices]);
  // Some items say what they are for under a heading: "Purpose", then "- To note the report."
  const text = lines(el.querySelector(".Details")).join("\n").replace(/^Purpose\s*[-–:]?\s*/i, "");
  return { number, title: oneLine((words?.innerHTML ?? "").replace(/<[^>]+>/g, " ")), text: text || null, papers: [...(own ? [own] : []), ...papers], linked: own };
}

/**
 * The page of one meeting. Null when it isn't one: the system answers some addresses with an error page and no error. An
 * agenda not out yet gives a page with no items and no papers.
 */
export function parseCmisMeetingPage(html: string, pageUrl: string): CmisMeetingPage | null {
  const root = parse(html);
  const committee = oneLine(root.querySelector(".Value.Committee")?.text ?? "");
  if (!committee) return null;
  const when = parseCmisWhen(oneLine(root.querySelector(".Value.DateTime")?.text ?? ""));

  const items: CmisItem[] = [];
  /** Papers sent out after the agenda, in a list of their own that repeats the numbers of the items they are for. */
  const later = root.querySelectorAll("h3").find((h) => /supplementaryHeading$/i.test(h.getAttribute("id") ?? ""))?.range[0] ?? Infinity;
  for (const section of root.querySelectorAll(".Agenda .Sections .Section")) {
    const supplementary = section.range[0] > later;
    for (const el of section.querySelectorAll(".Items .Item")) {
      const { linked, ...item } = readItem(el, pageUrl);
      if (!item.title) continue;
      const same = item.number === null ? undefined : items.find((i) => i.number === item.number);
      if (supplementary && same) same.papers.push(...item.papers);
      // An entry with no number that opens a document is a paper of the item above it: "Minutes of the meeting held on…".
      else if (item.number === null && linked && items.length) items[items.length - 1].papers.push(...item.papers);
      else if (item.number !== null || !PRIVATE_MINUTES.test(item.title)) items.push(item);
    }
  }
  for (const i of items) i.papers = unique(i.papers);
  const held = new Set(items.flatMap((i) => i.papers.map((p) => p.key)));
  const papers = [...papersIn(root.querySelector(".Agenda .Documents"), pageUrl), ...papersIn(root.querySelector(".AdditionalDocuments"), pageUrl)].filter((p) => !held.has(p.key));
  return { committee, date: when?.date ?? null, time: when?.time ?? null, items, papers: unique(papers), ...parseCmisAttendance(html, pageUrl) };
}

function unique<T extends { key: string }>(papers: T[]): T[] {
  return papers.filter((p, n) => papers.findIndex((x) => x.key === p.key) === n);
}

/** The item a paper's title names, and the rest of the title: "Item 04 - Appendix 1 - Map", "Addendum for Item 10", "Motion 16b - Amendment". */
const NAMES_ITEM = /^((?:addendum|supplement(?:ary)?(?: (?:paper|report|information))?|update|appendix)(?: \w)?\s+(?:for|to)\s+)?(?:agenda\s+)?(item|motion)s?\s*(?:no\.?\s*)?0*(\d{1,2})\s?([a-z])?(?![\w/])\s*[-–—:.)]*\s*/i;

export function namesItem(title: string): { number: string; letter: string; rest: string } | null {
  const m = title.match(NAMES_ITEM);
  if (!m) return null;
  const rest = title.slice(m[0].length).trim();
  return { number: m[3], letter: (m[4] ?? "").toLowerCase(), rest: m[1] || /^motion$/i.test(m[2]) || !rest ? title : rest[0].toUpperCase() + rest.slice(1) };
}

/** Puts each paper with the item its title names. Appendices go with the paper they are listed under, unless their own title names another. */
export function placePapers(items: CmisItem[], papers: CmisPaperGroup[]): { items: CmisItem[]; papers: CmisPaper[] } {
  const out = items.map((i) => ({ ...i, papers: [...i.papers] }));
  const left: CmisPaper[] = [];
  const place = (p: CmisPaper, parent: CmisItem | undefined): CmisItem | undefined => {
    const named = namesItem(p.title);
    const item = (named && (out.find((i) => i.number === named.number + named.letter) ?? out.find((i) => i.number === named.number))) || parent;
    const { title, url, key } = p;
    const entry = { title: named && item ? named.rest : title, url, key };
    if (item) item.papers.push(entry);
    else left.push(entry);
    return item;
  };
  for (const p of papers) {
    const item = place(p, undefined);
    for (const a of p.appendices) place(a, item);
  }
  return { items: out.map((i) => ({ ...i, papers: unique(i.papers) })), papers: unique(left) };
}

/** The agenda among a meeting's documents, for a council that puts up documents alone. */
export function agendaAmong(papers: CmisPaperGroup[]): CmisPaper | null {
  const agendas = papers.filter((p) => /\bagenda\b/i.test(p.title) && !namesItem(p.title) && !/\b(?:supplement\w*|addend\w+|pre-?meeting|questions?|answers?|update|late|pack|summary|minutes)\b/i.test(p.title));
  return agendas[0] ?? null;
}

/** Set at the right-hand side of an agenda, and not part of what an item says: which pages, or that a paper is to follow. */
const ASIDE = /\s*\((?:pages?\b[^()]*|\d+ pages?\b[^()]*|appendi(?:x|ces)\b[^()]*|(?:reports?|papers?|minutes)? ?to follow|(?:previously |to be )?circulated\b[^()]*|enclosed|attached)\)/gi;
/** The end of the agenda: when it was published, then who to ask. */
const END = /^\s*(?:published\b|general enquiries\b|for (?:further|general) (?:information|enquiries)\b)/i;

/**
 * The items on an agenda that is a PDF, for Warwick: "4.", the title, then what the item is for, set in from the edge. A
 * list within an item is numbered in brackets, or starts again at 1, so the next item is the line with the next number.
 */
export function agendaItems(text: string): CmisItem[] {
  const all = text.replace(/\f/g, "\n").split("\n").map((l) => l.trimEnd());
  const start = all.findIndex((l) => /^\s*agenda\s*$/i.test(l));
  if (start < 0) return [];
  const items: Array<CmisItem & { body: string[] }> = [];
  let inTitle = false;
  let inTable = false;
  for (const line of all.slice(start + 1)) {
    if (END.test(line)) break;
    const heading = line.match(/^\s{0,8}(\d{1,2})\.\s+(\S.*)$/);
    if (heading && Number(heading[1]) === items.length + 1) {
      items.push({ number: heading[1], title: heading[2], text: null, papers: [], body: [] });
      inTitle = true;
      inTable = false;
      continue;
    }
    const item = items.at(-1);
    if (!item) continue;
    const words = line.replace(ASIDE, "").trim();
    // The reasons for meeting in private stand in a table under the item that proposes it.
    if (/^\s*item\s+paragraphs?\s+reason/i.test(line)) inTable = true;
    if (PART.test(line)) inTitle = inTable = false;
    else if (!line.trim()) {
      inTitle = false;
      item.body.push("");
    } else if (inTitle && words) item.title += ` ${words}`;
    else if (words && !inTable) item.body.push(line.replace(ASIDE, "").trimEnd());
  }
  return items.map(({ body, ...i }) => ({ ...i, title: oneLine(i.title.replace(ASIDE, "")), text: asParagraphs(body) || null }));
}

/** Items made from the papers' own titles, for a meeting whose agenda can't be read: "Item 05 - Treasury strategy". */
export function itemsFromPapers(papers: CmisPaperGroup[]): CmisItem[] {
  const items = new Map<number, CmisItem>();
  for (const p of papers) {
    const named = namesItem(p.title);
    if (!named || named.letter || items.has(Number(named.number)) || /^(?:appendix|addendum)\b/i.test(named.rest) || named.rest === p.title) continue;
    items.set(Number(named.number), { number: named.number, title: named.rest, text: null, papers: [] });
  }
  return [...items].sort(([a], [b]) => a - b).map(([, i]) => i);
}
