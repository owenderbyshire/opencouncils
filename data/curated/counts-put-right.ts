/**
 * Counts that are a vote out in Democracy Club's results, each put right from the council's own page. An entry finds its
 * candidate by the ballot, the party, the wrong count and that they were elected, so it does nothing once the results are
 * right there. It never names anyone. Tell Democracy Club about each one, so that it can go from here.
 */
export interface CountPutRight {
  ballot: string;
  party: string;
  from: number;
  to: number;
}

export const COUNTS_PUT_RIGHT: CountPutRight[] = [
  // 240 to 239 on the council's page, read on 27 December 2026. Democracy Club has 239 for both, as if they had tied.
  // https://www.rctcbc.gov.uk/EN/Council/Votingandelections/Electionresults/ElectionResults2022/CountyBoroughCouncilElectionResults2022.aspx
  { ballot: "local.rhondda-cynon-taf.pontyclun-east.2022-05-05", party: "Independent", from: 239, to: 240 },
];
