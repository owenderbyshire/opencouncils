import { describe, expect, it } from "vitest";
import { checkedTurnout, ownTurnout, usualVoters } from "./turnout";

/** The named wards are real results, as Democracy Club's export gave them on 23 December 2026. */
const result = (seats: number, electorate: number | null, turnout: number | null, votes: (number | null)[], stv?: true) => ({
  seats,
  electorate,
  turnout,
  candidates: votes.map((v, i) => ({ name: `n${i}`, party: "p", partyId: "", votes: v, elected: i < seats })),
  ...(stv ? { stv } : {}),
});

describe("turnouts the votes contradict", () => {
  it("leaves out one that counts votes instead of voters, and keeps the electorate", () => {
    // Deganwy, Conwy, 2022: 2,561 votes for two seats among 3,275 voters is 78%, but most people voted twice.
    expect(checkedTurnout(result(2, 3275, 78, [922, 662, 566, 411]))).toEqual({ turnout: null, electorate: 3275, turnoutWithheld: "counts-votes" });
    // Caerhun, in the same council, has one seat, and there 1,114 votes among 1,979 voters is the turnout.
    expect(checkedTurnout(result(1, 1979, 56, [458, 419, 237]))).toEqual({ turnout: 56, electorate: 1979, turnoutWithheld: null });
  });

  it("leaves out both when there are more votes than the voters could cast", () => {
    // Northern Parishes, Stockton-on-Tees, 2023: 34% of 1,766 is 600 people, and the first of two winners had 938 votes.
    expect(checkedTurnout(result(2, 1766, 34, [938, 934, 545, 496]))).toEqual({ turnout: null, electorate: null, turnoutWithheld: "votes-exceed-voters" });
    // Reddish South, Stockport, 2026: one seat, 4,937 votes, and 40.9% of 11,384 is 4,656 people.
    expect(checkedTurnout(result(1, 11384, 40.9, [2515, 1526, 540, 192, 164]))).toEqual({ turnout: null, electorate: null, turnoutWithheld: "votes-exceed-voters" });
  });

  it("allows for a turnout rounded to a whole number", () => {
    // Chichester West, 2023: 4,371 votes for two seats, and 42% to 42.5% of 5,094 is 2,139 to 2,165 people.
    expect(checkedTurnout(result(2, 5094, 42, [1554, 1403, 549, 540, 325]))).toEqual({ turnout: 42, electorate: 5094, turnoutWithheld: null });
    // Stamford St George's, South Kesteven, 2023: three people stood for two seats, so many used one vote.
    expect(checkedTurnout(result(2, 3729, 27, [548, 424, 202]))).toEqual({ turnout: 27, electorate: 3729, turnoutWithheld: null });
  });

  it("counts one first preference for each voter in Scotland and Northern Ireland", () => {
    // Made up: no Scottish result has its votes, turnout and electorate all published.
    expect(checkedTurnout(result(4, 12000, 44, [2000, 1700, 900, 580], true))).toEqual({ turnout: 44, electorate: 12000, turnoutWithheld: null });
    expect(checkedTurnout(result(4, 12000, 44, [3000, 2700, 900, 580], true))).toEqual({ turnout: null, electorate: null, turnoutWithheld: "votes-exceed-voters" });
  });

  it("leaves out an electorate with a digit too many, with the turnout worked out from it", () => {
    // Timsbury, Bath and North East Somerset, 2023: 22,081 voters for one seat, where the council's other wards have about 2,400.
    const usual = usualVoters([{ electorate: 2350, seats: 1 }, { electorate: 22081, seats: 1 }, { electorate: 4800, seats: 2 }, { electorate: null, seats: 1 }]);
    expect(usual).toBe(2400);
    expect(checkedTurnout(result(1, 22081, 4.32, [667, 163, 72, 50]), usual)).toEqual({ turnout: null, electorate: null, turnoutWithheld: "electorate-slip" });
    // The same slip where no turnout was published: only the electorate is left out, so there is nothing to explain.
    expect(checkedTurnout(result(1, 22081, null, [667, 163, 72, 50]), usual)).toEqual({ turnout: null, electorate: null, turnoutWithheld: null });
    // A third of a three-seat ward's seats, beside wards of one seat, is as published.
    expect(checkedTurnout(result(1, 7200, 30, [900, 700, 500]), usual)).toEqual({ turnout: 30, electorate: 7200, turnoutWithheld: null });
  });

  it("says why for one result on its own, without its electorate", () => {
    expect(ownTurnout(result(2, 3275, 78, [922, 662, 566, 411]))).toEqual({ turnout: null, turnoutWithheld: "counts-votes" });
    expect(ownTurnout(result(1, 1979, 56, [458, 419, 237]))).toEqual({ turnout: 56, turnoutWithheld: null });
  });

  it("keeps what cannot be checked", () => {
    expect(checkedTurnout(result(2, null, 78, [900, 800]))).toEqual({ turnout: 78, electorate: null, turnoutWithheld: null });
    expect(checkedTurnout(result(2, 3000, 40, [null, null, null]))).toEqual({ turnout: 40, electorate: 3000, turnoutWithheld: null });
    expect(checkedTurnout(result(2, 3000, null, [900, 800]))).toEqual({ turnout: null, electorate: 3000, turnoutWithheld: null });
    expect(usualVoters([])).toBeNull();
  });
});
