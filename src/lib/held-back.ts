/**
 * Results and names held back, for when someone who stood for election objects to what we show about them.
 *
 * One private setting, RESULTS_HELD_BACK, typed into Vercel in the same form for this site and for Edau UK. This
 * repository and its run logs are public, and each entry says that someone objected: never write a real one here, in an
 * issue, a commit or a log. One entry to a line, or with ";" between them, by the address of the ward's page on Edau UK,
 * edau.uk/intelligence/<council>/<ward>, whose two ids are the ones used here, and the day of the election:
 *
 *   council                              every result held for the council comes down
 *   council/ward                         every result held for the ward, its by-elections and earlier votes with it
 *   council/ward/2026-05-07              the ward's result of that day, and no other
 *   council/ward/2026-05-07: Full Name   the name is given as "Name withheld" in that result. The party and the votes stay
 *
 * What is taken down is shown as `UNAVAILABLE` and nothing else. A name goes with its ward and its day, and is looked for
 * in that one result. When nobody there goes by it, that result comes down instead, so that a slip in typing never leaves
 * a name up. Once a newer result has taken its place the entry does nothing, so it can never hide that one by mistake. A
 * ward that an order has given another name can be written by its old id or its new one (./next-wards). An entry that
 * can't be read stops the site from building, and the message gives its number, never what it says.
 *
 * Pure, so it can be tested; the website and the pipeline both use it.
 */
import type { WardRow } from "@/data/wards";
import type { WardResult } from "../../pipeline/sources/dc-results";
import type { ByElection } from "./by-elections";
import { nextId } from "./next-wards";
import type { EarlierResult } from "./past-results";

export const UNAVAILABLE = "This result is temporarily unavailable.";
export const NAME_WITHHELD = "Name withheld";

export interface HeldBack {
  council: string;
  /** The id the ward goes by next, whichever was written. Null for every ward of the council. */
  ward: string | null;
  /** Null for every result of the ward. A name always has its day. */
  date: string | null;
  name: string | null;
}

const ENTRY = /^(?:https?:\/\/[^/\s]+\/intelligence\/)?([a-z0-9-]+)(?:\/([a-z0-9-]+)(?:\/(\d{4}-\d\d-\d\d))?)?\/?(?:\s*:\s*(\S.*))?$/i;

/** A day there is, as 2026-05-07. */
const isDay = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && new Date(`${s}T00:00:00Z`).toJSON()?.slice(0, 10) === s;

/** The entries in the setting, each with its number: its line, counting every line, or its place between ";"s. */
export function numberedEntries(setting: string | undefined): { n: number; entry: HeldBack }[] {
  return (setting ?? "").split(/[\n;]/).flatMap((line, i) => {
    if (!line.trim()) return [];
    const [, council, ward, date, name] = ENTRY.exec(line.trim()) ?? [];
    // A name without its day, a day without its ward, or a day there never was.
    if (!council || (name && !date) || /^\d{4}-\d/.test(ward ?? "") || (date && !isDay(date))) {
      throw new Error(`RESULTS_HELD_BACK: entry ${i + 1} can't be read. Each one is "council", "council/ward", "council/ward/2026-05-07" or "council/ward/2026-05-07: Full Name".`);
    }
    const id = council.toLowerCase();
    return [{ n: i + 1, entry: { council: id, ward: ward ? nextId(id, ward.toLowerCase()) : null, date: date ?? null, name: name ?? null } }];
  });
}

/** The entries in the setting. */
export function readHeldBack(setting: string | undefined): HeldBack[] {
  return numberedEntries(setting).map((e) => e.entry);
}

/** What is held, to check the setting against: for each council, its wards, and for each ward the days of every result held for it. */
export type HeldResults = Map<string, Map<string, Set<string>>>;

/**
 * The numbers of the entries that match nothing held: a council, a ward of it or a day of that ward's results that
 * isn't there. Such an entry would change nothing, and a name in it would stay up, so the build stops on it
 * (scripts/held-back-check.ts). A day counts while any result of that day is held for the ward, earlier votes and
 * by-elections included, so an entry whose result has been followed by a newer one still matches.
 */
export function unmatchedEntries(entries: { n: number; entry: HeldBack }[], held: HeldResults): number[] {
  return entries.flatMap(({ n, entry: e }) => {
    const wards = held.get(e.council);
    if (!wards) return [n];
    if (e.ward === null) return [];
    const days = wards.get(e.ward);
    if (!days) return [n];
    return e.date === null || days.has(e.date) ? [] : [n];
  });
}

/** What is held, from rows of council, ward and days. A row with no ward names a council alone. */
export function heldFrom(rows: { council: string; ward: string | null; days: (string | null)[] | null }[]): HeldResults {
  const held: HeldResults = new Map();
  for (const r of rows) {
    const wards = held.get(r.council) ?? new Map<string, Set<string>>();
    held.set(r.council, wards);
    if (!r.ward) continue;
    const ward = nextId(r.council, r.ward);
    const days = wards.get(ward) ?? new Set<string>();
    for (const d of r.days ?? []) if (d) days.add(d);
    wards.set(ward, days);
  }
  return held;
}

/** Whether a ward's result of one day is to come down. With no day, whether all of the ward's are, and with no ward either, all of the council's. */
export const isHeldBack = (list: HeldBack[], council: string, ward: string | null, date: string | null): boolean =>
  list.some((e) => !e.name && e.council === council && (e.ward === null || (ward !== null && e.ward === nextId(council, ward) && (e.date === null || e.date === date))));

const namesIn = (list: HeldBack[], council: string, ward: string, date: string): string[] =>
  list.flatMap((e) => (e.name && e.council === council && e.ward === nextId(council, ward) && e.date === date ? [e.name] : []));

const plain = (s: string) => s.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

