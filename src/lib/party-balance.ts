/**
 * Who holds a council now: its seats by party, from the council's own list of councillors where that list can be
 * trusted, and otherwise from Open Council Data UK's file, taken shortly after each May's elections. Counts only, by
 * one rule for every council. Pure, so it can be tested.
 */
import { balanceOf, type Balance } from "./largest-group";
import { isNeutral, partyName, tidyParty } from "./parties";
import { NO_PARTY, type PartySeatsRow } from "./seats";
import { isWard } from "./whole-area";

/** Some of a council's current councillors, as its own list gives them: the ward's address, the party in the council's words, our party id where we know it, and how many. */
export interface OwnLine {
  ward: string | null;
  label: string | null;
  partyId: string | null;
  seats: number;
}

export type SeatLine = Omit<OwnLine, "ward">;

export interface HeldSeats {
  /** The party's name, or the council's own name for a local group. */
  party: string;
  /** Our id for the party; "ind" for councillors in no party or group; null for a local group. */
  partyId: string | null;
  seats: number;
}

export interface SeatCount {
  seats: number;
  /** Most seats first. */
  parties: HeldSeats[];
  /** Seats that are empty, or whose party the list does not give. */
  notGiven: number;
  /** The party or local group with more than half of all the seats, or null. Independents are not a group. */
  majority: string | null;
}

export interface PartyBalance extends SeatCount {
  /** "council": the council's own list, read on `readOn`. "open-council-data": their count shortly after the elections of May `year`. */
  source: "council" | "open-council-data";
  readOn: string | null;
  year: number | null;
  /** The party of the mayor voters choose directly, for the councils run by one. The mayor is not one of the seats. */
  mayor: { party: string; partyId: string | null } | null;
  /** Who is ahead, as the council's own page says it (./largest-group.ts). For our pages: the open data leaves it out. */
  top: Balance | null;
  /** Open Council Data UK's count, so a change since those elections can be shown. */
  yearly: SeatCount & { year: number };
}

const tidy = (label: string | null) => tidyParty(label ?? "");

/** A list that says no party is given, in place of leaving it blank, or that a seat is empty. */
const SAYS_NOTHING = /^(?:no party (?:indicated|recorded|given|stated)|not (?:known|stated|specified)|unknown|vacan(?:t|cy)\b.*)$/i;

const nameOf = (l: { label: string | null; partyId: string | null }, independents: string): { party: string; partyId: string | null } | null => {
  const label = tidy(l.label);
  if (!l.partyId && (!label || SAYS_NOTHING.test(label))) return null;
  const partyId = l.partyId ?? (isNeutral(label) ? "ind" : null);
  return { party: partyId === "ind" ? independents : partyId ? partyName("en", partyId, label) : label, partyId };
};

/** Seats added up by party, most first. Independents and people in no group are counted together; lines with no party are left out. */
export function heldSeats(lines: SeatLine[], independents = "Independent"): HeldSeats[] {
  const by = new Map<string, HeldSeats>();
  for (const l of lines) {
    const who = nameOf(l, independents);
    if (!who || !l.seats) continue;
    const key = who.partyId ?? who.party.toLowerCase();
    const held = by.get(key) ?? { ...who, seats: 0 };
    held.seats += l.seats;
    by.set(key, held);
  }
  return [...by.values()].sort((a, b) => b.seats - a.seats || a.party.localeCompare(b.party));
}

/** Counted seats as ./largest-group.ts takes them. */
export const seatRows = (parties: HeldSeats[]): PartySeatsRow[] => parties.map((p) => ({ partyId: p.partyId, label: p.partyId ? null : p.party, seats: p.seats }));

/**
 * A council's list as its own page counts it (./seats-query.ts): each wording by itself, so that people in no group
 * aren't added to the independents, and those listed without a party kept as that. An empty seat isn't one of them.
 */
function listedRows(lines: SeatLine[]): PartySeatsRow[] {
  const by = new Map<string, PartySeatsRow>();
  for (const l of lines) {
    const label = l.partyId ? null : l.label?.trim() || NO_PARTY;
    const row = by.get(l.partyId ?? `: ${label}`) ?? { partyId: l.partyId, label, seats: 0 };
    row.seats += l.seats;
    by.set(l.partyId ?? `: ${label}`, row);
  }
  return [...by.values()];
}

