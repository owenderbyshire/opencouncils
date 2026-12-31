/**
 * CMIS (Civica's committee system, used by about ten councils): parsers for
 * the public pages. Shapes were read from Norwich and Birmingham on 29 November
 * 2026. Every id is CMIS's own number: committee `id/<n>` in a details address,
 * meeting `Meeting/<n>`, councillor `ViewCMIS_Person/.../id/<n>`.
 */
import { parse } from "node-html-parser";
import { decodeEntities } from "../lib/text";

const MONTHS: Record<string, string> = {
  january: "01", february: "02", march: "03", april: "04", may: "05", june: "06",
  july: "07", august: "08", september: "09", october: "10", november: "11", december: "12",
  jan: "01", feb: "02", mar: "03", apr: "04", jun: "06", jul: "07", aug: "08", sep: "09", sept: "09", oct: "10", nov: "11", dec: "12",
};

const plain = (s: string) => decodeEntities(s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

/** The site's own root (`https://host/live`) from any address the census recorded for it. */
export function cmisRoot(base: string): string {
  return base.replace(/\/(Portals|DesktopModules)\/.*$/i, "").replace(/\/+$/, "");
}

function absolute(href: string, pageUrl: string): string | null {
  try {
    return new URL(decodeEntities(href), pageUrl).toString();
  } catch {
    return null;
  }
}

function anchors(html: string): Array<{ href: string; text: string; raw: string }> {
  return [...html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ href: m[1], text: plain(m[2]), raw: m[2] }));
}

export interface CmisCommittee {
  id: number;
  name: string;
  url: string;
}

