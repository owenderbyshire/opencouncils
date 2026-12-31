/**
 * Which councils hold an election on a given day, from Democracy Club's Every
 * Election (elections.democracyclub.org.uk), the list returning officers'
 * notices are checked against. One entry per council, with the wards or
 * divisions that have a ballot. Councils are matched on the three-letter code
 * the register shares with it.
 */
import { fetchJson, fetchText } from "../lib/http";
import { isWebPage, refusedBy, type NotRead } from "./dc-results";

export const EVERY_ELECTION = "https://elections.democracyclub.org.uk";

export interface RawElection {
  election_id: string;
  poll_open_date: string;
  children: string[];
  voting_system: { slug: string | null } | null;
  cancelled: boolean;
  deleted: boolean;
  organisation: { official_identifier: string; organisation_type: string; url?: string } | null;
}

export interface CouncilElection {
  /** Every Election's id, "local.cardiff.2027-05-06". */
  id: string;
  /** Wards or divisions with a ballot listed so far; 0 until the list has them. */
  wards: number;
  /** How votes are counted: first past the post, or the single transferable vote. Null when the list does not say. */
  system: "fptp" | "stv" | null;
  /** The wards or divisions with a ballot, by the id in Every Election's ballot ids ("adamsdown"). Missing in lists read before 20 December 2026. */
  ballots?: string[];
  /** Every Election's address for the council, from which its ward boundaries are read. */
  organisation?: string;
}

/** A by-election's ballot: "local.cardiff.adamsdown.by.2027-05-06". */
const isByElection = (ballot: string) => ballot.split(".")[3] === "by";

/**
 * One entry per council from a page of results: by the register's code. Cancelled and deleted elections are left out, and
 * so are by-elections held on the same day: a council with nothing else that day isn't holding its election.
 */
export function parseElections(results: RawElection[], date: string): Map<string, CouncilElection> {
  const out = new Map<string, CouncilElection>();
  for (const r of results) {
    if (r.poll_open_date !== date || r.cancelled || r.deleted || r.organisation?.organisation_type !== "local-authority") continue;
    const listed = Array.isArray(r.children) ? r.children : [];
    const ballots = listed.filter((c) => !isByElection(c));
    if (listed.length && !ballots.length) continue;
    const slug = r.voting_system?.slug?.toLowerCase() ?? null;
    out.set(r.organisation.official_identifier, {
      id: r.election_id,
      wards: ballots.length,
      organisation: r.organisation.url?.replace(/^http:/, "https:"),
      ballots: ballots.map((c) => c.split(".")[2]).filter((w): w is string => !!w),
      system: slug === "fptp" ? "fptp" : slug === "stv" ? "stv" : null,
    });
  }
  return out;
}

/** Every council election on a day, read page by page. */
export async function readElections(date: string): Promise<{ ok: true; data: Map<string, CouncilElection> } | { ok: false; error: string }> {
  const all: RawElection[] = [];
  let url: string | null = `${EVERY_ELECTION}/api/elections/?poll_open_date=${date}&election_id_regex=%5Elocal&group_type=organisation&limit=100`;
  for (let page = 0; url && page < 10; page += 1) {
    const r: Awaited<ReturnType<typeof fetchJson<{ next: string | null; results: RawElection[] }>>> = await fetchJson(url, { fresh: true });
    if (!r.ok) return { ok: false, error: r.error };
    if (!Array.isArray(r.data.results)) return { ok: false, error: "no results in the reply" };
    all.push(...r.data.results);
    url = r.data.next ? r.data.next.replace(/^http:/, "https:") : null;
  }
  return { ok: true, data: parseElections(all, date) };
}

/**
 * A council by-election; or an ordinary ballot from 20 May to the end of July, which is a vote put off from the election
 * day at the start of May, as when a candidate dies.
 */
const laterBallotIn = (year: string) => `^local\\.[^.]+\\.[^.]+\\.(by\\.${year}-|${year}-(05-[23]|0[67]))`;
const LATER_BALLOT = new RegExp(laterBallotIn("[0-9]{4}"));
/** The City of London's wards hold their ordinary elections on days of their own, so nothing there was put off. */
const ofTheCity = (ballot: string) => ballot.startsWith("local.city-of-london") && !ballot.includes(".by.");

/** The by-elections and votes put off in one page of the list, by polling day. Cancelled and deleted ballots are left out. */
export function laterBallots(results: Pick<RawElection, "election_id" | "poll_open_date" | "cancelled" | "deleted">[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const r of results) {
    if (r.cancelled || r.deleted || !LATER_BALLOT.test(r.election_id) || ofTheCity(r.election_id)) continue;
    out.set(r.poll_open_date, [...(out.get(r.poll_open_date) ?? []), r.election_id]);
  }
  return out;
}

/** The wait between pages: the site is run by Democracy Club, whose firewall stopped a fast read on 23 December 2026. */
const PAGE_WAIT_MS = 3_000;