/** What Open Council Data UK's yearly count calls councillors in no party or group it names. */
export const YEARLY_INDEPENDENTS = "Independent or other";

function count(parties: HeldSeats[], seats: number): SeatCount {
  const known = parties.reduce((n, p) => n + p.seats, 0);
  return { seats, parties, notGiven: Math.max(0, seats - known), majority: parties.find((p) => p.partyId !== "ind" && p.seats * 2 > seats)?.party ?? null };
}

/**
 * A council's list without the people on it who hold no ward seat: the directly elected mayor, for the councils that
 * have one, and anyone listed with neither a ward nor a party (co-opted members, civic mayors).
 */
export function wardSeats(own: OwnLine[], council: { id: string; mayor: boolean }): { lines: SeatLine[]; mayor: OwnLine | null } {
  const lines: SeatLine[] = [];
  let mayor: OwnLine | null = null;
  for (const l of own) {
    const given = !!l.partyId || !!tidy(l.label);
    if (council.mayor && given && !isWard(l.ward, council.id)) mayor = l;
    else if (given || isWard(l.ward, council.id)) lines.push(l);
  }
  return { lines, mayor };
}

export interface BalanceInput {
  council: { id: string; mayor: boolean };
  /** The council's own current councillors, and the day the list was last read. */
  own: OwnLine[];
  ownReadOn: string | null;
  /** Open Council Data UK's latest count, with its word on who controls the council ("GRN Mayor"). */
  yearly: { year: number; seats: number; parties: SeatLine[]; control: string | null } | null;
}

/** Their short names for the parties a directly elected mayor can belong to. */
const CONTROL: Record<string, string> = { LAB: "lab", CON: "con", LD: "ld", GRN: "green", REF: "reform", IND: "ind" };

function mayorOf(own: OwnLine | null, control: string | null) {
  if (own) return nameOf(own, "Independent");
  const said = control?.match(/^(.+) Mayor$/)?.[1];
  return said ? nameOf({ label: said, partyId: CONTROL[said.toUpperCase()] ?? null }, "Independent") : null;
}

/**
 * The council's own list is used when it was read after that year's elections, gives a party for nearly every seat and
 * holds no more people than the council has seats. A list that is too long (two councils on one site) or too short (a
 * partial reply) is left out, and so is one with no yearly count to check it against.
 */
export function partyBalance({ council, own, ownReadOn, yearly }: BalanceInput): PartyBalance | null {
  if (!yearly?.seats) return null;
  const { lines, mayor: listed } = wardSeats(own, council);
  const people = lines.reduce((n, l) => n + l.seats, 0);
  const mine = count(heldSeats(lines), yearly.seats);
  const theirs = count(heldSeats(yearly.parties, YEARLY_INDEPENDENTS), yearly.seats);
  const usable = people > 0 && people <= yearly.seats && mine.notGiven <= Math.max(3, yearly.seats / 10) && !!ownReadOn && ownReadOn >= `${yearly.year}-06-01`;
  return {
    ...(usable ? mine : theirs),
    source: usable ? "council" : "open-council-data",
    readOn: usable ? ownReadOn : null,
    year: usable ? null : yearly.year,
    mayor: council.mayor ? mayorOf(usable ? listed : null, yearly.control) : null,
    top: balanceOf(usable ? listedRows(lines) : seatRows(theirs.parties), yearly.seats),
    yearly: { ...theirs, year: yearly.year },
  };
}

/** A Cabinet in law has no more than ten members. A longer list with several parties on it includes people who attend without being on it. */
const MOST_IN_CABINET = 10;

/** The parties on a council's Cabinet, from its own list, or null when the list can't be read as the Cabinet alone. */
export function cabinetParties(members: { label: string | null; partyId: string | null }[]): HeldSeats[] | null {
  const parties = heldSeats(members.map((m) => ({ ...m, seats: 1 })));
  if (!parties.length || (parties.length > 1 && members.length > MOST_IN_CABINET)) return null;
  return parties;
}