/** A result's candidates with the names given taken out, as they are when none of them stood. */
function withoutNames<C extends { name: string; votes: number | null }>(candidates: C[], names: string[]): C[] {
  const asked = new Set(names.map(plain));
  if (!candidates.some((c) => asked.has(plain(c.name)))) return candidates;
  // Where votes are level or not given, the list is in order of name, and its old place there would hint at the name.
  return candidates.map((c) => (asked.has(plain(c.name)) ? { ...c, name: NAME_WITHHELD } : c)).sort((a, b) => (b.votes ?? -1) - (a.votes ?? -1) || a.name.localeCompare(b.name));
}

/** The address of a result, unless it has in it a surname withheld from that result, as some councils' and newspapers' pages do. */
export function linkShown(list: HeldBack[], council: string, ward: string, date: string, link: string | null): string | null {
  const surnames = namesIn(list, council, ward, date).map((n) => plain(n.trim().split(/\s+/).at(-1)!));
  return link && surnames.some((s) => s && plain(link).includes(s)) ? null : link;
}

/** A ward's result of one day as it may be shown: as it is held, or with a name withheld. Null where it is to come down. */
function resultShown<R extends Pick<WardRow, "candidates" | "resultSource">>(r: R, list: HeldBack[], council: string, ward: string, date: string): R | null {
  if (isHeldBack(list, council, ward, date)) return null;
  const names = namesIn(list, council, ward, date);
  if (!names.length) return r;
  const listed = r.candidates.map((c) => plain(c.name));
  // A name that nobody here goes by is a slip, unless the pipeline has withheld it already.
  const unknown = names.filter((n) => !listed.includes(plain(n))).length;
  if (unknown > listed.filter((n) => n === plain(NAME_WITHHELD)).length) return null;
  return { ...r, candidates: withoutNames(r.candidates, names), resultSource: linkShown(list, council, ward, date, r.resultSource) };
}

/** A ward as if no last result were held for it, saying that it is held back. What isn't about that result stays. */
const takenDown = (w: WardRow): WardRow => ({
  ...w,
  seats: 0,
  lastVoted: null,
  uncontested: false,
  turnout: null,
  turnoutWithheld: null,
  electorate: null,
  elected: [],
  candidates: [],
  resultSource: null,
  votesFrom: null,
  decidingStage: null,
  unavailable: UNAVAILABLE,
});

/** A ward as it may be shown: its last result and each by-election since as they are held, with a name withheld, or taken down. */
export function holdBack(w: WardRow, list: HeldBack[]): WardRow {
  if (!list.some((e) => e.council === w.council && (e.ward === null || e.ward === w.ward))) return w;
  const last = w.lastVoted === null ? w : resultShown(w, list, w.council, w.ward, w.lastVoted);
  const since = w.byElections.map((b) => ({ date: b.date, shown: resultShown(b, list, w.council, w.ward, b.date) }));
  return {
    ...(last ?? takenDown(w)),
    byElections: since.flatMap((b) => b.shown ?? []),
    byElectionsUnavailable: since.flatMap((b) => (b.shown ? [] : [b.date])),
  };
}

/** A ward's earlier results as they may be listed, with the days of those taken down. */
export function earlierShown(results: EarlierResult[], list: HeldBack[], council: string, ward: string): { results: EarlierResult[]; resultsUnavailable: string[] } {
  const down = (r: EarlierResult) => isHeldBack(list, council, ward, r.date);
  return {
    results: results.filter((r) => !down(r)).map((r) => ({ ...r, resultSource: linkShown(list, council, ward, r.date, r.resultSource) })),
    resultsUnavailable: results.filter(down).map((r) => r.date),
  };
}

/** The by-elections to list: none whose results are taken down, and no address with a name withheld in it. */
export const byElectionsShown = (rows: ByElection[], list: HeldBack[]): ByElection[] =>
  rows.flatMap((b) => {
    if (isHeldBack(list, b.council, b.ward, b.date)) return [];
    const link = (date: string, url: string | null) => linkShown(list, b.council, b.ward, date, url);
    const before = b.before && !isHeldBack(list, b.council, b.ward, b.before.date) ? { ...b.before, resultSource: link(b.before.date, b.before.resultSource) } : null;
    return [{ ...b, resultSource: link(b.date, b.resultSource), before }];
  });

/** The by-elections left out because their results are taken down, by polling day in the order given: how many on each. */
export function byElectionsUnavailable(rows: ByElection[], list: HeldBack[]): { date: string; byElections: number }[] {
  const days = new Map<string, number>();
  for (const b of rows) if (isHeldBack(list, b.council, b.ward, b.date)) days.set(b.date, (days.get(b.date) ?? 0) + 1);
  return [...days].map(([date, byElections]) => ({ date, byElections }));
}

/** All that is stored about someone who stood. */
const kept = ({ name, party, partyId, votes, elected }: WardResult["candidates"][number]) => ({ name, party, partyId, votes, elected });

/** A stored result with the names withheld taken out, and anything else held about those people. The same one where there are none. */
export function namesTakenOut<W extends WardResult>(w: W, council: string, list: HeldBack[]): W {
  const candidates = withoutNames(w.candidates, namesIn(list, council, w.ward, w.date));
  if (candidates === w.candidates) return w;
  return { ...w, candidates: candidates.map((c) => (c.name === NAME_WITHHELD ? kept(c) : c)), source: linkShown(list, council, w.ward, w.date, w.source) };
}

/** A result as the pipeline stores it: of each person their name, party, votes and whether they won, and not the source's id for them. A name withheld is left out. */
export function toStore<W extends WardResult>(w: W, council: string, list: HeldBack[]): W {
  const out = namesTakenOut(w, council, list);
  return { ...out, candidates: out.candidates.map(kept) };
}
