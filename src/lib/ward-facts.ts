/**
 * What a ward's page says about how it last voted and about the people who live there. Pure, so it can be tested.
 *
 * Results are by party. Nobody who stood is named on a page: the names are in the open list alone (src/data/wards.ts),
 * and the council's own result, which the page links to, has them.
 */
import type { WardRow } from "@/data/wards";
import { partyIdFor } from "../../pipeline/sources/moderngov";
import { wardKey } from "../../pipeline/lib/ward-codes";
import { censusOf, wardsKept, type CensusByWard } from "./ward-census";

export interface PartyVote {
  party: string;
  partyId: string | null;
  /** How many stood for it. */
  stood: number;
  /** Null where any of their counts isn't held. First preferences where the vote is "stv". */
  votes: number | null;
  won: number;
}

export interface WardVote {
  date: string;
  seats: number;
  parties: PartyVote[];
  turnout: number | null;
  /** Nobody voted: no more people stood than there were seats. */
  uncontested: boolean;
  stv: boolean;
  votesFrom: "indylive" | null;
  source: string | null;
}

export interface WardFacts {
  last: WardVote | null;
  /** By-elections since, newest first. */
  since: WardVote[];
  /** A sentence to give in place of a result that is taken down (src/lib/held-back.ts). */
  unavailable: string | null;
  /** The days of by-elections whose results are taken down. */
  sinceUnavailable: string[];
  /** The day a new ward map starts, where the council has one coming. */
  newMap: string | null;
  /** Per cent, by the census's measure, beside the council's whole area. Null where none is held. */
  census: { ward: Record<string, number>; council: Record<string, number>; bestFit: boolean } | null;
}

/** The ward's name as others write it: some councils number their wards ("Ward 1 - Almond", "2 Bonnyrigg") or end each name with "Ward". */
const plainName = (name: string) => name.replace(/^(?:ward\s+)?\d+\s*[-–:.]?\s+/i, "").replace(/\s+ward$/i, "");
export const factsKey = (name: string) => wardKey(plainName(name));

type Contest = Pick<WardRow, "candidates" | "seats" | "turnout"> & { resultSource: string | null };

/** Each party's votes and seats, most votes first. National parties go together whatever name they stood under; a local group keeps its own. */
export function byParty(candidates: Contest["candidates"]): PartyVote[] {
  const by = new Map<string, PartyVote>();
  for (const c of candidates) {
    const partyId = partyIdFor(c.party);
    const key = partyId ?? c.party;
    const p = by.get(key) ?? { party: c.party, partyId, stood: 0, votes: 0, won: 0 };
    by.set(key, { ...p, stood: p.stood + 1, votes: p.votes === null || c.votes === null ? null : p.votes + c.votes, won: p.won + (c.elected ? 1 : 0) });
  }
  return [...by.values()].sort((a, b) => (b.votes ?? -1) - (a.votes ?? -1) || b.won - a.won || a.party.localeCompare(b.party));
}

const vote = (date: string, c: Contest, row: WardRow, uncontested: boolean, votesFrom: "indylive" | null): WardVote => ({
  date,
  seats: c.seats,
  parties: byParty(c.candidates),
  turnout: c.turnout,
  uncontested,
  stv: row.voting === "stv",
  votesFrom,
  source: c.resultSource,
});

/**
 * Facts for each of a council's wards, by the ward's name (`factsKey`). `wards` are those on its own list of councillors now.
 *
 * `results` are for the map the council votes on next. A result from before a map already in force is for another place,
 * so it is left out. One from before a map still to come is the ward's own. The census goes by today's wards: its list is
 * matched to the council's by name, and only where nine in ten names agree (src/lib/ward-census.ts).
 */
export function factsByWard({ wards, results, mapFrom, today, census }: {
  wards: string[];
  results: WardRow[];
  mapFrom: string | null;
  today: string;
  census: { names: Record<string, string>; own: CensusByWard; newer: CensusByWard; council: Record<string, number> };
}): Record<string, WardFacts> {
  const coming = mapFrom && mapFrom > today ? mapFrom : null;
  // The statistics office's list of wards has none of Scotland's: there the results give the codes, on the map in force.
  const listed = Object.keys(census.names).length || coming ? census.names : Object.fromEntries(results.flatMap((r) => (r.gss ? [[r.gss, r.name]] : [])));
  const codes = wardsKept(Object.fromEntries(wards.map((w) => [factsKey(w), plainName(w)])), listed);
  const held = new Map<string, WardRow | null>();
  // Two wards of one name can't be told apart.
  for (const r of results) held.set(wardKey(r.name), held.has(wardKey(r.name)) ? null : r);
  const onThisMap = (date: string) => !mapFrom || coming !== null || date >= mapFrom;
  return Object.fromEntries(
    wards.flatMap((name) => {
      const key = factsKey(name);
      const r = held.get(key) ?? null;
      const { census: ward, censusBestFit } = censusOf(codes[key] ?? null, census.own, census.newer);
      const facts: WardFacts = {
        last: r?.lastVoted && r.candidates.length && onThisMap(r.lastVoted) ? vote(r.lastVoted, r, r, r.uncontested, r.votesFrom) : null,
        since: (r?.byElections ?? []).filter((b) => b.candidates.length && onThisMap(b.date)).map((b) => vote(b.date, b, r!, false, null)),
        unavailable: r?.unavailable ?? null,
        sinceUnavailable: r?.byElectionsUnavailable ?? [],
        newMap: r ? coming : null,
        census: Object.keys(ward).length ? { ward, council: census.council, bestFit: censusBestFit } : null,
      };
      return facts.last || facts.since.length || facts.unavailable || facts.sinceUnavailable.length || facts.census ? [[key, facts] as const] : [];
    }),
  );
}
