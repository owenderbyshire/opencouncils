/**
 * What becomes of a council's wards on the map it votes on next, where an order gives them other names or other ground
 * (data/curated/next-wards.ts). A ward that the order only spells in another way is the same ward: its last result, its
 * by-elections and, where its area stays, its census figures go with it. Everything here comes from that list, and a
 * council that isn't on it is left as it is.
 *
 * Pure, so it can be tested; the website and the pipeline both use it.
 */
import { COMMUNITY_ORDERS, NEXT_MAPS, SPELT_TWICE, WARDS_OF_2021, type NextMap, type NextWard } from "../../data/curated/next-wards";
import { wardKey } from "../../pipeline/lib/ward-codes";
import type { WardResult } from "../../pipeline/sources/dc-results";

/** A ward keeps the census figures of the ward it was when fewer than 1 in this many of its registered voters change ward. */
const FEW = 50;

/** A ward's id in Democracy Club's ballots, from its official name: "St Augustine's" is "st-augustines". */
const idOf = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\p{M}'’.]/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-");

/** By council, the id a ward has had until now → its id on the ballots to come. */
const RENAMED = new Map(
  [
    ...Object.entries(NEXT_MAPS).map(([council, map]) => [council, Object.entries(map.wards).flatMap(([id, w]) => (typeof w.was === "string" ? [[idOf(w.was), id] as const] : []))] as const),
    ...Object.entries(SPELT_TWICE).map(([council, ids]) => [council, Object.entries(ids)] as const),
  ].map(([council, ids]) => [council, new Map(ids)]),
);

/** The id a ward goes by from now on: its own, unless it has been given another. */
export const nextId = (council: string, ward: string): string => RENAMED.get(council)?.get(ward) ?? ward;

/** A council's results by ward, with each ward that has another id from now on under that one, and under its next name where known. */
export function underNextNames(council: string, held: Map<string, WardResult[]>, names: Record<string, string> = {}): Map<string, WardResult[]> {
  if (!RENAMED.has(council)) return held;
  const out = new Map<string, WardResult[]>();
  for (const [ward, results] of held) {
    const id = nextId(council, ward);
    const own = id === ward ? results : results.map((w) => ({ ...w, ward: id, name: names[id] ?? w.name }));
    out.set(id, [...(out.get(id) ?? []), ...own].sort((a, b) => b.date.localeCompare(a.date)));
  }
  return out;
}

/** The order's map for a council, if that is the one it votes on next. `start` is the day that map begins. */
export function nextMap(council: string, start: string | null): NextMap | null {
  const map = NEXT_MAPS[council];
  return map && map.from === start ? map : null;
}

/** The official names of the wards in use now that a ward is made of, whole. None for one made from parts of others. */
const nowWards = (id: string, w: NextWard): string[] => (w.was === null ? [] : w.was === undefined ? [id] : [w.was].flat());

type Area = "same" | "nearly" | "changed";

/** By the voters who change ward, and how many the ward has. */
const byMoves = (moves?: [voters: number, of: number]): Area => (!moves ? "same" : moves[0] * FEW < moves[1] ? "nearly" : "changed");

const areaOf = (w: NextWard): Area => (w.was === null || Array.isArray(w.was) || w.moves === "redrawn" ? "changed" : byMoves(w.moves));

/** What an order on communities does to a ward of a council that keeps its wards. Null where we hold none for the map that begins on `start`, or its report doesn't settle the ward. */
function areaByCommunities(council: string, ward: string, start: string | null): Area | null {
  const order = COMMUNITY_ORDERS[council];
  if (order?.from !== start) return null;
  const moves = order.moves[ward];
  return moves === null ? null : byMoves(moves);
}

/** The official code of a ward in use now, by its name. `now` is the council's wards by code. */
const codeOf = (now: Record<string, string>, name: string) => Object.entries(now).find(([, n]) => wardKey(n) === wardKey(name))?.[0] ?? null;

/** For each ward whose area stays as it is, or very nearly: the code of the ward it is now, whose census figures are its own. */
export function codesKept(map: NextMap, now: Record<string, string> = {}): Record<string, string> {
  return Object.fromEntries(
    Object.entries(map.wards).flatMap(([id, w]) => {
      const code = areaOf(w) === "changed" ? null : codeOf(now, nowWards(id, w)[0]);
      return code ? [[id, code] as const] : [];
    }),
  );
}

/** Every ward made by joining whole wards, as "<council>/<ward>", with the official codes of those wards. `wardsNow` is each council's wards by code. */
export function joinedWards(wardsNow: (council: string) => Record<string, string>): { ward: string; codes: string[] }[] {
  return Object.entries(NEXT_MAPS).flatMap(([council, map]) =>
    Object.entries(map.wards).flatMap(([id, w]) => {
      if (!Array.isArray(w.was)) return [];
      const codes = w.was.flatMap((name) => codeOf(wardsNow(council), name) ?? []);
      return codes.length === w.was.length ? [{ ward: `${council}/${id}`, codes }] : [];
    }),
  );
}

export interface NextFacts {
  /** How many councillors the ward elects at its next ordinary election, by the orders in force. Held for Wales. Null everywhere else. */
  seatsNext: number | null;
  /**
   * What the map it votes on next does to the ward's area: "same" where nobody changes ward, "nearly" where fewer than 1 in
   * 50 of its registered voters do, and otherwise "changed". Null where the council's map has changed and we don't hold what
   * that does to each ward, or its next map isn't known.
   */
  areaNext: Area | null;
  /** The ward in use now that this one is, where it is given another name, or the wards joined to make it. Its last result, if it has one, was held under that name. Empty for every other ward. */
  formerWards: { ward: string; name: string; gss: string | null }[];
}

/** A ward's name on the council's own list today: the one it has now, until the map it votes on next begins (`start`). */
export const nameToday = (w: { name: string } & Pick<NextFacts, "formerWards">, start: string | null, today: string): string =>
  start && start > today && w.formerWards.length === 1 ? w.formerWards[0].name : w.name;

/**
 * What is known of a ward on the map it votes on next, which begins on `start`. `last` is its last ordinary result, if it
 * has one, and `now` the council's wards in use now, by code.
 */
export function nextFacts(council: string, ward: string, start: string | null, last: Pick<WardResult, "date" | "seats"> | null, now: Record<string, string> = {}): NextFacts {
  const w = nextMap(council, start)?.wards[ward];
  if (w) return { seatsNext: w.councillors, areaNext: areaOf(w), formerWards: [w.was ?? []].flat().map((name) => ({ ward: idOf(name), name, gss: codeOf(now, name) })) };
  const seats = last && last.date < WARDS_OF_2021.until ? WARDS_OF_2021.councils[council] : undefined;
  return { seatsNext: seats ? (seats[ward] ?? last!.seats) : null, areaNext: start && last && start <= last.date ? "same" : areaByCommunities(council, ward, start), formerWards: [] };
}
