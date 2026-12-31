/**
 * Strings for the election guide at /elections and the line on each council's
 * page. English only, as the rest of OpenCouncils.
 */
import { defineMessages } from "../server";

const en = {
  title: "Council elections, {date}",
  lede: "{n} of the UK's {total} councils are due to hold an election on {day}.",
  /** Counted as the open data counts it (src/lib/party-balance.ts): independents are not a group. */
  noMajority: "On {n} of them, no party or local group has more than half the seats.",
  days: { one: "day to go", other: "days to go" },
  /** Over a box for a postcode, which /find answers. */
  findLabel: "Is there a council election where you live?",
  notYet: "The list of councils voting has not been read yet.",
  mapTitle: "Where the votes are",
  mapLabel: "A map of the UK with one dot for each council. Councils voting are in the colour of the party with the most seats, and the rest are grey. The figures are in the lists beside it.",
  dotsMajority: "Voting: one party or local group has a majority",
  dotsLargest: "Voting: no majority",
  dotsNot: "No election that day",
  nationsTitle: "By nation",
  nationAll: "All {total} councils",
  nationSome: "{n} of {total} councils",
  nationNoMajority: "No majority on {n}",
  reorg: "{n} of these councils are in parts of England being reorganised. Where a change is confirmed, the government expects the councillors elected that day to serve about two years instead of four.",
  reorgLink: "Councils being reorganised",
  holdTitle: "Who has the most seats going in",
  holdLede: "The councils voting, by the party with the most seats on each.",
  holdBar: "Councils voting, by the party with the most seats",
  holdOther: "Independents and local groups",
  holdNote: "Northern Ireland's councils share power between parties, so they are not counted here. Nor is a council where two groups tie.",
  listTitle: "The councils voting",
  all: "All",
  council: "Council",
  now: "Most seats",
  wards: "Wards voting",
  counted: "How votes are counted",
  majority: "{party}, majority",
  largest: "{party}, no majority",
  /** For independents, who are not a group. */
  moreThanHalf: "{party}, more than half",
  independents: "Independents",
  /** The yearly count puts councillors in no party together with groups it doesn't name. */
  independentsOrOthers: "Independents or others",
  shared: "Power is shared",
  unclear: "No one group ahead",
  wardsPending: "Not listed yet",
  fptp: "First past the post",
  stv: "Single transferable vote",
  howTitle: "How the votes are counted",
  fptpHelp: "You mark a cross for each seat in your ward, and the candidates with the most votes win. {n} of these councils use it.",
  stvHelp: "You rank the candidates in order. Seats are shared out to match those rankings, so a ward's councillors usually come from more than one party. {n} of these councils use it.",
  source: "The list of elections is [Democracy Club's](list), read on {date}. It can change before polling day, and wards are added as they are confirmed.",
  seats: "Seats are from each council's own list of councillors, which we ask for every night.",
  seatsYearly: "Where we can't use a council's list, as at {n} of these councils, they are from [Open Council Data UK](count), May {year}.",
  added: {
    one: "{councils} is not on Democracy Club's list yet. It is here because it is due to vote that day in [the Government's timetable of council elections](timetable).",
    other: "{councils} are not on Democracy Club's list yet. They are here because they are due to vote that day in [the Government's timetable of council elections](timetable).",
  },
  councilLine: "Next election: {day}.",
  wardLine: "This ward votes next on {day}.",
  /** Many councils elect only some of their wards at a time, and a ward may be listed under another name. */
  wardCouncilLine: "The council's next election is on {day}. We can't yet tell whether this ward votes that day.",
  /** The same two where the page hasn't named the ward. */
  namedWardLine: "{name} ward votes next on {day}.",
  namedWardCouncilLine: "The council's next election is on {day}. We can't yet tell whether {name} ward votes that day.",
  /** For a reader who has asked about a place, where the council isn't among those voting. */
  notDue: "This council isn't due to hold an election on {day}, unless a seat falls empty before then.",
  /** The same, where new councils take over before that day. */
  replaced: "This council isn't due to hold an election on {day}. {councils} will replace it on {date}, and the new councillors were elected on {elected}.",
  councilLink: "Every council voting that day",
  /** A ward with an empty seat to fill, and the same where the page hasn't named the ward. */
  byElection: "This ward has a by-election on {day}, to fill an empty seat.",
  namedByElection: "{name} ward has a by-election on {day}, to fill an empty seat.",
  /** Follows either, where the ward also votes when the council does. */
  byElectionThen: "It votes again on {day}, in the council's election.",
  whoStands: "See who is standing at Who Can I Vote For?",
  /** Under the list of councils voting. */
  notByElections: "By-elections, held when a seat falls empty between elections, are not in this list. [Look up a postcode](find): if we know of one coming in that ward, it says so.",
};

export const electionDayMessages = defineMessages({ en, cy: en });
