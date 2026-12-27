import { isNeutral } from "./party-balance";
import { NO_PARTY, type PartySeatsRow } from "./seats";

/** What a council's own list of councillors says about who has the most seats. */
export type Balance =
  | {
      kind: "largest";
      /** A national party's ID, "ind" for independents, or null for a local group named by `label`. */
      partyId: string | null;
      /** The council's own name for a local group. */
      label: string | null;
      seats: number;
      /** All the council's seats. */
      total: number;
      /** More than half of them. */
      majority: boolean;
    }
  | { kind: "level"; groups: Array<{ partyId: string | null; label: string | null }>; seats: number; total: number }
  | { kind: "unrecorded"; seats: number; total: number };

/**
 * The largest group among a council's current councillors, from its own list. Each party and each local group counts
 * by itself: independents are one group only in the sense that they are counted together.
 *
 * Councillors listed without a party are nobody's: a group is called the largest only when it would be however they
 * sit. The City of London gives a party for 7 of its 125 members, all Labour, and Labour isn't its largest group.
 * "unrecorded" is a council that gives no party for most of its councillors. Null when nothing certain can be said.
 * Those a council lists as in no group ("Not affiliated to any group", 15 at Pembrokeshire) aren't one, and can't be
 * counted towards another.
 *
 * `size` is the number of seats the council has, where we know it: an empty seat is on nobody's list and still counts
 * towards a majority.
 */
export function balanceOf(rows: PartySeatsRow[], size: number | null = null): Balance | null {
  const listed = rows.reduce((n, r) => n + r.seats, 0);
  const total = Math.max(listed, size ?? 0);
  const given = rows.filter((r) => r.seats > 0 && (r.partyId || (r.label && r.label !== NO_PARTY)));
  const unrecorded = listed - given.reduce((n, r) => n + r.seats, 0);
  const groups = given.filter((r) => r.partyId || !isNeutral(r.label!)).sort((a, b) => b.seats - a.seats);
  if (!groups.length) return null;
  const [top, next] = groups;
  const majority = top.seats * 2 > total;
  if (majority || top.seats > (next?.seats ?? 0) + unrecorded)
    return { kind: "largest", partyId: top.partyId, label: top.partyId ? null : top.label, seats: top.seats, total, majority };
  if (unrecorded * 2 > listed) return { kind: "unrecorded", seats: unrecorded, total: listed };
  const level = groups.filter((g) => g.seats === top.seats);
  if (unrecorded || level.length < 2 || level.some((g) => g.partyId === "ind")) return null;
  return { kind: "level", groups: level.map((g) => ({ partyId: g.partyId, label: g.partyId ? null : g.label })), seats: top.seats, total };
}