/** Committees linked from a list page (Norwich's Committees.aspx, a Birmingham category page). */
export function parseCmisCommittees(html: string, pageUrl: string): CmisCommittee[] {
  const out = new Map<number, CmisCommittee>();
  for (const a of anchors(html)) {
    const m = a.href.match(/ViewCMIS_CommitteeDetails\/.*?\/id\/(\d+)\//i);
    if (!m || !a.text) continue;
    const id = Number(m[1]);
    const url = absolute(a.href, pageUrl);
    if (url && !out.has(id)) out.set(id, { id, name: a.text, url });
  }
  return [...out.values()];
}

/**
 * Pages that group committees (Birmingham's Committee/CityCouncil.aspx, Castle Point's Committees/CurrentCommittees.aspx,
 * West Dunbartonshire's Committees/May2022-Present.aspx), skipping archive and earlier-term pages.
 */
export function cmisCategoryLinks(html: string, pageUrl: string): string[] {
  const out = new Set<string>();
  for (const a of anchors(html)) {
    if (!/\/Committees?\/[^/?#]+\.aspx$/i.test(a.href.split("?")[0]) || /OLD|Pre15|Archive|Historical|(?:19\d\d|20[01]\d)/i.test(a.href)) continue;
    const url = absolute(a.href, pageUrl);
    if (url) out.add(url);
  }
  return [...out];
}

export interface CmisMeeting {
  id: number;
  committeeId: number;
  date: string;
  startTime: string | null;
  venue: string | null;
  status: string | null;
  cancelled: boolean;
  url: string;
}

/** "11 March 2026 - 17:30 : TBC" to an ISO date and a time. */
export function parseCmisWhen(text: string): { date: string; time: string | null } | null {
  const m = text.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:\s*-\s*(\d{1,2}:\d{2}))?/);
  const month = m && MONTHS[m[2].toLowerCase()];
  if (!m || !month) return null;
  return { date: `${m[3]}-${month}-${m[1].padStart(2, "0")}`, time: m[4] ? m[4].padStart(5, "0") : null };
}

/** A committee page's meeting table. */
export function parseCmisMeetings(html: string, pageUrl: string): CmisMeeting[] {
  const out = new Map<number, CmisMeeting>();
  for (const row of html.split(/<tr\b/i).slice(1)) {
    const link = row.match(/<a\b[^>]*?href\s*=\s*["']([^"']*ViewMeetingPublic[^"']*?Meeting\/(\d+)\/Committee\/(\d+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!link) continue;
    const when = parseCmisWhen(plain(link[4]));
    const url = absolute(link[1], pageUrl);
    if (!when || !url) continue;
    const venue = row.match(/MeetingVenueDetails[^>]*>([\s\S]*?)<\/a>/i)?.[1];
    const status = plain(row).match(/\b(Occurred|Scheduled|Cancelled|Canceled|Postponed|Deferred|Adjourned)\b/i)?.[1] ?? null;
    const venueText = venue ? plain(venue) : null;
    const cancelled = /cancel/i.test(status ?? "") || /not be convened|cancelled|canceled/i.test(venueText ?? "");
    const id = Number(link[2]);
    out.set(id, { id, committeeId: Number(link[3]), date: when.date, startTime: when.time, venue: venueText, status: status ? status[0].toUpperCase() + status.slice(1).toLowerCase() : null, cancelled, url });
  }
  return [...out.values()];
}

export interface CmisMeetingPages {
  /** Which page of the table this is, the oldest meetings being on the first. Null when there is only one, or the page doesn't say. */
  at: number | null;
  /** The addresses of the others it links to, by their number: those near it, and one either side of those. */
  others: Map<number, string>;
}

/** The pages of a committee's table of meetings, ten to a page. It opens at the page with the next meeting, or at the last one. */
export function cmisMeetingPages(html: string, pageUrl: string): CmisMeetingPages {
  const others = new Map<number, string>();
  let at: number | null = null;
  for (const a of parse(html).querySelectorAll("a")) {
    const href = a.getAttribute("href") ?? "";
    const page = Number(href.match(/gridMeetingsChangePage=(\d+)/i)?.[1]);
    const url = page ? absolute(href, pageUrl) : null;
    if (!url) continue;
    others.set(page, url);
    // The page we are on is marked in the same table as the links to the others. The tables of members mark theirs too.
    at ??= Number(plain(a.closest("table")?.querySelector(".rgCurrentPage")?.innerHTML ?? "")) || null;
  }
  if (at !== null) others.delete(at);
  return { at, others };
}

export interface CmisMember {
  /** The councillor's own number. */
  id: number;
  /** As the council writes it: "Member", "Chair", "Portfolio Holder for Housing". */
  role: string;
}

export interface CmisMembers {
  members: CmisMember[];
  /** The rest of the table, ten members to a page. */
  more: Array<{ page: number; url: string }>;
  /** Whether every page of it can be asked for by address. */
  whole: boolean;
}

/**
 * The councillors on a committee now, from the table of elected members on its page. Substitutes, officers and people who
 * are not councillors have tables of their own there and are not read. Null when the page has no such table: then
 * nothing can be said about who is on it. Each row gives the dates served, "20/05/2026 - current" or with the day it
 * ends, and a row whose dates don't take in today is left out.
 */
export function parseCmisMembers(html: string, pageUrl: string, today: string): CmisMembers | null {
  const table = parse(html).querySelectorAll("table").find((t) => /gridMembersElected_ctl\d+$/i.test(t.getAttribute("id") ?? ""));
  if (!table) return null;
  const members = new Map<number, CmisMember>();
  for (const row of table.querySelectorAll("tr.rgRow, tr.rgAltRow")) {
    const id = Number(row.querySelectorAll("a").map((a) => (a.getAttribute("href") ?? "").match(/ViewCMIS_Person\/.*?\/id\/(\d+)\//i)?.[1]).find(Boolean));
    const role = plain(row.querySelector(".RoleColumn")?.innerHTML ?? "");
    const served = plain(row.querySelector(".DatesColumn")?.innerHTML ?? "").match(/^(\d{2})\/(\d{2})\/(\d{4})\s*-\s*(?:(\d{2})\/(\d{2})\/(\d{4})|current)$/i);
    if (!id || !role || !served) continue;
    const [, d, m, y, d2, m2, y2] = served;
    if (`${y}-${m}-${d}` <= today && (!y2 || `${y2}-${m2}-${d2}` >= today)) members.set(id, { id, role });
  }
  const more = new Map<number, string>();
  let whole = true;
  for (const a of table.querySelectorAll("a")) {
    const href = a.getAttribute("href") ?? "";
    const page = Number(href.match(/gridMembersElectedChangePage=(\d+)/i)?.[1]);
    const url = page > 1 ? absolute(href, pageUrl) : null;
    if (url) more.set(page, url);
    else if (!page && !/current/i.test(a.getAttribute("class") ?? "") && /^(?:\d+|\.\.\.)$/.test(plain(a.innerHTML))) whole = false;
  }
  return { members: [...members.values()], more: [...more].map(([page, url]) => ({ page, url })), whole };
}

export interface CmisPerson {
  id: number;
  name: string;
  url: string;
}

/** The councillors page: one link per councillor, "Councillor Jane Smith". */
export function parseCmisPeople(html: string, pageUrl: string): CmisPerson[] {
  const out = new Map<number, CmisPerson>();
  for (const a of anchors(html)) {
    const m = a.href.match(/ViewCMIS_Person\/.*?\/id\/(\d+)\//i);
    if (!m || !a.text) continue;
    const id = Number(m[1]);
    const url = absolute(a.href, pageUrl);
    if (url && !out.has(id)) out.set(id, { id, name: a.text.replace(/^(Councillor|Cllr\.?|Alderman|Mayor|Dr\.?)\s+/i, "").trim(), url });
  }
  return [...out.values()];
}

/**
 * The councillors page, as the site's own menu names it, the usual name first. Most sites keep it at Councillors.aspx;
 * Warwick's is CouncillorsAtoZ.aspx, and Councillors.aspx there is an error.
 */
export function cmisPeopleLinks(html: string, pageUrl: string): string[] {
  const out = new Set<string>();
  for (const a of anchors(html)) {
    if (!/\/Councillors?[a-z]*\.aspx$/i.test(a.href.split("?")[0])) continue;
    const url = absolute(a.href, pageUrl);
    if (url && new URL(url).host === new URL(pageUrl).host) out.add(url);
  }
  const usual = (u: string) => (/\/Councillors\.aspx(?:\?|$)/i.test(u) ? 0 : 1);
  return [...out].sort((a, b) => usual(a) - usual(b));
}

export interface CmisProfile {
  party: string | null;
  ward: string | null;
}

/** Words that come before a label and belong to it: "Home Address:". */
const BEFORE_A_LABEL = "Home|Work|Office|Business|Council|Correspondence|Contact|Postal|Private|First|Political|Electoral";
/** The labels on a councillor's page. */
const LABEL = new RegExp(
  String.raw`(?:\b(?:${BEFORE_A_LABEL})\s+)?\b(?:Party|Group|Ward|Division|Elected|Address|E-?mail|Tel(?:ephone)?|Phone|Mobile|Fax|Biography|Details|Information|Roles?|Surger(?:y|ies)|Web ?site|Twitter|Facebook)\s*:`,
  "gi",
);
/** Whether some text is only the first word of a label. */
export const startsALabel = (s: string) => new RegExp(`^(?:${BEFORE_A_LABEL})$`, "i").test(s);

/**
 * Whether some text can be the name of a ward or a party. An address, an email address or another label can't. The only
 * number a ward's name has is its own, in front: "Ward 1 - Lomond".
 */
export function isPlainName(s: string): boolean {
  return s.length <= 70 && !/[@:\d]|\bc\/o\b/i.test(s.replace(/^(?:Ward )?\d{1,2}\b/i, ""));
}

/** The label in front of a councillor's ward. A county council's wards are called divisions. */
const WARD = /^(?:Ward|(?:Electoral )?Division)\s*:/i;

/**
 * A councillor's own page: "Party:", its value, "Ward:", its value, then whatever the council adds. Each label and each
 * value is a piece of text of its own there, so the pieces are kept apart and a value is the piece after its label.
 * Run together, the text after a ward's name was taken for part of the name on some councils' pages, until 24
 * December 2026. Text that still can't be a name is left out (`unread` says so), never stored.
 */
export function parseCmisProfile(html: string): CmisProfile & { unread: boolean } {
  const pieces = decodeEntities(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, "\n"))
    .replace(LABEL, "\n$&")
    .split("\n")
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const isLabel = (p: string | undefined) => p !== undefined && p.search(LABEL) === 0;
  const party = pieces.findIndex((p, i) => /^(?:Political )?Party\s*:/i.test(p) && pieces.slice(i + 1, i + 5).some((q) => WARD.test(q)));
  if (party < 0) return { party: null, ward: null, unread: false };
  const ward = pieces.findIndex((p, i) => i > party && WARD.test(p));
  const value = (at: number) => {
    const same = pieces[at].replace(/^[^:]*:\s*/, "");
    const v = same || (isLabel(pieces[at + 1]) ? "" : (pieces[at + 1] ?? ""));
    return v && !/^(none|n\/a|-)$/i.test(v) ? v : null;
  };
  const found = { party: value(party), ward: value(ward) };
  const plain = (v: string | null) => (v && isPlainName(v) ? v : null);
  return { party: plain(found.party), ward: plain(found.ward), unread: plain(found.party) !== found.party || plain(found.ward) !== found.ward };
}
