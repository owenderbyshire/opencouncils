/** Who has the most seats on a council, from its seat counts. Pure, so it can be tested. */
import { balanceOf, type Balance } from "./largest-group";
import { partySubject } from "./parties";
import { heldSeats, seatRows } from "./party-balance";

export interface SeatCounts {
  seats: number;
  parties: { label: string; partyId: string | null; seats: number }[];
}

export interface Lead {
  /** The party's id, or "other" for a local group or the independents, who share a colour and a place in our lists. */
  partyId: string;
  /** The local group's own name. Null for a party, and for the independents. */
  group: string | null;
  seats: number;
  /** More than half of all the seats. */
  majority: boolean;
}

/**
 * Who has the most seats: one party, one local group or the independents, by the rule that each council's own page goes
 * by (./largest-group.ts). Null when nobody is ahead. Local groups and independents were once added up here as if they
 * were one group, so /elections gave them the most seats in Flintshire, where Labour has.
 */
export function leadOf(c: SeatCounts): Lead | null {
  return leadIn(balanceOf(seatRows(heldSeats(c.parties)), c.seats));
}

/** The same from what that rule has already said. */
export function leadIn(top: Balance | null): Lead | null {
  if (top?.kind !== "largest") return null;
  const party = top.partyId === "ind" ? null : top.partyId;
  return { partyId: party ?? "other", group: top.label, seats: top.seats, majority: top.majority };
}

/** Who that is, as the subject of a sentence. `independents` is the name for councillors in no party or named group. */
export function leadSubject(lead: Lead, independents: string): { name: string; plural: boolean } {
  if (lead.group) return partySubject(null, lead.group);
  return lead.partyId === "other" ? { name: independents, plural: true } : partySubject(lead.partyId, null);
}
