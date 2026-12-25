/**
 * Results and names held back, for when someone who stood for election objects to what we show about them.
 *
 * One private setting, RESULTS_HELD_BACK, typed into Vercel in the same form for this site and for Edau UK. This
 * repository and its run logs are public, and each entry says that someone objected: never write a real one here, in an
 * issue, a commit or a log. One entry to a line, or with ";" between them, by the address of the ward's page on Edau UK,
 * edau.uk/intelligence/<council>/<ward>, whose two ids are the ones used here:
 *
 *   council                    every result held for the council comes down
 *   council/ward               that ward's results come down, its by-elections and earlier votes with them
 *   council/ward: Full Name    the name is given as "Name withheld". The party and the votes stay
 *
 * A name is looked for in the ward's last result and in its by-elections. When it is in neither, the ward's results come
 * down instead, so that a slip in typing never leaves a name up. An entry that can't be read stops the site from
 * building, and the message gives its number, never what it says.
 *
 * Pure, so it can be tested; the website and the pipeline both use it.
 */
import type { WardRow } from "@/data/wards";
import type { WardResult } from "../../pipeline/sources/dc-results";
import type { ByElection } from "./by-elections";

export const UNAVAILABLE = "This result is temporarily unavailable.";
export const NAME_WITHHELD = "Name withheld";

export interface HeldBack {
  council: string;
  ward: string | null;
  name: string | null;
}

const ENTRY = /^(?:https?:\/\/[^/\s]+\/intelligence\/)?([a-z0-9-]+)(?:\/([a-z0-9-]+))?\/?(?:\s*:\s*(\S.*))?$/i;

/** The entries in the setting. */
export function readHeldBack(setting: string | undefined): HeldBack[] {
  return (setting ?? "").split(/[\n;]/).flatMap((line, i) => {
    if (!line.trim()) return [];
    const [, council, ward, name] = ENTRY.exec(line.trim()) ?? [];
    if (!council || (name && !ward)) throw new Error(`RESULTS_HELD_BACK: entry ${i + 1} can't be read. Each one is "council", "council/ward" or "council/ward: Full Name".`);
    return [{ council: council.toLowerCase(), ward: ward?.toLowerCase() ?? null, name: name ?? null }];
  });
}

/** Whether a ward's results are to come down, or with no ward the whole council's. */
export const isHeldBack = (list: HeldBack[], council: string, ward: string | null): boolean => list.some((e) => !e.name && e.council === council && (e.ward === null || e.ward === ward));

const namesIn = (list: HeldBack[], council: string, ward: string): string[] => list.flatMap((e) => (e.name && e.council === council && e.ward === ward ? [e.name] : []));

const plain = (s: string) => s.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

/** A ward's candidates with the names given taken out, as they are when none of them stood. */
function withoutNames<C extends { name: string; votes: number | null }>(candidates: C[], names: string[]): C[] {
  const asked = new Set(names.map(plain));
  if (!candidates.some((c) => asked.has(plain(c.name)))) return candidates;
  // Where votes are level or not given, the list is in order of name, and its old place there would hint at the name.
  return candidates.map((c) => (asked.has(plain(c.name)) ? { ...c, name: NAME_WITHHELD } : c)).sort((a, b) => (b.votes ?? -1) - (a.votes ?? -1) || a.name.localeCompare(b.name));
}

/** The address of a ward's result, unless it has in it a surname withheld there, as some councils' and newspapers' pages do. */
export function linkShown(list: HeldBack[], council: string, ward: string, link: string | null): string | null {
  const surnames = namesIn(list, council, ward).map((n) => plain(n.trim().split(/\s+/).at(-1)!));
  return link && surnames.some((s) => s && plain(link).includes(s)) ? null : link;
}

/** A ward as if no result were held for it, saying that it is held back. What isn't about its results stays. */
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
  byElections: [],
  unavailable: UNAVAILABLE,
});

/** A ward as it may be shown: as it is held, with a name withheld, or with its results taken down. */
export function holdBack(w: WardRow, list: HeldBack[]): WardRow {
  if (isHeldBack(list, w.council, w.ward)) return takenDown(w);
  const names = namesIn(list, w.council, w.ward);
  if (!names.length) return w;
  const listed = [w, ...w.byElections].flatMap((c) => c.candidates.map((x) => plain(x.name)));
  // A name that nobody here goes by is a slip, unless the pipeline has withheld it already.
  const unknown = names.filter((n) => !listed.includes(plain(n))).length;
  if (unknown > listed.filter((n) => n === plain(NAME_WITHHELD)).length) return takenDown(w);
  const shown = <C extends Pick<WardRow, "candidates" | "resultSource">>(c: C): C => ({ ...c, candidates: withoutNames(c.candidates, names), resultSource: linkShown(list, w.council, w.ward, c.resultSource) });
  return { ...shown(w), byElections: w.byElections.map(shown) };
}

/** The by-elections to list: none whose results are taken down, and no address with a name withheld in it. */
export const byElectionsShown = (rows: ByElection[], list: HeldBack[]): ByElection[] =>
  rows.flatMap((b) => {
    if (isHeldBack(list, b.council, b.ward)) return [];
    const link = (url: string | null) => linkShown(list, b.council, b.ward, url);
    return [{ ...b, resultSource: link(b.resultSource), before: b.before && { ...b.before, resultSource: link(b.before.resultSource) } }];
  });

/** The by-elections left out because their results are taken down, by polling day in the order given: how many on each. */
export function byElectionsUnavailable(rows: ByElection[], list: HeldBack[]): { date: string; byElections: number }[] {
  const days = new Map<string, number>();
  for (const b of rows) if (isHeldBack(list, b.council, b.ward)) days.set(b.date, (days.get(b.date) ?? 0) + 1);
  return [...days].map(([date, byElections]) => ({ date, byElections }));
}

/** A result as the pipeline stores it, with the names withheld taken out, and Democracy Club's id for each of those people. */
export function toStore<W extends WardResult>(w: W, council: string, list: HeldBack[]): W {
  const candidates = withoutNames(w.candidates, namesIn(list, council, w.ward));
  if (candidates === w.candidates) return w;
  const withoutId = ({ name, party, partyId, votes, elected }: WardResult["candidates"][number]) => ({ name, party, partyId, votes, elected });
  return { ...w, candidates: candidates.map((c) => (c.name === NAME_WITHHELD ? withoutId(c) : c)), source: linkShown(list, council, w.ward, w.source) };
}
