import type { WardResult } from "../../pipeline/sources/dc-results";

type Counted = Pick<WardResult, "turnout" | "electorate" | "seats" | "candidates" | "stv">;

/** How many times the council's usual number of voters for each seat an electorate must be before it is taken for a slip. */
const TOO_MANY = 4;

/** Why a turnout the source gives is left out, so that a reader can tell it from one nobody published. */
export type TurnoutWithheld = "votes-exceed-voters" | "electorate-slip" | "counts-votes";

/**
 * A result's turnout and electorate as published, without those the result itself shows to be wrong. About one in 200 is,
 * at the source, in one of three ways:
 *
 * - "votes-exceed-voters": more votes than its voters could have cast. Either figure may be the wrong one, so both are
 *   left out.
 * - "electorate-slip": an electorate many times the council's usual number for each seat (`usual`), so a digit too many.
 *   The turnout was worked out from it, so both are left out.
 * - "counts-votes": no more votes than voters, where each voter had several votes. Nearly everyone uses more than one, so
 *   that turnout counts votes instead of people, and says about twice what it should. The electorate stays.
 */
export function checkedTurnout({ turnout, electorate, seats, candidates, stv }: Counted, usual: number | null = null): { turnout: number | null; electorate: number | null; turnoutWithheld: TurnoutWithheld | null } {
  const published = { turnout, electorate, turnoutWithheld: null };
  const without = (why: TurnoutWithheld, voters: number | null = null) => ({ turnout: null, electorate: voters, turnoutWithheld: turnout === null ? null : why });
  if (!electorate) return published;
  if (usual && electorate / Math.max(1, seats) > usual * TOO_MANY) return without("electorate-slip");
  if (turnout === null || !candidates.length || candidates.some((c) => c.votes === null)) return published;
  const votes = candidates.reduce((n, c) => n + (c.votes ?? 0), 0);
  // Many turnouts are rounded to a whole number, and the two figures can be from slightly different days.
  const voters = (electorate * (turnout + 0.5)) / 100;
  const each = stv ? 1 : seats;
  if (votes > voters * each * 1.02) return without("votes-exceed-voters");
  if (each > 1 && votes <= voters * 1.05) return without("counts-votes", electorate);
  return published;
}

/** One result's turnout on its own, without its electorate. */
export function ownTurnout(w: Counted): { turnout: number | null; turnoutWithheld: TurnoutWithheld | null } {
  const { turnout, turnoutWithheld } = checkedTurnout(w);
  return { turnout, turnoutWithheld };
}

/** The middle number of voters for each seat, across a council's results. */
export function usualVoters(results: Pick<WardResult, "electorate" | "seats">[]): number | null {
  const each = results.flatMap((w) => (w.electorate ? [w.electorate / Math.max(1, w.seats)] : [])).sort((a, b) => a - b);
  return each[Math.floor(each.length / 2)] ?? null;
}