/** Every council by-election and vote put off listed for a year, by polling day. Each page is asked for once. */
export async function readLaterBallots(year: number): Promise<{ ok: true; data: Map<string, string[]> } | NotRead> {
  const all: RawElection[] = [];
  let url: string | null = `${EVERY_ELECTION}/api/elections/?election_id_regex=${encodeURIComponent(laterBallotIn(String(year)))}&limit=100`;
  for (let page = 0; url; page += 1) {
    if (page >= 20) return { ok: false, error: `more than ${page} pages of by-elections for ${year}`, refused: false };
    if (page) await new Promise((done) => setTimeout(done, PAGE_WAIT_MS));
    const r = await fetchText(url, { accept: "application/json", fresh: true, retries: 0 });
    if (!r.ok) return { ok: false, error: r.error, refused: refusedBy(r.status) };
    if (isWebPage(r.text)) return { ok: false, error: "a web page came back in place of the list", refused: true };
    let data: { next: string | null; results: RawElection[] } | null = null;
    try {
      data = JSON.parse(r.text);
    } catch {
      // Told apart from an empty list below.
    }
    if (!Array.isArray(data?.results)) return { ok: false, error: "no results in the reply", refused: false };
    all.push(...data.results);
    url = data.next ? data.next.replace(/^http:/, "https:") : null;
  }
  return { ok: true, data: laterBallots(all) };
}

/** A set of ward boundaries: the order that made them and its wards. */
export interface DivisionSet {
  start: string;
  end: string | null;
  title: string;
  legislation: string | null;
  /** Ward id ("adamsdown") → GSS code ("W05001270"); wards without a GSS code are left out. */
  codes: Record<string, string>;
  /** Ward id → name, for every ward in the set. */
  names: Record<string, string>;
}

interface RawDivisionSet {
  url: string;
  start_date: string;
  end_date: string | null;
  short_title: string;
  legislation_url?: string | null;
  divisions?: { slug: string; name?: string; official_identifier: string }[];
}

/**
 * Some maps are dated from when their data was published, a few weeks or months after the election they were first used
 * at. These are the councils where that is so. In each, every ward that voted on the earlier day is on the map by name
 * (checked on 24 December 2026). Check a council the same way before adding it.
 *
 * Ashfield's is dated from the first election after it renamed four of its wards. Their boundaries are those of 2015, and
 * results-archive.ts has the names they had before.
 */
const FIRST_USED: { dated: string; voted: string; councils: string[] }[] = [
  { dated: "2007-07-17", voted: "2007-05-03", councils: ["dacorum", "south-holland"] },
  { dated: "2007-10-18", voted: "2007-05-03", councils: ["argyll-and-bute", "dundee-city", "the-scottish-borders", "west-lothian"] },
  { dated: "2012-05-31", voted: "2012-05-03", councils: ["broxbourne", "rushmoor"] },
  { dated: "2014-05-30", voted: "2014-05-22", councils: ["three-rivers"] },
  {
    dated: "2015-05-22",
    voted: "2015-05-07",
    councils: ["arun", "boston", "breckland", "bromsgrove", "east-lindsey", "erewash", "gedling", "high-peak", "leicester", "lichfield", "north-west-leicestershire", "rugby", "south-hams", "south-kesteven", "south-ribble", "stafford", "swale", "west-devon", "west-lindsey", "wyre", "wyre-forest"],
  },
  { dated: "2023-05-04", voted: "2015-05-07", councils: ["ashfield"] },
];

/** The day a council's ward map was first used at: the day it is dated from, unless that is known to be late. */
export const firstUsed = (council: string, start: string): string => FIRST_USED.find((f) => f.dated === start && f.councils.includes(council))?.voted ?? start;

/** The set in force on a day: started on or before it and not ended before it. */
export function setOnDay(sets: Pick<RawDivisionSet, "url" | "start_date" | "end_date">[], date: string): string | null {
  const on = sets.filter((s) => s.start_date <= date && (!s.end_date || s.end_date >= date)).sort((a, b) => b.start_date.localeCompare(a.start_date));
  return on[0]?.url.replace(/^http:/, "https:") ?? null;
}

export function parseDivisionSet(raw: RawDivisionSet): DivisionSet {
  const codes: Record<string, string> = {};
  const names: Record<string, string> = {};
  for (const d of raw.divisions ?? []) {
    names[d.slug] = d.name || d.slug;
    const m = /^gss:([EWSN]\d{8})$/.exec(d.official_identifier ?? "");
    if (m) codes[d.slug] = m[1];
  }
  return { start: raw.start_date, end: raw.end_date, title: raw.short_title, legislation: raw.legislation_url || null, codes, names };
}

/** A council's wards as they stand on a day, from its Every Election address. */
export async function readDivisionSet(organisation: string, date: string): Promise<{ ok: true; data: DivisionSet } | NotRead> {
  const list = await fetchJson<{ results: RawDivisionSet[] }>(`${organisation.replace(/\/$/, "")}/divisionsets/`, { fresh: true });
  if (!list.ok) return { ok: false, error: list.error, refused: refusedBy(list.status) };
  const url = setOnDay(list.data.results ?? [], date);
  if (!url) return { ok: false, error: "no boundaries in force on the day", refused: false };
  const set = await fetchJson<RawDivisionSet>(url, { fresh: true });
  if (!set.ok) return { ok: false, error: set.error, refused: refusedBy(set.status) };
  return { ok: true, data: parseDivisionSet(set.data) };
}
