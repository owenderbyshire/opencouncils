import { NO_PARTY, type PartySeatsRow } from "./seats";

export interface LargestGroup {
  /** A national party's ID, "ind" for independents, or null for a local group named by `label`. */
  partyId: string | null;
  /** The council's own name for a local group. */
  label: string | null;
  seats: number;
  /** Councillors the council lists now. */
  total: number;
  /** More than half the councillors listed. */
  majority: boolean;
}

/**
 * The largest group among a council's current councillors, from its own list.
 * Each party and each local group counts by itself: independents are one
 * group only in the sense that they are counted together. Null when no party
 * is recorded for anyone, or when two groups tie for the most seats.
 */
export function largestGroup(rows: PartySeatsRow[]): LargestGroup | null {
  const total = rows.reduce((n, r) => n + r.seats, 0);
  const groups = rows.filter((r) => r.seats > 0 && (r.partyId || (r.label && r.label !== NO_PARTY))).sort((a, b) => b.seats - a.seats);
  if (!groups.length || (groups[1] && groups[1].seats === groups[0].seats)) return null;
  const top = groups[0];
  return {
    partyId: top.partyId,
    label: top.partyId ? null : top.label,
    seats: top.seats,
    total,
    majority: top.seats * 2 > total,
  };
}
