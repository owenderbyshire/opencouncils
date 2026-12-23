import { describe, expect, it } from "vitest";
import { withScottishVotes, type WardResult } from "./dc-results";
import { parseScottishVotes } from "./scottish-votes";

const HEAD = "id,name,cand_ward_id,contested,elected,status,occurred_on_count,first_prefs,total_votes02,total_votes03,electorate,valid_poll";
// Four candidates for two seats, in the real file's columns: 2 is elected on first preferences, 1 at stage 3.
const rows = ({ valid = 1000, three = "Not elected,", one = "3" } = {}) =>
  [
    HEAD,
    `1,"One, A",gss-X,1,1,Elected,${one},250,260.5,340.25,5000,${valid}`,
    `2,B Two,gss-X,1,1,Elected,1,400,334,334,5000,${valid}`,
    `3,C Thrée,gss-X,1,0,${three},260,250,275.5,5000,${valid}`,
    `4,D Four,gss-X,1,0,Excluded,2,90,95,0,5000,${valid}`,
  ].join("\n");
const ward = (people: [string, string][]) =>
  ({ ward: "w", date: "2022-05-05", electorate: null, candidates: people.map(([id, name]) => ({ id, name, party: `Party of ${name}`, partyId: "", votes: null, elected: false })) }) as unknown as WardResult;

describe("Scottish first-preference votes", () => {
  it("reads first preferences and how the last seat was settled", () => {
    const v = parseScottishVotes(rows()).get("1")!;
    expect(v.candidates.map((c) => c.first)).toEqual([250, 400, 260, 90]);
    // Candidate 3 led candidate 1 on first preferences and still lost: only the later stages tell how close it was.
    expect(v.decidingStage).toEqual({ stage: 3, lastElected: 340.25, notElected: 275.5, lastElectedId: "1", notElectedId: "3" });
  });

  it("uses the last exclusion where nobody was left standing", () => {
    expect(parseScottishVotes(rows({ three: "Excluded,2" })).get("1")!.decidingStage).toEqual({ stage: 2, lastElected: 260.5, notElected: 250, lastElectedId: "1", notElectedId: "3" });
  });

  it("leaves a ward out when its votes do not add up to the valid votes", () => {
    expect(parseScottishVotes(rows({ valid: 999 })).size).toBe(0);
  });

  it("puts votes in only when both sources name the same candidates", () => {
    const v = parseScottishVotes(rows());
    // Candidate 3 goes by another id in Democracy Club's list now, under the same name.
    const done = withScottishVotes(ward([["1", "One, A"], ["2", "B Two"], ["77", "C Three"], ["4", "D Four"]]), v);
    expect(done.candidates.map((c) => [c.id, c.votes])).toEqual([["2", 400], ["77", 260], ["1", 250], ["4", 90]]);
    expect(done).toMatchObject({ votesFrom: "indylive", electorate: 5000 });
    // The two the last seat was between, by party, found under either id.
    expect(done.decidingStage).toEqual({ stage: 3, lastElected: 340.25, notElected: 275.5, lastElectedParty: "Party of One, A", notElectedParty: "Party of C Three" });
    const other = ward([["1", "One, A"], ["2", "B Two"], ["3", "C Three"], ["9", "Someone Else"]]);
    expect(withScottishVotes(other, v)).toBe(other);
    expect(withScottishVotes(other, new Map())).toBe(other);
  });
});
