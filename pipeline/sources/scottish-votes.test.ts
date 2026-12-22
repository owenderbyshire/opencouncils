import { describe, expect, it } from "vitest";
import { withScottishVotes, type WardResult } from "./dc-results";
import { parseScottishVotes } from "./scottish-votes";

const HEAD = "id,name,party_name,map_ward_id,contested,elected,status,occurred_on_count,first_prefs,total_votes02,total_votes03,electorate,valid_poll";
// Three candidates for two seats, in the real file's columns: 2 is elected on first preferences, 1 at stage 3.
const rows = (valid = 1000) => [
  HEAD,
  `1,"A, One",Labour Party,S13002835,1,1,Elected,3,250,260.5,340.25,5000,${valid}`,
  `2,B Two,Scottish National Party (SNP),S13002835,1,1,Elected,1,400,334,334,5000,${valid}`,
  `3,C Three,Conservative and Unionist Party,S13002835,1,0,Not elected,,260,270,275.5,5000,${valid}`,
  `4,D Four,Scottish Green Party,S13002835,1,0,Excluded,2,90,95,0,5000,${valid}`,
].join("\n");
const ward = (ids: string[]) =>
  ({ ward: "w", date: "2022-05-05", electorate: null, candidates: ids.map((id) => ({ id, name: id, party: "P", partyId: "", votes: null, elected: false })) }) as unknown as WardResult;

describe("Scottish first-preference votes", () => {
  it("reads first preferences and how the last stage stood", () => {
    const v = parseScottishVotes(rows()).get("S13002835")!;
    expect([...v.first]).toEqual([["1", 250], ["2", 400], ["3", 260], ["4", 90]]);
    expect(v.electorate).toBe(5000);
    // Candidate 3 led candidate 1 on first preferences and still lost: only the last stage tells how close it was.
    expect(v.finalStage).toEqual({ stage: 3, lastElected: 340.25, notElected: 275.5 });
  });

  it("leaves a ward out when its votes do not add up to the valid votes", () => {
    expect(parseScottishVotes(rows(999)).size).toBe(0);
  });

  it("puts votes in only when both sources name the same candidates", () => {
    const v = parseScottishVotes(rows()).get("S13002835");
    const done = withScottishVotes(ward(["1", "2", "3", "4"]), v);
    expect(done.candidates.map((c) => [c.id, c.votes])).toEqual([["2", 400], ["3", 260], ["1", 250], ["4", 90]]);
    expect(done).toMatchObject({ votesFrom: "indylive", electorate: 5000 });
    const other = ward(["1", "2", "3", "9"]);
    expect(withScottishVotes(other, v)).toBe(other);
    expect(withScottishVotes(other, undefined)).toBe(other);
  });
});
